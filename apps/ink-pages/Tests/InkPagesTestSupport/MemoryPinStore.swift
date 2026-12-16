import InkPagesKit

/// A defaults store in memory, so no test writes the app's own defaults.
public final class MemoryPinStore: RoutePinStore {
    public var values: [String: Any] = [:]

    public init() {}

    public func string(forKey key: String) -> String? { values[key] as? String }
    public func set(_ value: Any?, forKey key: String) { values[key] = value }
    public func removeObject(forKey key: String) { values[key] = nil }
}
