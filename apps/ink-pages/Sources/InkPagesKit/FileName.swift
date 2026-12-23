// The parts of a path's text, for a file of the tablet, which this computer does not hold. The same
// answers as NSString's, which WebAssembly lacks (#969).
import PortableFoundation

enum FileName {
    /// What follows the last slash; a slash that ends the path is not counted.
    static func last(_ path: String) -> String {
        path.split(separator: "/").last.map(String.init) ?? (path.isEmpty ? "" : "/")
    }

    /// What follows the last dot of the file's name, empty for a name with none.
    static func pathExtension(_ path: String) -> String {
        dot(in: last(path)).map { String(last(path)[$0...].dropFirst()) } ?? ""
    }

    /// `name`, a file's name with no folder, without its extension.
    static func withoutExtension(_ name: String) -> String {
        dot(in: name).map { String(name[..<$0]) } ?? name
    }

    /// The dot that starts the extension: only dots before it, nothing after it or a space after it
    /// make it a part of the name.
    private static func dot(in name: String) -> String.Index? {
        guard let dot = name.lastIndex(of: ".") else { return nil }
        let after = name[dot...].dropFirst()
        return name[..<dot].allSatisfy { $0 == "." } || after.isEmpty || after.contains(" ") ? nil : dot
    }
}
