// Whether the app can write a note back without losing anything, and whether it wrote what was asked
// (#891). Every note is checked when it opens, and every file the Mac writes before it is sent.
import PortableFoundation

/// Why a note does not survive being read and written again unchanged, so it stays read-only.
public enum NoteProblem: Error, Sendable, Equatable, CustomStringConvertible {
    /// The note names a part this reader does not know, on a page counted from 1, or on none. An edit
    /// could leave it behind or on the wrong page.
    case unknownPart(String, page: Int?)
    /// A part this reader knows does not come back byte for byte; its page counted from 1, or none.
    case notKept(page: Int?)
    /// The note was made on a tablet model the reader does not know, named by its code, nil when the note names
    /// none (#928). Its pages may be read, but no measured write fits it.
    case unknownModel(String?)

    /// For the log; the window has its own words.
    public var description: String {
        switch self {
        case .unknownPart(let name, let page): "unknown part \(name)\(Self.place(page))"
        case .notKept(let page): "a part is not kept\(Self.place(page))"
        case .unknownModel(let model): "unknown model \(model ?? "none")"
        }
    }

    private static func place(_ page: Int?) -> String { page.map { " on page \($0)" } ?? " in the note" }
}

public enum NoteCheck {
    /// The names a note of the known versions uses (registry item notefile.writer-byte-edit).
    typealias Known = Registry.NotefileWriterByteEdit

    /// Why Ink Pages never writes `file`: a tablet model the reader does not know (#928), else `problem(in:)`.
    public static func readOnlyReason(in file: NoteFile) -> NoteProblem? {
        file.knowsModel ? problem(in: file) : .unknownModel(file.model)
    }

    /// Why a note whose pages cannot be read is more than damaged (#928): its header names a tablet model the reader
    /// does not know. Nil when the header cannot be read either, names no model or a known one, or the reader is off:
    /// such a note is only damaged.
    public static func unknownModel(inUnreadable bytes: [UInt8]) -> NoteProblem? {
        guard (try? Registry.requireOn(Registry.item(NoteReader.itemId), method: "readNote")) != nil,
            case let model?? = NoteFile.headModel(bytes), !NoteFile.knows(model: model)
        else { return nil }
        return .unknownModel(model)
    }

    /// The first reason why `file` does not survive an unchanged rewrite; nil when it does.
    /// An element record of an unknown kind is no reason: the writer keeps its bytes.
    public static func problem(in file: NoteFile) -> NoteProblem? {
        do {
            let footer = NoteWriter.footerAddress(file)
            guard try isKept(footer, file.footer, in: file),
                try isKept(file.footer.address("FILE_FEATURE"), file.header, in: file)
            else { return .notKept(page: nil) }
            if let name = file.footer.pairs.first(where: { !isKnownInFooter($0.key) && !isEmpty($0.value) })?.key {
                return .unknownPart(name, page: nil)
            }
            for (index, address) in try NoteWriter.pageAddresses(file).enumerated() {
                if let found = try problem(in: file, page: index, at: address) { return found }
            }
            // The writer itself, with nothing to do.
            let again = try NoteFile(bytes: try NoteWriter.movePage(file, from: 0, to: 0))
            guard again.footer == file.footer, again.header == file.header,
                let changed = NoteDiff.changedPages(file, again)
            else { return .notKept(page: nil) }
            return changed.min().map { .notKept(page: $0 + 1) }
        } catch {
            return .notKept(page: nil)
        }
    }

    /// The first page, counted from 1 in `after`, that is not what an edit on the Mac asked for; nil
    /// when every one is. `order` holds the page of `before`, from 0, that each page of `after` must
    /// be, or nil for a page the edit added (#922), and `restyled` the pages of `before` that take `template`.
    /// Every block `before` has must be in `after` byte for byte.
    public static func unproved(
        _ before: NoteFile, _ after: NoteFile, order: [Int?], restyled: Set<Int> = [], template: String? = nil
    ) -> Int? {
        let blocks = before.bytes[..<NoteWriter.footerAddress(before)]
        guard after.bytes.starts(with: blocks), after.header == before.header else { return 1 }
        for (place, old) in order.enumerated() {
            guard let old else { continue }
            guard before.pages.indices.contains(old), after.pages.indices.contains(place) else { return place + 1 }
            let isRestyled = restyled.contains(old)
            let page = after.pages[place]
            guard metadata(page, restyled: isRestyled) == metadata(before.pages[old], restyled: isRestyled),
                !isRestyled || page.style == template,
                pageKeys(after, page: place) == pageKeys(before, page: old)
            else { return place + 1 }
        }
        return after.pages.count == order.count ? nil : order.count + 1
    }

    /// Before the Mac writes `file` again: throws when the note does not survive it.
    public static func requireKept(_ file: NoteFile) throws {
        if let found = problem(in: file) { throw failure("noteNotKept", found) }
    }

    /// `written`, once it is proved to hold `before` with only the edit asked for (see `unproved`).
    public static func proved(
        _ written: [UInt8], from before: NoteFile, order: [Int?], restyled: Set<Int> = [], template: String? = nil
    ) throws -> [UInt8] {
        let after = try NoteFile(bytes: written)
        if let page = unproved(before, after, order: order, restyled: restyled, template: template) {
            throw failure("writeNotProved", .notKept(page: page))
        }
        return written
    }

