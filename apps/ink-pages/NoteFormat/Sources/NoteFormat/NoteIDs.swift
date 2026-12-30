// The ids a new page and a new note take (#922), in the form the tablet writes: `P` or `F`, the
// local time to the microsecond in 20 digits, and 12 letters and digits, as in the fixtures'
// `P20261129110411053038aleUJ1BJXUnd` and `F202611250640174785798XVBQK3Vkr5R`.
import PortableFoundation

public enum NoteIDs {
    static let letters = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
    static let randomLength = 12

    /// A new `PAGEID` made at `date` in `timeZone`.
    public static func page(
        at date: Date, in timeZone: TimeZone = .current, random: inout some RandomNumberGenerator
    ) -> String {
        "P" + id(at: date, in: timeZone, random: &random)
    }

    /// A new `FILE_ID` made at `date` in `timeZone`.
    public static func file(
        at date: Date, in timeZone: TimeZone = .current, random: inout some RandomNumberGenerator
    ) -> String {
        "F" + id(at: date, in: timeZone, random: &random)
    }

    static func id(at date: Date, in timeZone: TimeZone, random: inout some RandomNumberGenerator) -> String {
        NoteWriter.creationStamp(date, in: timeZone)
            + String((0..<randomLength).map { _ in letters.randomElement(using: &random) ?? "0" })
    }
}
