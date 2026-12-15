// The record bytes of a text box, a picture and a Heading band (#649), the area elements beside
// the stroke of `StrokeRecord`. Every head word, section value and data field is copied from the
// tablet's own records in the fixtures `elements-tablet.note`, `picture-tablet.note` and
// `headings-tablet.note` (`docs/research/2026-11-note-format.md` › Element records), never derived.
import CoreGraphics
import Foundation

/// One area element for `AreaRecord`: its frame on the page and what it holds.
struct AreaElement: Equatable {
    enum Content: Equatable {
        /// A text box: its text, its font size in page pixels and its creation stamp, the
        /// tablet's `yyyyMMddHHmmss` and six more digits.
        case textBox(text: String, fontSize: Double, created: String)
        /// A picture: the PNG file the record holds, in Manta greys.
        case picture(png: Data)
        /// A Heading band: its style (one of `headingStyles`) and the element numbers of the
        /// strokes it covers.
        case heading(style: Int, covers: [Int])
    }

    let content: Content
    let rect: PageRect
}

/// The bytes of one area record, from its head to its end, without the length word before it.
/// The layout is `StrokeRecord`'s; the values that differ by kind are in the registry item
/// notefile.writer-byte-edit.
enum AreaRecord {
    static let values = Registry.NotefileWriterByteEdit.self
    /// The order of the per-kind lists of the registry: text box, picture, Heading.
    enum Kind: Int {
        case textBox, picture, heading
    }

    static func kind(_ content: AreaElement.Content) -> Kind {
        switch content {
        case .textBox: .textBox
        case .picture: .picture
        case .heading: .heading
        }
    }

    /// The frame's last pixel column and row, as the record stores them: a picture's edge is one
    /// past its last pixel, a text box's and a band's is its last pixel.
    static func edges(_ element: AreaElement) -> (right: Int, bottom: Int) {
        let inset = kind(element.content) == .picture ? 0 : 1
        return (element.rect.x + element.rect.width - inset, element.rect.y + element.rect.height - inset)
    }

    /// The frame in screen units: down from the top and in from the right edge. The tablet's
    /// own records fit a scale over the page less one pixel; it rounds from its own finer
    /// position, so a stored unit can differ from this by one.
    /// shortcut: one unit off at worst (measured on every area record of the fixtures); a
    /// device round shows whether that moves the frame, and the record then copies the tablet's
    /// own computation.
    static func units(x: Int, y: Int) -> (down: Int, inFromRight: Int) {
        let (screenWidth, screenHeight) = (values.screenUnits[0], values.screenUnits[1])
        let (pageWidth, pageHeight) = StrokeRecord.mantaPage
        let down = (Double(y) * Double(screenHeight) / Double(pageHeight - 1)).rounded()
        let inFromRight = (Double(pageWidth - 1 - x) * Double(screenWidth) / Double(pageWidth - 1)).rounded()
        return (Int(down), Int(inFromRight))
    }

    /// The frame's corners in page pixels: a text box and a picture as a closed ring from the
    /// bottom left, a Heading band as its top left, top right, bottom right and bottom left.
    static func corners(_ element: AreaElement) -> [(x: Int, y: Int)] {
        let (left, top) = (element.rect.x, element.rect.y)
        let (right, bottom) = edges(element)
        if kind(element.content) == .heading {
            return [(left, top), (right, top), (right, bottom), (left, bottom)]
        }
        return [(left, bottom), (right, bottom), (right, top), (left, top), (left, bottom)]
    }

    /// The stored points: the five corners of a frame, or a band's top right and bottom left.
    static func points(_ element: AreaElement) -> [(down: Int, inFromRight: Int)] {
        let (left, top) = (element.rect.x, element.rect.y)
        let (right, bottom) = edges(element)
        if kind(element.content) == .heading { return [units(x: right, y: top), units(x: left, y: bottom)] }
        return corners(element).map { units(x: $0.x, y: $0.y) }
    }

