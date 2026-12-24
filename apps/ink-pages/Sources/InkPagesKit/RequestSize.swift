// Whether one edit fits one request to the tablet's helper (#884, #894), asked before the edit is sent, so
// an edit the tablet cannot take is refused in plain words, with the limit, instead of failing on its way.
// The limits and the examples every side runs are registry/edit-requests.json; `EditLimit` is its copy.
import PortableFoundation

/// The size of one request to the tablet helper, as inkctl counts it.
public enum RequestSize {
    /// The most bytes one request holds: `max_request_bytes` of inkctl.
    public static let limit = EditLimit.requestBytes.most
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

    /// The first limit `request`, the helper's `{ path, ops }`, goes past, or nil when the helper takes
    /// it all. In order: the operations, then each operation's elements, texts and keyword, then the
    /// bytes. A length counts UTF-16 units, as the helper's JavaScript does.
    public static func refusal(of request: HelperJSON) throws -> LimitRefusal? {
        let operations = request["ops"]?.items ?? []
        if let refusal = LimitRefusal(.operations, count: operations.count) { return refusal }
        for (index, operation) in operations.enumerated() {
            if let refusal = refusal(of: operation, number: index + 1) { return refusal }
        }
        guard let json = String(bytes: try JSONEncoder().encode(request), encoding: .utf8) else {
            throw EncodingError.invalidValue(request, .init(codingPath: [], debugDescription: "not UTF-8"))
        }
        return LimitRefusal(.requestBytes, count: bytes(of: json) + envelope)
    }

    private static func refusal(of operation: HelperJSON, number: Int) -> LimitRefusal? {
        let name = operation["op"]?.text
        let elements = operation["elements"]?.items ?? []
        let named = max(elements.count, operation["nums"]?.items?.count ?? 0)
        if let refusal = LimitRefusal(.elements, count: named, operation: number) { return refusal }
        var texts = elements.filter { $0["kind"]?.text == "text" }.map { $0["text"]?.text ?? "" }
        if name == "modifyElements", let text = operation["text"]?.text { texts.append(text) }
        for text in texts {
            if let refusal = LimitRefusal(.text, count: text.utf16.count, operation: number) { return refusal }
        }
        guard name == "insertKeyword" else { return nil }
        return LimitRefusal(.keyword, count: (operation["text"]?.text ?? "").utf16.count, operation: number)
    }
}

/// An edit the helper would refuse, refused before it is sent (#894): the limit and its sentence.
public struct LimitRefusal: Error, Sendable, Equatable {
    public let limit: EditLimit
    /// The plain sentence, with the limit in it.
    public let sentence: String

    /// nil when `count` is within the limit; `operation` is the change's number from 1.
    init?(_ limit: EditLimit, count: Int, operation: Int = 0) {
        guard count > limit.most else { return nil }
        self.limit = limit
        sentence = limit.sentence
            .replacingOccurrences(of: "{most}", with: String(limit.most))
            .replacingOccurrences(of: "{count}", with: String(count))
            .replacingOccurrences(of: "{operation}", with: String(operation))
    }
}

/// A JSON value, so a request made anywhere, by `TabletOperation` or in the examples, is checked by one rule.
public enum HelperJSON: Sendable, Equatable, Codable {
    case null
    case bool(Bool)
    case integer(Int)
    case number(Double)
    case string(String)
    case array([HelperJSON])
    case object([String: HelperJSON])

    public init(from decoder: any Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() {
            self = .null
        } else if let bool = try? value.decode(Bool.self) {
            self = .bool(bool)
        } else if let integer = try? value.decode(Int.self) {
            self = .integer(integer)
        } else if let number = try? value.decode(Double.self) {
            self = .number(number)
        } else if let string = try? value.decode(String.self) {
            self = .string(string)
        } else if let array = try? value.decode([HelperJSON].self) {
            self = .array(array)
        } else {
            self = .object(try value.decode([String: HelperJSON].self))
        }
    }

    public func encode(to encoder: any Encoder) throws {
        var value = encoder.singleValueContainer()
        switch self {
        case .null: try value.encodeNil()
        case .bool(let bool): try value.encode(bool)
        case .integer(let integer): try value.encode(integer)
        case .number(let number): try value.encode(number)
        case .string(let string): try value.encode(string)
        case .array(let array): try value.encode(array)
        case .object(let object): try value.encode(object)
        }
    }

    /// The field `key` of an object; nil for any other value.
    public subscript(key: String) -> HelperJSON? {
        guard case .object(let fields) = self else { return nil }
        return fields[key]
    }

    /// The items of an array; nil for any other value.
    public var items: [HelperJSON]? {
        guard case .array(let items) = self else { return nil }
        return items
    }

    /// The text of a string; nil for any other value.
    public var text: String? {
        guard case .string(let text) = self else { return nil }
        return text
    }
}

extension UInt16 {
    fileprivate init(ascii character: Unicode.Scalar) { self = UInt16(UInt8(ascii: character)) }
}

/// The helper's request of one edit, as inkctl and the extension send it.
private struct HelperRequest: Encodable {
    let path: String
    let ops: [HelperOperation]
}

extension TabletOperation {
    /// The limit this edit's request goes past, or nil when the helper takes it; nil for an edit the
    /// computer writes. Throws when the request cannot be encoded, so it cannot be sent either.
    public func limitRefusal() throws -> LimitRefusal? {
        let operations = helperOperations
        guard !operations.isEmpty else { return nil }
        let data = try JSONEncoder().encode(HelperRequest(path: note, ops: operations))
        return try RequestSize.refusal(of: try JSONDecoder().decode(HelperJSON.self, from: data))
    }

    /// Whether the helper's operations of this edit fit one request. True for an edit the Mac writes.
    public var fitsOneRequest: Bool {
        do {
            return try limitRefusal() == nil
        } catch {
            return false
        }
    }
}
