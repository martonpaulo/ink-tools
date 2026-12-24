import Foundation
import Testing

@testable import NoteFormat

/// Notes the owner's tablet wrote, made by the agent with inkctl (no person's data), each page
/// beside the tablet's own PNG of it from `inkctl note png` (#261). A page drawn by NoteFormat
/// must match the tablet's PNG within `tolerance`.
@Suite struct FixtureTests {
    /// The share of pixels whose grey may differ by more than `threshold`; measured at most
    /// 0.003 % on these pages and the handwriting test pages, 2026-11-25.
    static let tolerance = 0.005 / 100
    static let threshold = 16

    static let pages: [(note: String, page: Int)] = [
        ("blank", 1), ("content", 1), ("content", 2), ("content", 3), ("content", 4),
        ("templates", 1), ("templates", 2), ("templates", 3),
        ("custom-template-tablet", 1), ("landscape-tablet", 1),
    ]

    static func fixture(_ name: String) throws -> Data {
        let url = try #require(Bundle.module.url(forResource: "Fixtures/\(name)", withExtension: nil))
        return try Data(contentsOf: url)
    }

    @Test(arguments: pages)
    func testPageMatchesTheTablet(note: String, page: Int) throws {
        try Self.expectMatchesTablet(note: note, page: page, tablet: "\(note)-p\(page).png")
    }

    /// Page `page` (from 1) of `note.note`, drawn, differs from the tablet's PNG by `tolerance` at most.
    static func expectMatchesTablet(note: String, page: Int, tablet name: String) throws {
        let file = try NoteFile(data: try fixture("\(note).note"))
        let drawn = try file.render(page: page - 1)
        let tablet = try PageBitmap(imageData: try fixture(name))
        let share = try #require(drawn.differingShare(from: tablet, threshold: threshold))
        #expect(share <= tolerance, "\(note) page \(page): \(share * 100) % differ")
    }

    /// A page with typed text shows whole on every system, Linux and WebAssembly too (#976): the tablet
    /// keeps the drawn text in the page's layer, so reading it needs no font. Page 1 of `content.note`
    /// holds text boxes and matches the tablet's PNG; no call on the way throws a drawing refusal.
    @Test func aPageWithTypedTextDrawsWithoutAFont() throws {
        let file = try NoteFile(data: try Self.fixture("content.note"))
        let hasText = (0..<file.pages.count).contains { page in
            ((try? file.elements(page: page)) ?? []).contains { $0.kind == .textBox }
        }
        #expect(hasText)
        for page in 1...file.pages.count {
            try Self.expectMatchesTablet(note: "content", page: page, tablet: "content-p\(page).png")
        }
    }

    /// A picture the tablet inserted (#512): a synthetic grey ramp with a band of greys 97 to 102,
    /// measured on the Manta 2026-11-29. Inside a picture or text box element's box the layer takes
    /// `RattaRLE.pictureCodes`, and every pixel matches; `content.note`'s text box and picture match
    /// with it too.
    @Test func aTabletPictureMatchesTheTablet() throws {
        try Self.expectMatchesTablet(note: "picture-tablet", page: 1, tablet: "picture-tablet-p1.png")
    }

    /// A custom template picked in NOTE's template list (#308): a synthetic PNG copied to MyStyle,
    /// no ink. A landscape note made with the screen turned (#291): one line of `inkctl ink write`
    /// strokes. Both drawn as the tablet draws them, the landscape page wide and upright.
    @Test func testTabletCustomTemplateAndLandscapeMetadata() throws {
        let custom = try NoteFile(data: try Self.fixture("custom-template-tablet.note"))
        #expect(custom.pages.map(\.style) == ["user_inktools-test-template"])
        let landscape = try NoteFile(data: try Self.fixture("landscape-tablet.note"))
        #expect(landscape.pages.map(\.isHorizontal) == [true])
        let drawn = try landscape.render(page: 0)
        #expect((drawn.width, drawn.height) == (2560, 1920))
    }

    @Test func testTabletNoteMetadata() throws {
        let file = try NoteFile(data: try Self.fixture("content.note"))
        #expect(file.version == 20_260_016)
        #expect(file.pageSize == (1920, 2560))
        #expect(
            file.pages.map(\.style) == [
                "style_white_a5x2", "style_5mm_grid_a5x2", "style_8mm_ruled_line_a5x2", "style_5mm_dots_a5x2",
            ])
    }
}
