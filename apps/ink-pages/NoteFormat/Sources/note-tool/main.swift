// note-tool: the measurements of #263. `diff` compares two notes page by page; `move`,
// `picture` and `text` write an edited copy through NoteWriter, the Mac route; `stroke` writes
// real stroke records for the device round of #648, and `element` real text box, picture, Heading
// and keyword elements for the device round of #649; `elements` and `change` list and change a
// page's elements through NoteWriter.change for the device round of #911.
import Foundation
import NoteFormat

let usage = """
    usage: note-tool diff BEFORE AFTER
           note-tool move FILE --from N --to M --out FILE
           note-tool picture FILE --page N --image PNG --rect X,Y,W,H --out FILE
           note-tool text FILE --page N --text TEXT --rect X,Y,W,H [--size PX] --out FILE
           note-tool stroke FILE --page N [--layer L] --out FILE
           note-tool element FILE --page N [--image PNG] [--heading X,Y,W,H] --out FILE
           note-tool elements FILE --page N
           note-tool change FILE --page N --records R,R --erase|--delete|--erase-along X,Y;X,Y... --out FILE
           note-tool change FILE --page N --records R --move DX,DY --out FILE
    Pages count from 1, as the tablet shows them. `diff` finds each page of BEFORE in AFTER by its
    PAGEID and says which of its blocks kept their bytes; it never prints their content. `stroke`
    adds four test waves, one in each pen tone, to the page as real strokes. `element` adds one
    text box, one picture (a grey ramp without --image), one black Heading band (over the ink at
    --heading, else below the picture) and the typed keyword «mac» as real elements. `elements` lists
    each element of the page by its record number, kind, shape and box, never its text. `change` makes one
    change of `NoteWriter.change` to the elements named by record number, along the tool's path in page
    pixels, for the device rounds of #911.
    Exit codes: 0 done, 2 usage, 3 unreadable file, 4 the edit was refused.
    """

enum Exit: Int32 {
    case done = 0
    case usage = 2
    case unreadable = 3
    case refused = 4
}

func fail(_ message: String, _ code: Exit) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(code.rawValue)
}

/// Writes one line of the tool's product to standard output.
func say(_ line: String) {
    FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

func read(_ path: String) -> NoteFile {
    do {
        return try NoteFile(data: try Data(contentsOf: URL(fileURLWithPath: path)))
    } catch {
        fail("\(path): \(error)", .unreadable)
    }
}

func diff(_ beforePath: String, _ afterPath: String) {
    for line in NoteDiff.lines(read(beforePath), read(afterPath)) {
        say(line)
    }
}

/// The command, its positional arguments and its `--key value` options.
func parse(_ given: [String]) -> (String, [String], [String: String]) {
    var arguments = given
    guard let command = arguments.first else { fail(usage, .usage) }
    arguments.removeFirst()
    var positional: [String] = []
    var options: [String: String] = [:]
    while let argument = arguments.first {
        arguments.removeFirst()
        if argument.hasPrefix("--") {
            guard let value = arguments.first else { fail(usage, .usage) }
            options[String(argument.dropFirst(2))] = value
            arguments.removeFirst()
        } else {
            positional.append(argument)
        }
    }
    return (command, positional, options)
}

let (command, positional, options) = parse(Array(CommandLine.arguments.dropFirst()))

func number(_ key: String) -> Int {
    guard let text = options[key], let value = Int(text), value >= 1 else { fail(usage, .usage) }
    return value - 1
}

func rect(_ key: String = "rect") -> PageRect {
    let parts = (options[key] ?? "").split(separator: ",").compactMap { Int($0) }
    guard parts.count == 4, parts[2] > 0, parts[3] > 0 else { fail(usage, .usage) }
    return PageRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3])
}

func write(_ edit: () throws -> [UInt8]) {
    guard let out = options["out"] else { fail(usage, .usage) }
    do {
        try Data(try edit()).write(to: URL(fileURLWithPath: out))
    } catch {
        fail("refused: \(error)", .refused)
    }
}

