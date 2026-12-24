// note-facts: what the reader and the rules make of one `.note` file, as text. scripts/wasm-check.sh
// runs the native build and the WebAssembly build over the same notes and compares every line (#969).
import InkPagesKit
import NoteFormat
import PortableFoundation

let usage = """
    usage: note-facts templates NOTE FOLDER
           note-facts read NOTE FOLDER
           note-facts damage NOTE COUNT
           note-facts write NOTE OUT
           note-facts edits CONTRACT -
    templates writes each page's custom template to FOLDER/<page>.png. read prints the note's facts, and
    takes that template's grey pixels, one byte each, from FOLDER/<page>.grey. damage reads COUNT damaged
    copies of the note and prints what each gives. write writes to OUT the note with the stroke, the shapes
    and the picture of the written facts on its page 1, for the tablet check of #973. edits prints, for each
    example of CONTRACT (registry/edit-requests.json), the limit the core refuses it for, or `taken` (#894).
    Pages count from 1.
    Exit codes: 0 done, 2 usage, 3 unreadable file.
    """

enum Command {
    /// The program's name, the mode, the note and the mode's own argument.
    static let argumentCount = 4
    static let unreadable: Int32 = 3
}

/// The examples of registry/edit-requests.json, as `edits` reads them (#894).
struct EditExamples: Decodable {
    struct Example: Decodable {
        let name: String
        let request: HelperJSON
    }
    let examples: [Example]
}

func fail(_ message: String, _ code: Int32) -> Never {
    print(message)
    exit(code)
}

let arguments = CommandLine.arguments
guard arguments.count == Command.argumentCount else { fail(usage, 2) }

do {
    let bytes = [UInt8](try Data(contentsOf: URL(filePath: arguments[2])))
    switch (arguments[1], Int(arguments[3])) {
    case ("templates", _):
        let note = try NoteFile(bytes: bytes)
        let folder = URL(filePath: arguments[3], directoryHint: .isDirectory)
        for page in note.pages.indices {
            try note.customTemplate(page: page)?.write(to: folder.appending(path: "\(page + 1).png"))
        }
    case ("read", _):
        let folder = URL(filePath: arguments[3], directoryHint: .isDirectory)
        NoteFacts(templates: folder).read(bytes)
    case ("damage", let count?):
        for number in 0..<count {
            // Printed first: a copy that stops the program is the one named last.
            print("damaged copy \(number + 1)")
            NoteFacts(templates: nil).readDamaged(Damage.copy(of: bytes, number: number))
        }
    case ("write", _):
        let written = try NoteFacts.drawnNote(try NoteFile(bytes: bytes), page: 0, now: Date())
        try Data(written).write(to: URL(filePath: arguments[3]))
        print("\(arguments[3]): \(written.count) bytes, page 1 with a stroke, an ellipse, an arrow and a picture")
    case ("edits", _):
        for example in try JSONDecoder().decode(EditExamples.self, from: Data(bytes)).examples {
            print("\(example.name): \(try RequestSize.refusal(of: example.request)?.limit.rawValue ?? "taken")")
        }
    default: fail(usage, 2)
    }
} catch {
    fail("\(arguments[2]): \(error)", Command.unreadable)
}
