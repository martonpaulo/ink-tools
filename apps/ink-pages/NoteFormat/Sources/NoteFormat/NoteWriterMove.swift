// The lasso's move of a text box (#911), as the Manta writes it on firmware 3.32.46 on the owner's
// reference notes, measured by byte layout only: `docs/research/2026-11-note-format.md` › Element
// records. The box's record leaves its place, and a copy moved comes last: its box, points, outline
// and the two frames of its data moved, the operation 97 and the next number, every other byte the
// same. The frame's pixels move with it and `DISABLE` names the new frame.
import PortableFoundation

extension NoteWriter {
    /// Moves the one text box `records` names by `dx` and `dy` whole page pixels.
    /// shortcut: one text box with nothing else over its old or its new frame; a move of ink, a
    /// shape, a picture or of several elements is refused until a device round measures it.
    static func moveTextBox(
        _ file: NoteFile, page index: Int, records: [Int], dx: Double, dy: Double,
        refuse: (String) -> NoteFormatError
    ) throws -> [UInt8] {
        let elements = try file.elements(page: index)
        guard records.count == 1, let box = elements.first(where: { $0.record == records[0] }),
            case .textBox = box.content
        else {
            throw refuse(
                "a lasso move of ink, a shape, a picture or several elements is not measured: only one text box's")
        }
        let (width, height) = file.pageSize
        guard dx.rounded() == dx, dy.rounded() == dy, dx != 0 || dy != 0 else {
            throw refuse("a move is by whole pixels, and by one at least")
        }
        guard abs(dx) < Double(width), abs(dy) < Double(height) else {
            throw refuse("the moved box would lie off the page")
        }
        let (shiftX, shiftY) = (Int(dx), Int(dy))
        let number = box.record + 1
        let block = try elementBlock(file, page: index, refuse: refuse)
        let trails = try ElementRecord.trails(block, page: index)
        guard box.layer == 0, let trail = trails.first(where: { $0.number == number }) else {
            throw refuse("element \(number) has no record on the main layer")
        }
        let record = Array(block[trail.range])
        let reader = ElementRecord.Reader(bytes: record, page: index)
        let frame = String(decoding: try reader.dataFields(number: number - 1)[frameField], as: UTF8.self)
        let parts = frame.split(separator: ",").compactMap { Int($0) }
        guard parts.count == frameParts else { throw refuse("element \(number)'s data holds no frame") }
        let old = PageRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3])
        let new = PageRect(x: old.x + shiftX, y: old.y + shiftY, width: old.width, height: old.height)
        guard new.x >= 0, new.y >= 0, new.x + new.width <= width, new.y + new.height <= height else {
            throw refuse("the moved box would lie off the page")
        }
        // Nothing else may lie over either frame: the frame's pixels move whole.
        let others = elements.filter { $0.record != box.record }
        let frames = [old, new].map { CGRect(x: $0.x, y: $0.y, width: $0.width, height: $0.height) }
        let headings = try file.headings().filter { $0.page == index }.map {
            CGRect(x: $0.box.x, y: $0.box.y, width: $0.box.width, height: $0.box.height)
        }
        if others.map(\.bounds).contains(where: { other in frames.contains { $0.intersects(other) } })
            || headings.contains(where: { heading in frames.contains { $0.intersects(heading) } })
        {
            throw refuse("another element or a Heading lies over the box's old or new place")
        }
        let disabled = try movedDisable(file.pages[index].metadata["DISABLE"], from: frame, to: new, refuse: refuse)
        let copy = try moved(
            record, by: (shiftX, shiftY), frame: new, number: (trails.map(\.number).max() ?? 0) + 1, page: index,
            refuse: refuse)
        let kept = trails.filter { $0.number != number }.map { Array(block[$0.range]) } + [lengthPrefixed(copy)]
        let elementsBlock = word(kept.count) + kept.joined()
        let moved = CGRect(
            x: box.bounds.minX + dx, y: box.bounds.minY + dy, width: box.bounds.width, height: box.bounds.height)
        return try replaceLayer(
            file, page: index, key: NoteFile.mainLayer, newPictures: [moved],
            edit: { pixels, width in
                let rows = old.y..<(old.y + old.height)
                let columns = old.x..<(old.x + old.width)
                let frame = rows.flatMap { row in columns.map { pixels[row * width + $0] } }
                for row in rows { for column in columns { pixels[row * width + column] = RattaRLE.Grey.transparent } }
                for (offset, value) in frame.enumerated() {
                    let (row, column) = (new.y + offset / old.width, new.x + offset % old.width)
                    pixels[row * width + column] = value
                }
            },
            append: { out in
                let at = out.count
                out += lengthPrefixed(elementsBlock)
                return [(ElementRecord.key, String(at)), (disableKey, disabled)]
            })
    }

    /// The data field of a text box that holds its frame, `x,y,width,height`; the next one holds it
    /// again.
    private static let frameField = 4
    /// A frame's parts: x, y, width and height.
    private static let frameParts = 4
    private static let disableKey = "DISABLE"

    /// `DISABLE`, the frames recognition stays out of, with the box's `frame` moved to `new`.
    private static func movedDisable(
        _ value: String?, from frame: String, to new: PageRect, refuse: (String) -> NoteFormatError
    ) throws -> String {
        let entries = (value ?? "").split(separator: "|", omittingEmptySubsequences: false).map(String.init)
        guard let at = entries.firstIndex(of: frame), entries.filter({ $0 == frame }).count == 1 else {
            throw refuse("the page's \(disableKey) does not name the box's frame once")
        }
        var moved = entries
        moved[at] = "\(new.x),\(new.y),\(new.width),\(new.height)"
        return moved.joined(separator: "|")
    }

    /// The record copied to the new place: its box and its outline moved by `shift` pixels, every
    /// point by the same screen units, the two frames of its data set to `frame`, the operation of a
    /// moved copy and `number`. `record` begins with its length word; the copy does not.
    private static func moved(
        _ record: [UInt8], by shift: (x: Int, y: Int), frame: PageRect, number: Int, page: Int,
        refuse: (String) -> NoteFormatError
    ) throws -> [UInt8] {
        let layout = try RecordLayout(record, page: page)
        var out = record
        func put(_ value: Int, at offset: Int) {
            out.replaceSubrange(offset..<(offset + NoteFile.wordSize), with: word(value))
        }
        func signed(_ offset: Int) -> Int { Int(Int32(bitPattern: NoteFile.bits(record, at: offset))) }
        let corners = RecordLayout.self
        for (corner, by) in [
            (corners.left, shift.x), (corners.top, shift.y), (corners.right, shift.x), (corners.bottom, shift.y),
        ] {
            let at = ElementRecord.box + corner * NoteFile.wordSize
            put(signed(at) + by, at: at)
        }
        // Points are down from the top and in from the right, in screen units.
        let (screenWidth, screenHeight) = (Values.screenUnits[0], Values.screenUnits[1])
        let (pageWidth, pageHeight) = StrokeRecord.mantaPage
        let down = Int((Double(shift.y) * Double(screenHeight) / Double(pageHeight - 1)).rounded())
        let fromRight = -Int((Double(shift.x) * Double(screenWidth) / Double(pageWidth - 1)).rounded())
        for point in 0..<layout.word(layout.points) {
            let at = layout.points + NoteFile.wordSize + point * ElementRecord.pointLength
            put(signed(at) + down, at: at)
            put(signed(at + NoteFile.wordSize) + fromRight, at: at + NoteFile.wordSize)
        }
        put(Values.lassoMoveOperation, at: layout.trail + NoteFile.wordSize)
        put(number, at: layout.trail + 2 * NoteFile.wordSize)
        var at = layout.rings + NoteFile.wordSize
        for _ in 0..<layout.word(layout.rings) {
            let count = layout.word(at)
            for point in 0..<count {
                let place = at + NoteFile.wordSize + point * ElementRecord.pointLength
                for (axis, by) in [(0, shift.x), (1, shift.y)] {
                    let value = Float(bitPattern: NoteFile.bits(record, at: place + axis * NoteFile.wordSize))
                    out.replaceSubrange(
                        (place + axis * NoteFile.wordSize)..<(place + (axis + 1) * NoteFile.wordSize),
                        with: StrokeRecord.word(value + Float(by)))
                }
            }
            at += NoteFile.wordSize + count * ElementRecord.pointLength
        }
        // The data: its fields with the two frames set, Base64 and joined by commas as before.
        let reader = ElementRecord.Reader(bytes: record, page: page)
        guard let (data, last) = reader.dataStart else {
            throw refuse("element \(number)'s data is not where it is read")
        }
        var fields = try reader.dataFields(number: number - 1)
        let text = Data("\(frame.x),\(frame.y),\(frame.width),\(frame.height)".utf8)
        fields[frameField] = text
        fields[frameField + 1] = text
        let joined = Array(fields.map { $0.base64EncodedString() }.joined(separator: ",").utf8)
        out = Array(out[NoteFile.wordSize..<data]) + word(joined.count) + joined + Array(out[last...])
        return out
    }
}