switch command {
case "diff":
    guard positional.count == 2 else { fail(usage, .usage) }
    diff(positional[0], positional[1])
case "move":
    guard positional.count == 1 else { fail(usage, .usage) }
    let file = read(positional[0])
    let (from, to) = (number("from"), number("to"))
    write { try NoteWriter.movePage(file, from: from, to: to) }
case "picture":
    guard positional.count == 1, let image = options["image"] else { fail(usage, .usage) }
    let file = read(positional[0])
    let (page, area) = (number("page"), rect())
    guard let data = FileManager.default.contents(atPath: image) else { fail("\(image): unreadable", .unreadable) }
    write { try NoteWriter.drawPicture(file, page: page, imageData: data, in: area) }
case "text":
    guard positional.count == 1, let text = options["text"] else { fail(usage, .usage) }
    let file = read(positional[0])
    let (page, area) = (number("page"), rect())
    let size = Double(options["size"] ?? "48") ?? 48
    write { try NoteWriter.drawText(file, page: page, text: text, in: area, fontSize: size) }
case "stroke":
    guard positional.count == 1 else { fail(usage, .usage) }
    let file = read(positional[0])
    let page = number("page")
    let layer = Int(options["layer"] ?? "0") ?? -1
    // Four waves down the page, black to near white, as the study note of #362 drew them.
    let strokes = [0, 157, 201, 254].enumerated().map { row, tone in
        PenStroke(
            points: (0..<60).map { step in
                CGPoint(x: 300 + Double(step) * 22, y: 600 + Double(row) * 300 + 60 * sin(Double(step) / 5))
            },
            tone: tone, thickness: 500, layer: layer)
    }
    write { try NoteWriter.addStrokes(file, page: page, strokes: strokes) }
case "element":
    guard positional.count == 1 else { fail(usage, .usage) }
    let file = read(positional[0])
    let page = number("page")
    // A ramp of every grey, black to white, left to right.
    let ramp = Array(0...UInt8.max)
    let rows = Array(repeating: ramp, count: 64)
    let given = options["image"].map { image in
        guard let data = FileManager.default.contents(atPath: image) else { fail("\(image): unreadable", .unreadable) }
        return data
    }
    let band = options["heading"] == nil ? PageRect(x: 300, y: 1300, width: 700, height: 120) : rect("heading")
    write {
        let drawn = PageBitmap(width: ramp.count, height: rows.count, pixels: rows.flatMap { $0 })
        let elements: [NewElement] = [
            .textBox(rect: PageRect(x: 300, y: 300, width: 900, height: 60), text: "Mac text box", fontSize: 40),
            .picture(rect: PageRect(x: 300, y: 500, width: 400, height: 300), png: try given ?? drawn.pngData()),
            .heading(rect: band, style: "1000254"),
            .keyword(rect: nil, text: "mac"),
        ]
        return try NoteWriter.addElements(file, page: page, elements: elements)
    }
case "elements":
    guard positional.count == 1 else { fail(usage, .usage) }
    let file = read(positional[0])
    let page = number("page")
    do {
        for element in try file.elements(page: page) {
            let box = element.bounds
            say(
                "\(element.record) \(element.kind) \(element.shape?.rawValue ?? "-") "
                    + "\(Int(box.minX)),\(Int(box.minY)),\(Int(box.width)),\(Int(box.height))")
        }
    } catch {
        fail("\(positional[0]): \(error)", .unreadable)
    }
case "change":
    guard positional.count == 1 else { fail(usage, .usage) }
    let file = read(positional[0])
    let page = number("page")
    let records = (options["records"] ?? "").split(separator: ",").compactMap { Int($0) }
    func path(_ key: String) -> [CGPoint]? {
        options[key].map { text in
            text.split(separator: ";").map { pair in
                let xy = pair.split(separator: ",").compactMap { Double($0) }
                guard xy.count == 2 else { fail(usage, .usage) }
                return CGPoint(x: xy[0], y: xy[1])
            }
        }
    }
    let change: ElementChange
    if let points = path("erase") {
        change = .erase(path: points)
    } else if let points = path("delete") {
        change = .delete(loop: points)
    } else if let points = path("erase-along") {
        change = .eraseAlong(path: points)
    } else if let shift = path("move"), shift.count == 1 {
        change = .move(dx: shift[0].x, dy: shift[0].y)
    } else {
        fail(usage, .usage)
    }
    write { try NoteWriter.change(file, page: page, records: records, change) }
default:
    fail(usage, .usage)
}
