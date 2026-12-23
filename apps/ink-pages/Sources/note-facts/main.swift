// note-facts: what the reader and the rules make of one `.note` file, as text. scripts/wasm-check.sh
// runs the native build and the WebAssembly build over the same notes and compares every line (#969).
import InkPagesKit
import NoteFormat
import PortableFoundation

let usage = """
    usage: note-facts templates NOTE FOLDER
           note-facts read NOTE FOLDER
           note-facts damage NOTE COUNT
    templates writes each page's custom template to FOLDER/<page>.png. read prints the note's facts, and
    takes that template's grey pixels, one byte each, from FOLDER/<page>.grey. damage reads COUNT damaged
    copies of the note and prints what each gives. Pages count from 1.
    Exit codes: 0 done, 2 usage, 3 unreadable file.
    """

enum Command {
    /// The program's name, the mode, the note and the mode's own argument.
    static let argumentCount = 4
    static let unreadable: Int32 = 3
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
    default: fail(usage, 2)
    }
} catch {
    fail("\(arguments[2]): \(error)", Command.unreadable)
}
