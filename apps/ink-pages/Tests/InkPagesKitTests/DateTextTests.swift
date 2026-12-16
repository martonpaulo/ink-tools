import Foundation
import InkPagesKit
import Testing

/// Insert › Date and Time's text (#354): the Mac's long date and short time, in plain spaces.
@Suite struct DateTextTests {
    /// 2026-12-02 09:30 in UTC.
    static let moment = Date(timeIntervalSince1970: 1_796_203_800)
    static let utc = TimeZone(identifier: "UTC") ?? .gmt

    @Test func theTextIsTheLongDateAndTheShortTimeOfTheLocale() {
        let english = DateText.text(Self.moment, locale: Locale(identifier: "en_US"), timeZone: Self.utc)
        #expect(english.contains("December 2, 2026") && english.contains("9:30 AM"), "\(english)")
        let portuguese = DateText.text(Self.moment, locale: Locale(identifier: "pt_BR"), timeZone: Self.utc)
        #expect(portuguese.contains("2 de dezembro de 2026") && portuguese.contains("9:30"), "\(portuguese)")
    }

    @Test func theTextHoldsNoNoBreakSpace() {
        for identifier in ["en_US", "fr_FR", "pt_BR", "de_DE"] {
            let text = DateText.text(Self.moment, locale: Locale(identifier: identifier), timeZone: Self.utc)
            #expect(!text.contains(/[\N{NO-BREAK SPACE}\N{NARROW NO-BREAK SPACE}]/), "\(identifier): \(text)")
        }
    }
}
