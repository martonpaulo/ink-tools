import InkPagesKit
import NoteFormat
import Testing

/// The grid and the rulers of a page (#336): the step comes from the template's name or the registry, and the
/// millimeter from the page's dots per inch.
@Suite struct PageGridTests {
    static let dotsPerInch = Registry.NotefileFormatVersions.recognitionBoxDotsPerInch
    static let fallback = Registry.NotefilePageGrid.defaultStepMillimeters

    @Test func aSystemTemplateNamesItsStep() {
        #expect(PageGrid.millimeters(ofStyle: "style_5mm_grid_a5x2") == 5)
        #expect(PageGrid.millimeters(ofStyle: "style_8mm_ruled_line_a5x2") == 8)
        #expect(PageGrid.millimeters(ofStyle: "style_10mm_grid") == 10)
        #expect(PageGrid.millimeters(ofStyle: "style_8mm") == 8)
    }

    @Test func aTemplateWithNoStepNamesNone() {
        let styles = [
            "style_white_a5x2", "style_white", "user_week", "user_5mm_grid", "style_mm_grid", "style_0mm_grid",
            "style_5cm_grid", "style_5mmgrid", "style_",
        ]
        for style in styles {
            #expect(PageGrid.millimeters(ofStyle: style) == nil, "\(style)")
        }
    }

    @Test func theTemplatesStepWins() {
        let grid = PageGrid(style: "style_8mm_ruled_line_a5x2", defaultMillimeters: Self.fallback, dotsPerInch: 300)
        #expect(grid.millimeters == 8)
        #expect(grid.fromTemplate)
        #expect(abs(grid.step - 8 * 300 / 25.4) < 1e-9)
    }

    @Test func aBlankPageTakesTheRegistrysStep() {
        for style in ["style_white_a5x2", nil] {
            let grid = PageGrid(style: style, defaultMillimeters: Self.fallback, dotsPerInch: Self.dotsPerInch)
            #expect(grid.millimeters == Self.fallback)
            #expect(!grid.fromTemplate)
        }
    }

    /// The Manta's page is 1920 pixels across and 162.56 mm at 300 dots per inch (`docs/supernote.md`).
    @Test func theMillimeterIsThePagesOwn() {
        let grid = PageGrid(style: nil, defaultMillimeters: Self.fallback, dotsPerInch: Self.dotsPerInch)
        #expect(abs(1920 / grid.pixelsPerMillimeter - 162.56) < 1e-9)
    }
}