    private static func failure(_ copyKey: String, _ problem: NoteProblem) -> InternalFailure {
        InternalFailure(
            item: Registry.item(NoteWriter.itemId), method: "writeNote", copyKey: copyKey, cause: problem)
    }

    private static func problem(in file: NoteFile, page index: Int, at address: Int) throws -> NoteProblem? {
        let page = file.pages[index].metadata
        guard try isKept(address, page, in: file) else { return .notKept(page: index + 1) }
        if let name = unknownBlock(in: page, known: Known.pageKeys, of: file) {
            return .unknownPart(name, page: index + 1)
        }
        for key in NoteFile.layerKeys {
            guard let layerAddress = page.address(key), layerAddress != 0 else { continue }
            let layer = try NoteFile.metadata(file.bytes, at: layerAddress)
            guard try isKept(layerAddress, layer, in: file) else { return .notKept(page: index + 1) }
            if let name = unknownBlock(in: layer, known: Known.layerKeys, of: file) {
                return .unknownPart(name, page: index + 1)
            }
        }
        return nil
    }

    /// Whether the block at `address` is exactly what `metadata` is written as. Address 0 is no block.
    private static func isKept(_ address: Int?, _ metadata: Metadata, in file: NoteFile) throws -> Bool {
        guard let address, address != 0 else { return metadata.pairs.isEmpty }
        return NoteWriter.text(metadata.pairs) == Array(try file.block(at: address))
    }

    /// The first key `known` does not list whose value is the address of a block of `file`. Another
    /// unknown key is a plain value, which every edit keeps as it is.
    private static func unknownBlock(in metadata: Metadata, known: [String], of file: NoteFile) -> String? {
        metadata.pairs.first { pair in
            guard !known.contains(pair.key), let address = Metadata.address(text: pair.value), address != 0 else {
                return false
            }
            return (try? file.block(at: address))?.isEmpty == false
        }?.key
    }

    private static func isKnownInFooter(_ key: String) -> Bool {
        Known.footerKeys.contains(key) || NoteWriter.pageNumber(of: key) != nil
            || NoteWriter.pageKeyNumber(key) != nil || Known.footerKeyPrefixes.contains { key.hasPrefix($0) }
    }

    /// The values the tablet writes for a part that is absent.
    private static func isEmpty(_ value: String) -> Bool { ["", "0", "none"].contains(value) }

    private static func metadata(_ page: Page, restyled: Bool) -> [Metadata.Pair] {
        restyled ? page.metadata.pairs.filter { !NoteWriter.styleKeys.contains($0.key) } : page.metadata.pairs
    }

    /// The footer's titles, keywords and links of page `index`, each without its page number.
    private static func pageKeys(_ file: NoteFile, page index: Int) -> [String] {
        file.footer.pairs.compactMap { pair in
            guard let (prefix, number) = NoteWriter.pageKeyNumber(pair.key), number == index + 1 else { return nil }
            return prefix + pair.key.dropFirst(prefix.count + NoteWriter.pageNumberDigits) + ":" + pair.value
        }
    }
}

extension NoteCheck {
    /// The first element of page `index`, by its number from 1, that `after` does not hold where `before` holds
    /// it, in the same direction; nil when every one is there (#923). Every element both notes hold but those
    /// `changed` names, by `PageElement.record`, must read back the same, in the same drawing order: its box, its
    /// points in their order, its outline, its layer and what it holds. An element only `after` holds that
    /// `changed` does not name is one too. It reads both notes with the reader, so it holds on a landscape page
    /// of either turn as on a portrait one.
    public static func misplaced(
        _ before: NoteFile, _ after: NoteFile, page index: Int, except changed: Set<Int>
    ) throws -> Int? {
        let old = try before.elements(page: index).filter { !changed.contains($0.record) }
        let new = try after.elements(page: index).filter { !changed.contains($0.record) }
        for (place, element) in old.enumerated() where !new.indices.contains(place) || new[place] != element {
            return element.record + 1
        }
        return new.dropFirst(old.count).first.map { $0.record + 1 }
    }

    /// The first element of page `index` of `before`, by its number from 1, that the edit of the elements `changed`
    /// names did not name and that page `other` of `after` no longer holds the same; nil when every one is there
    /// (#701). The same is its content with its tone, its shape, its layer, its box, its points and its outline,
    /// whatever its record number and its place: the tablet moves a record it rewrites to the end and numbers a
    /// moved copy anew. Each element of `after` stands for one of `before` at most; one more is allowed, as the
    /// edited elements come back there. It is what a tablet that applied a move or a resize must leave.
    /// shortcut: it reads the element records, not the layer's pixels, so ink the tablet drew anew under the same
    /// records is not seen; compare the drawn ink outside the edited frames once a device round shows such a case.
    public static func inkMoved(
        _ before: NoteFile, page index: Int, _ after: NoteFile, page other: Int, except changed: Set<Int>
    ) throws -> Int? {
        var left = try after.elements(page: other)
        for element in try before.elements(page: index) where !changed.contains(element.record) {
            guard let found = left.firstIndex(where: { sameInk($0, element) }) else { return element.record + 1 }
            left.remove(at: found)
        }
        return nil
    }

    /// Whether two elements hold the same ink in the same place, whatever their record numbers.
    private static func sameInk(_ one: PageElement, _ other: PageElement) -> Bool {
        one.content == other.content && one.shape == other.shape && one.layer == other.layer
            && one.bounds == other.bounds && one.points == other.points && one.outline == other.outline
    }
}
