import InkPagesKit
import NoteFormat
import PortableFoundation

/// A drag of a selection (#898) with its snapping, and Align and Distribute (#336), apart from `OpenNote.swift`, whose
/// struct stays within SwiftLint's length limits.
extension OpenNote {
    /// A move of the elements whose boxes are `boxes`, where they are now, on page `page`, by `dx`, `dy`
    /// page pixels.
    struct Move: Decodable {
        let page: Int
        let boxes: [EditRect]
        let dx: Int
        let dy: Int
        /// A drag with Shift: only across or only down, whichever is larger (#1012). Absent means false.
        let straight: Bool?
        /// A drag that snaps (#336): the elements' numbers, so the other elements of the page are the guides, and
        /// the page's pixels for each CSS pixel of the view, for the reach. Absent for a move that does not snap:
        /// a run of arrow keys, the end of a drag, or a drag with Alt held.
        let snap: Snap?

        struct Snap: Decodable {
            let ids: [Int]
            let perPixel: Double
        }
    }

    /// The move as the page can make it: its offset, kept on the page, each element's new box, and the guides it
    /// snapped to (#336), none when it did not.
    struct Moved: Encodable {
        let dx: Int
        let dy: Int
        let boxes: [EditRect]
        let guides: [SnapGuide]
    }

    /// A drag of a selection (`ElementMove`): it snaps to the other elements and to the page (`ElementSnap`), then
    /// stops at each edge of its page.
    func move(_ asked: Move) throws -> Moved {
        let sizes = pages
        guard sizes.indices.contains(asked.page) else { throw PageFailure.damaged }
        let (width, height) = (sizes[asked.page].width, sizes[asked.page].height)
        let elements = asked.boxes.enumerated().map { MovedElement(record: $0.offset, box: $0.element) }
        var move = ElementMove(page: asked.page, elements: elements, dx: asked.dx, dy: asked.dy)
        if asked.straight == true { move = move.alongOneAxis }
        var guides: [SnapGuide] = []
        if let snap = asked.snap, !elements.isEmpty {
            let chosen = Set(snap.ids)
            let others = try shownElements(page: asked.page).filter { !chosen.contains($0.id) }.map {
                EditRect($0.bounds)
            }
            let straight = asked.straight == true
            let snapped = ElementSnap.snap(
                frame: move.frame, dx: move.dx, dy: move.dy, others: others, width: width, height: height,
                reach: ElementSnap.reach(perPixel: snap.perPixel), across: !straight || move.dx != 0,
                down: !straight || move.dy != 0)
            move = ElementMove(page: asked.page, elements: elements, dx: snapped.dx, dy: snapped.dy)
            guides = snapped.guides
        }
        let kept = move.clamped(width: width, height: height)
        // A guide shows only where the selection really went: one the page's edge stopped it short of is gone.
        let shown = kept == move ? guides : []
        return Moved(dx: kept.dx, dy: kept.dy, boxes: kept.placements.map(\.rect), guides: shown)
    }

    /// Align and Distribute (#336): the boxes of the selected elements where they are now.
    struct Arrange: Decodable {
        let boxes: [EditRect]
    }

    /// Each of the six alignments and the two distributions by its name, with each element's shift in the order of
    /// the boxes, or null when the selection has too few elements for it (`ElementArrange`).
    func arrange(_ asked: Arrange) -> [String: [ElementShift]?] {
        var answer: [String: [ElementShift]?] = [:]
        for alignment in ElementAlignment.allCases {
            answer[alignment.rawValue] = .some(ElementArrange.align(asked.boxes, alignment))
        }
        for distribution in ElementDistribution.allCases {
            answer[distribution.rawValue] = .some(ElementArrange.distribute(asked.boxes, distribution))
        }
        return answer
    }

    /// The grid and the millimeter of page `page`, from 0 (#336): the step its template names, else the registry's
    /// (`notefile.page-grid`), at the dots per inch of the page's recognition boxes. It reads the page's template on
    /// the working copy, so a template change drawn ahead shows its own grid.
    func grid(page: Int) throws -> PageGrid {
        let file = shownNote
        guard file.pages.indices.contains(page) else { throw PageFailure.damaged }
        return PageGrid(
            style: file.pages[page].style, defaultMillimeters: Registry.NotefilePageGrid.defaultStepMillimeters,
            dotsPerInch: Registry.NotefileFormatVersions.recognitionBoxDotsPerInch)
    }

    /// `file` with each element moved by its own shift (#336), one writer's move each. The last record moves first:
    /// a moved element's copy comes last, so the records before it keep their numbers.
    static func shift(_ file: NoteFile, page: Int, records: [Int], by shifts: [ElementShift]) throws -> NoteFile {
        guard records.count == shifts.count else { throw PageFailure.damaged }
        var file = file
        for (record, shift) in zip(records, shifts).sorted(by: { $0.0 > $1.0 }) where shift != .none {
            let change = ElementChange.move(dx: Double(shift.dx), dy: Double(shift.dy))
            file = try NoteFile(bytes: try NoteWriter.change(file, page: page, records: [record], change))
        }
        return file
    }
}
