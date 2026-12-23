// Insert › Date and Time (#354): the moment as text, in the Mac's date and time format, for a
// typed text box.
import PortableFoundation

public enum DateText {
    /// `date` as the Mac writes a long date and a short time for `locale` and `timeZone`, with
    /// every no-break space as a plain one: the tablet's text box font is not known to draw the
    /// narrow no-break space Foundation puts before «AM».
    public static func text(
        _ date: Date, locale: Locale = .autoupdatingCurrent, timeZone: TimeZone = .autoupdatingCurrent
    ) -> String {
        let style = Date.FormatStyle(date: .long, time: .shortened, locale: locale, timeZone: timeZone)
        return date.formatted(style).replacing(/[\N{NO-BREAK SPACE}\N{NARROW NO-BREAK SPACE}]/, with: " ")
    }
}
