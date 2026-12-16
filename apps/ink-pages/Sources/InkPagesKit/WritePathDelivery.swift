// How one edit reaches the note once (#888). An answer can be lost on the way back, by a cable or a
// time limit, so a lost answer is never read as a refusal: the tablet's ledger is asked, then the
// note's bytes, and only an edit the note does not have is sent again.
import Foundation

extension WritePath {
    /// What became of a request whose answer was lost.
    private enum Verdict {
        case applied
        case notApplied(key: EditKey)
    }

    /// How often one request is sent: again once, when its answer was lost and the note does not have it.
    private static let tries = 2

    // MARK: An edit the tablet applies

    /// Applies `operation` to `note` once. `before` is the note as it was, which settles a lost answer
    /// when no ledger does; nil when no such copy is kept.
    func deliver(_ operation: TabletOperation, on note: String, before: URL?, work: URL) async throws(StepFailure) {
        var operation = operation
        var lost = InkctlFailure.cancelled
        for _ in 0..<Self.tries {
            do throws(InkctlFailure) {
                try await request(operation, on: note, work: work)
                return
            } catch {
                guard error.lostItsAnswer else { throw .failed(.tablet(error)) }
                lost = error
            }
            switch try await verdict(of: operation, on: note, before: before, work: work) {
            case .applied: return
            case .notApplied(let key): operation = operation.renewed(as: key)
            }
        }
        throw .failed(.tablet(lost))
    }

    private func request(_ operation: TabletOperation, on note: String, work: URL) async throws(InkctlFailure) {
        struct Request: Encodable {
            let edit: String
            let ops: [HelperOperation]
        }
        let file = work.appending(path: "operations.json")
        do {
            try JSONEncoder().encode(Request(edit: operation.key.text, ops: operation.helperOperations)).write(to: file)
        } catch {
            throw .failed(error.localizedDescription)
        }
        _ = try await tablet.edit(note: note, operations: file)
    }

    /// Asks the tablet what became of `operation`. An edit that began is asked for again with the same
    /// key: Device Link never runs it twice, so it joins a run still alive, whose end a look at the
    /// note now would miss, or says that the run is over.
    private func verdict(
        of operation: TabletOperation, on note: String, before: URL?, work: URL
    ) async throws(StepFailure) -> Verdict {
        let state: EditState
        do throws(InkctlFailure) {
            state = try await tablet.result(of: operation.key)
        } catch {
            if let hold = error.outOfReach { throw .outOfReach(hold, .edit(operation)) }
            state = .noLedger
        }
        switch state {
        case .done: return .applied
        case .neverStarted: return .notApplied(key: operation.key)
        case .refused(let refusal): throw .failed(.tablet(.refused(refusal, refusal.words)))
        case .noLedger: return try await compare(operation, on: note, before: before, work: work)
        case .started:
            do throws(InkctlFailure) {
                try await request(operation, on: note, work: work)
                return .applied
            } catch {
                switch error {
                case .refused: throw .failed(.tablet(error))
                case .unanswered(_, ended: true):
                    return try await compare(operation, on: note, before: before, work: work)
                case .unanswered(let cause, _):
                    if let hold = cause.outOfReach { throw .outOfReach(hold, .edit(operation)) }
                default:
                    if let hold = error.outOfReach { throw .outOfReach(hold, .edit(operation)) }
                }
                throw .unknown
            }
        }
    }

    /// Reads the note in place of a ledger. The same bytes as before say the edit did not reach it,
    /// unless the tablet has the note open and its next save may hold the edit; other bytes can be
    /// the edit or the owner's own ink, so they say nothing.
    private func compare(
        _ operation: TabletOperation, on note: String, before: URL?, work: URL
    ) async throws(StepFailure) -> Verdict {
        guard let before else { throw .unknown }
        let step = EditInDoubt.Step.edit(operation)
        let shown: OpenNote
        do throws(InkctlFailure) {
            shown = try await tablet.openNote(waking: true)
        } catch {
            if let hold = error.outOfReach { throw .outOfReach(hold, step) }
            throw .unknown
        }
        switch shown {
        case .asleep: throw .unknown
        case .note(let open) where Self.same(open, note): throw .unknown
        case .noNote, .note: break
        }
        let found = try await hashNow(note, work: work, step: step)
        guard found == (try? hash(before)) else { throw .unknown }
        return .notApplied(key: EditKey())
    }

    /// The hash of the tablet's note as it is now.
    private func hashNow(_ note: String, work: URL, step: EditInDoubt.Step) async throws(StepFailure) -> String {
        let now = work.appending(path: "now.note")
        do throws(InkctlFailure) {
            try await tablet.pull(note, to: now)
        } catch {
            if let hold = error.outOfReach { throw .outOfReach(hold, step) }
            throw .unknown
        }
        do {
            return try hash(now)
        } catch {
            throw .unknown
        }
    }

    // MARK: An edit the Mac writes