    /// The 20 data fields, before their Base64: two zeros, the element type, the creation stamp,
    /// the frame twice, three `none`, `0`, the font size, `none`, the content, the style or the
    /// PNG again, then the end fields.
    static func dataFields(_ element: AreaElement) -> [Data] {
        let rect = element.rect
        let frame = "\(rect.x),\(rect.y),\(rect.width),\(rect.height)"
        let none = Data("none".utf8)
        // Each kind's type, creation stamp and font size; its content and style; its first end field.
        let head: [String]
        let body: [Data]
        let first: Int
        switch element.content {
        case .textBox(let text, let size, let stamp):
            head = ["0", stamp, String(format: "%f", size)]
            body = [Data(text.utf8), Data(values.textBoxStyle.utf8)]
            first = values.textBoxEndField
        case .picture(let png):
            head = [String(elementType(element)), "none", String(format: "%f", 0.0)]
            body = [png, png]
            first = 0
        case .heading(let bandStyle, _):
            head = [String(bandStyle), "none", String(format: "%f", 0.0)]
            body = [none, none]
            first = 0
        }
        let start = ["0", "0", head[0], head[1], frame, frame, "none", "none", "none", "0", head[2], "none"]
        let end = [String(first), "1", "1", "0", "none", ""]
        return start.map { Data($0.utf8) } + body + end.map { Data($0.utf8) }
    }

    /// The element type in section 4: the kind's own, or a Heading's style.
    static func elementType(_ element: AreaElement) -> Int {
        if case .heading(let style, _) = element.content { return style }
        return values.areaElementTypes[kind(element.content).rawValue]
    }

    static func bytes(_ element: AreaElement, page: Int, number: Int) -> [UInt8] {
        let kind = kind(element.content)
        var out: [UInt8] = []
        func int(_ value: Int) { out += NoteWriter.word(value) }
        func name(_ text: String) {
            let utf8 = Array(text.utf8)
            out += utf8 + [UInt8](repeating: 0, count: StrokeRecord.nameLength - utf8.count)
        }
        // The head: pen and colour 0, the kind's width word, then the stroke head words, the page
        // (a picture stores 0), the record class and the main layer.
        for value in [0, 0, values.areaThickness[kind.rawValue]] + values.strokeHead { int(value) }
        for value in [kind == .picture ? 0 : page, 0, 0, values.areaRecordClass, 0] { int(value) }
        name(kindName(kind))
        let (right, bottom) = edges(element)
        let grow = values.areaBoxGrowth
        for value in [element.rect.x, element.rect.y, 0, 0, right + grow, bottom + grow, -1] { int(value) }
        int(values.screenUnits[1])
        int(values.screenUnits[0])
        name(values.areaDocument)
        for value in [1, 0, 0, 0, 0] { int(value) }
        // The arrays: no disabled area, the points, a zero pressure and angle and a draw flag per
        // point, no smoothed point.
        let points = points(element)
        int(0)
        int(points.count)
        for point in points {
            int(point.down)
            int(point.inFromRight)
        }
        int(points.count)
        out += [UInt8](repeating: 0, count: 2 * points.count)
        int(points.count)
        out += [UInt8](repeating: 0, count: ElementRecord.word * points.count)
        int(points.count)
        out += [UInt8](repeating: 1, count: points.count)
        int(0)
        int(0)
        // The trail status, the operation, the element number, fixed values, then the numbers of
        // the strokes a band covers.
        int(0)
        int(values.areaOperations[kind.rawValue])
        int(number)
        for value in StrokeRecord.trailTail { int(value) }
        let covers: [Int]
        if case .heading(_, let numbers) = element.content { covers = numbers } else { covers = [] }
        int(covers.count)
        for value in covers { int(value) }
        out += [UInt8](repeating: 0, count: StrokeRecord.groupFields) + [1]
        // The outline, one ring of the frame's corners.
        let ring = corners(element)
        int(1)
        int(ring.count)
        for corner in ring {
            out += StrokeRecord.word(Float(corner.x)) + StrokeRecord.word(Float(corner.y))
        }
        int(1)
        out += StrokeRecord.ringEnd
        int(-1)
        out += withUnsafeBytes(of: Double(1).bitPattern.littleEndian, Array.init)
        out.append(0)
        int(0)
        int(0)
        for value in values.areaPageSize + [elementType(element)] { int(value) }
        out.append(0)
        // The data, its fields Base64 and joined by commas, then `none` and the record's end.
        let data = Array(dataFields(element).map { $0.base64EncodedString() }.joined(separator: ",").utf8)
        int(data.count)
        out += data
        let none = Array("none".utf8)
        int(none.count)
        out += none
        int(0)
        int(StrokeRecord.endWord)
        int(0)
        out += [UInt8](repeating: 0, count: StrokeRecord.endPadding)
        return out
    }

    static func kindName(_ kind: Kind) -> String {
        let names = Registry.NotefileFormatVersions.self
        switch kind {
        case .textBox: return names.textBoxKind
        case .picture: return names.pictureKind
        case .heading: return names.headingKind
        }
    }
}
