/// A text box's style the tablet keeps: bold and italic for the whole box (#404).
public struct TextBoxStyle: Sendable, Equatable, Hashable {
    public var bold: Bool
    public var italic: Bool

    public init(bold: Bool = false, italic: Bool = false) {
        self.bold = bold
        self.italic = italic
    }

    public static let plain = TextBoxStyle()
    public var isPlain: Bool { self == .plain }
}