    /// Writes a route B operation over `source`, the tablet's note as it is now, and pushes it. A
    /// template change to a template no other page of the note stores first has the helper add a
    /// scratch page on it at the end, so the note stores its background; the Mac's bytes point the
    /// pages at it and leave the scratch page out (#337, measured on the Manta on 2026-11-27).
    /// Answers the pages besides the operation's own that the tablet may have saved: the last page,
    /// beside the scratch page.
    func writeOnMac(_ operation: TabletOperation, from source: URL, to note: String, work: URL)
        async throws(StepFailure) -> Set<Int>
    {
        guard case .changeTemplate(let pages, let template, _) = operation.change else {
            try await pushMacBytes(operation, from: source, to: note, work: work)
            return []
        }
        let pagesNow: [NoteOutline.Page]
        do {
            pagesNow = try outline(source).pages
        } catch {
            throw .failed(.macWrite(error.localizedDescription))
        }
        let choice = PageTemplateChoice.of(value: template)
        let stored = pagesNow.indices.contains { place in
            !pages.contains(place) && pagesNow[place].style.map(choice.matches(style:)) == true
        }
        if stored {
            try await pushMacBytes(operation, from: source, to: note, work: work)
            return []
        }
        let end = pagesNow.count
        let scratch = TabletOperation(
            note: note, baseHash: operation.baseHash, page: end, change: .insertPage(template: template))
        do throws(StepFailure) {
            try await deliver(scratch, on: note, before: source, work: work)
        } catch {
            if case .outOfReach(let hold, .edit(let sent)) = error { throw .outOfReach(hold, .scratch(sent)) }
            throw error
        }
        let withScratch = work.appending(path: "scratch.note")
        let marked = TabletOperation(
            note: operation.note, baseHash: operation.baseHash, page: operation.page,
            change: .changeTemplate(pages: pages, template: template, scratchAdded: true))
        do throws(StepFailure) {
            do throws(InkctlFailure) {
                try await tablet.pull(note, to: withScratch)
            } catch {
                throw .failed(.tablet(error))
            }
            try await pushMacBytes(marked, from: withScratch, to: note, work: work)
        } catch {
            switch error {
            case .outOfReach(let hold, .push(let before, let written, _)):
                throw .outOfReach(hold, .push(before: before, written: written, scratch: scratch))
            case .failed(.tablet(let failure)) where failure.outOfReach != nil:
                throw .outOfReach(failure.outOfReach ?? .unreachable, .scratch(scratch))
            case .outOfReach, .unknown: throw error
            case .failed:
                // The scratch page never stays in the owner's note: the helper takes it out again.
                try? await remove(scratch, work: work)
                throw error
            }
        }
        return end > 0 ? [end - 1] : []
    }

    private func remove(_ scratch: TabletOperation, work: URL) async throws(StepFailure) {
        let removal = TabletOperation(
            note: scratch.note, baseHash: scratch.baseHash, page: scratch.page, change: .removePages([scratch.page]))
        try await deliver(removal, on: scratch.note, before: nil, work: work)
    }

    /// Takes out a scratch page left when the tablet went out of reach. The note can have changed
    /// since, so the page goes only while the note is `backup`'s pages and one empty page after them.
    private func removeLeft(_ scratch: TabletOperation, backup: URL, work: URL) async throws(StepFailure) {
        let now = work.appending(path: "left.note")
        do throws(InkctlFailure) {
            try await tablet.pull(scratch.note, to: now)
        } catch {
            if let hold = error.outOfReach { throw .outOfReach(hold, .scratch(scratch)) }
            throw .unknown
        }
        guard let before = try? outline(backup).pages.map(\.id), let after = try? outline(now).pages else {
            throw .unknown
        }
        if after.map(\.id) == before { return }
        guard after.dropLast().map(\.id) == before, after.last?.boxes.isEmpty == true else { throw .unknown }
        do throws(StepFailure) {
            try await remove(scratch, work: work)
        } catch {
            switch error {
            case .outOfReach(let hold, _): throw .outOfReach(hold, .scratch(scratch))
            case .failed(.tablet(let failure)) where failure.outOfReach != nil:
                // The removal never left, so the page is still there to take out.
                throw .outOfReach(failure.outOfReach ?? .unreachable, .scratch(scratch))
            case .failed, .unknown: throw error
            }
        }
    }

    private func pushMacBytes(_ operation: TabletOperation, from source: URL, to note: String, work: URL)
        async throws(StepFailure)
    {
        let file = work.appending(path: "written.note")
        let before: String
        let written: String
        do {
            try macWrite(operation, source).write(to: file)
            before = try hash(source)
            written = try hash(file)
        } catch {
            throw .failed(.macWrite(error.localizedDescription))
        }
        var lost = InkctlFailure.cancelled
        for _ in 0..<Self.tries {
            do throws(InkctlFailure) {
                try await tablet.push(file, to: note)
                return
            } catch {
                // Only a push that never ran leaves no doubt: a cut one can have replaced the note.
                if error == .missing { throw .failed(.tablet(error)) }
                lost = error
            }
            if try await pushed(before: before, written: written, to: note, work: work) { return }
            guard lost.lostItsAnswer else { break }
        }
        throw .failed(.tablet(lost))
    }

