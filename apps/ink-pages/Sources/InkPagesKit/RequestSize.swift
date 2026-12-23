// Whether one edit fits one request to the tablet's helper (#884), asked before the edit is drawn, so
// an edit the tablet cannot take is refused in plain words instead of failing on its way.
import PortableFoundation

/// The size of one request to the tablet helper, as inkctl counts it.
public enum RequestSize {
    /// The most bytes one request holds: `max_request_bytes` of inkctl.
    public static let limit = 64 * 1024
    /// What inkctl writes around the operations besides the note's path: the request's id, the
    /// action's name, the edit's id and the time, with room to spare.
    static let envelope = 1024
    /// The length of `\uXXXX`, one UTF-16 unit outside ASCII.
    private static let escape = 6

    /// At least the bytes inkctl writes for `json`: Python puts a space after each comma and colon,
    /// and writes a character outside ASCII as `\uXXXX`, 6 bytes for each UTF-16 unit. A comma inside
    /// a text counts too, so the result is never too small.
    static func bytes(of json: String) -> Int {
        json.utf16.reduce(0) { total, unit in
            switch unit {
            case UInt16(ascii: ","), UInt16(ascii: ":"): total + 2
            case 0x80...: total + escape
            default: total + 1
            }
        }
    }
}

extension UInt16 {
    fileprivate init(ascii character: Unicode.Scalar) { self = UInt16(UInt8(ascii: character)) }
}

extension TabletOperation {
    /// Whether the helper's operations of this edit fit one request. True for an edit the Mac writes.
    public var fitsOneRequest: Bool {
        let operations = helperOperations
        guard !operations.isEmpty else { return true }
        // An operation that cannot be encoded cannot be sent either.
        guard let data = try? JSONEncoder().encode(operations), let json = String(bytes: data, encoding: .utf8)
        else { return false }
        return RequestSize.bytes(of: json) + RequestSize.bytes(of: note) + RequestSize.envelope <= RequestSize.limit
    }
}