    /// Whether the note now has the Mac's bytes: false when it has the ones before them.
    private func pushed(before: String, written: String, to note: String, work: URL) async throws(StepFailure) -> Bool {
        let step = EditInDoubt.Step.push(before: before, written: written, scratch: nil)
        let found = try await hashNow(note, work: work, step: step)
        if found == written { return true }
        guard found == before else { throw .unknown }
        return false
    }

    // MARK: The end of a send

    /// Reads the note with the edit back into `copy`. Nothing here can undo the edit, so whatever it
    /// finds, the edit is applied: other changed pages and a failed read are information (#888).
    func readBack(_ doubt: EditInDoubt, beside: Set<Int>, copy: URL, work: URL) async throws(WriteFailure)
        -> SendResult
    {
        let change = doubt.operation.change
        let pulled = work.appending(path: "pulled.note")
        let notRead = SendResult.applied(
            backup: doubt.backup, retargeted: doubt.retargeted, notice: .notReadBack(edit: change))
        do throws(InkctlFailure) {
            try await tablet.pull(doubt.operation.note, to: pulled)
        } catch {
            guard let hold = error.outOfReach else { return notRead }
            var left = doubt
            left.step = .readBack(beside: beside)
            throw .inDoubt(left, hold)
        }
        guard let stray = try? untouchedChanged(doubt.backup, pulled, doubt.operation.editedPages.union(beside)),
            (try? replace(copy, with: pulled)) != nil
        else { return notRead }
        return .applied(
            backup: doubt.backup, retargeted: doubt.retargeted,
            notice: stray.isEmpty ? nil : .otherPages(stray, edit: change))
    }

    /// What a send that stopped says of itself, once `copy` holds the tablet's note where the note
    /// may have changed. A read back that fails for another reason than reach still names the stop, so
    /// the edit is not sent again over the part the tablet kept (#470).
    func ended(_ failure: StepFailure, _ doubt: EditInDoubt, copy: URL, work: URL) async -> WriteFailure {
        let change = doubt.operation.change
        switch failure {
        case .outOfReach(let hold, let step):
            var left = doubt
            left.step = step
            return .inDoubt(left, hold)
        case .failed(.tablet(.refused(let refusal, let words))) where refusal.wroteSomething:
            let read = (try? await pullInto(copy, doubt.operation.note, work: work)) != nil
            return .partlyWritten(.refused(refusal, words), edit: change, readBack: read)
        case .failed(let failure): return failure
        case .unknown:
            let read = (try? await pullInto(copy, doubt.operation.note, work: work)) != nil
            return .unknown(edit: change, readBack: read)
        }
    }

    private func pullInto(_ copy: URL, _ note: String, work: URL) async throws {
        let pulled = work.appending(path: "pulled.note")
        try await tablet.pull(note, to: pulled)
        try replace(copy, with: pulled)
    }

    /// Finds out what became of an edit in doubt, now that the tablet may answer again. It sends
    /// nothing new: the caller sends an edit the note does not have. A tablet still out of reach
    /// throws `inDoubt` again.
    public func settle(_ doubt: EditInDoubt, copy: URL) async throws(WriteFailure) -> SettledEdit {
        let work = try makeWork()
        defer { try? FileManager.default.removeItem(at: work) }
        let note = doubt.operation.note
        var beside: Set<Int> = []
        do throws(StepFailure) {
            switch doubt.step {
            case .readBack(let pages): beside = pages
            case .edit(let sent):
                if case .notApplied(let key) = try await verdict(of: sent, on: note, before: doubt.backup, work: work) {
                    return .notApplied(key: key)
                }
            case .scratch(let scratch):
                do throws(StepFailure) {
                    if case .applied = try await verdict(of: scratch, on: note, before: doubt.backup, work: work) {
                        try await removeLeft(scratch, backup: doubt.backup, work: work)
                    }
                } catch {
                    if case .outOfReach(let hold, _) = error { throw .outOfReach(hold, doubt.step) }
                    throw error
                }
                return .notApplied(key: EditKey())
            case .push(let before, let written, let scratch):
                let arrived: Bool
                do throws(StepFailure) {
                    arrived = try await pushed(before: before, written: written, to: note, work: work)
                } catch {
                    if case .outOfReach(let hold, _) = error { throw .outOfReach(hold, doubt.step) }
                    throw error
                }
                guard arrived else {
                    if let scratch { try await removeLeft(scratch, backup: doubt.backup, work: work) }
                    return .notApplied(key: EditKey())
                }
                if let scratch, scratch.page > 0 { beside = [scratch.page - 1] }
            }
        } catch {
            throw await ended(error, doubt, copy: copy, work: work)
        }
        return .applied(try await readBack(doubt, beside: beside, copy: copy, work: work))
    }
}
