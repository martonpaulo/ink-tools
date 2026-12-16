import CoreGraphics
import Foundation
import InkPagesKit
import InkPagesTestSupport
import PDFKit
import Testing

@testable import InkPages
@testable import NoteFormat

/// A note's ink as vectors (#365), over notes the tablet wrote: `elements-tablet.note` (23 strokes,
/// two text boxes and a picture) and `landscape-tablet.note` (11 strokes on a landscape page).
struct VectorExportTests {
    @Test func eachStrokeIsOnePath() throws {
        let note = try Fixtures.note("elements-tablet.note")
        let elements = try VectorExport.shownElements(of: note, page: 0)
        #expect(VectorExport.ink(elements).count == 23)
        let svg = try VectorExport.svg(note: note, page: 0)
        #expect(svg.components(separatedBy: "<path ").count - 1 == 23)
        #expect(svg.components(separatedBy: "<image ").count - 1 == 2, "the template and the picture")
        #expect(svg.components(separatedBy: "<text ").count - 1 == 2)
        let document = try XMLDocument(data: Data(svg.utf8))
        #expect(document.rootElement()?.attribute(forName: "viewBox")?.stringValue == "0 0 1920 2560")
    }

    @Test func aStrokeWithoutItsOutlineIsDrawnAlongItsPoints() throws {
        let stroke = try #require(try Fixtures.note("landscape-tablet.note").elements(page: 0).first)
        let bare = PageElement(
            content: stroke.content, shape: nil, layer: 0, bounds: stroke.bounds, points: stroke.points, outline: nil,
            record: stroke.record)
        let ink = try #require(VectorExport.ink([bare]).first)
        #expect(stroke.bounds.insetBy(dx: -4, dy: -4).contains(ink.path.boundingBoxOfPath))
        #expect(ink.path.boundingBoxOfPath.width >= 1 && ink.grey == 0)
    }

    /// A whole number past the largest integer stopped the export (#895).
    @Test(arguments: [(CGFloat(12), "12"), (12.346, "12.35"), (-0.5, "-0.50"), (1e20, "100000000000000000000.00")])
    func aCoordinateOfAnySizeIsWritten(value: CGFloat, text: String) {
        #expect(VectorExport.number(value) == text)
    }

    @Test func thePDFHasEveryPageAsLargeAsOnPaperLandscapeWide() throws {
        let portrait = try Fixtures.note("elements-tablet.note")
        let pdf = try #require(PDFDocument(data: try VectorExport.pdf(note: portrait)))
        #expect(pdf.pageCount == portrait.pages.count)
        let wide = try #require(
            PDFDocument(data: try VectorExport.pdf(note: try Fixtures.note("landscape-tablet.note"))))
        let box = try #require(wide.page(at: 0)).bounds(for: .mediaBox)
        #expect(abs(box.width - 2560 * 72 / 300) < 1 && abs(box.height - 1920 * 72 / 300) < 1)
    }

    /// The recognised words are an invisible text layer (#364): the PDF's text holds them in reading
    /// order, accents kept, and a word selects where its box is; the page still draws the same.
    @Test func theWordsAreAnInvisibleTextLayerAtTheirBoxes() throws {
        let note = try Fixtures.note("landscape-tablet.note")
        let words = [
            IndexedWord(page: 0, text: "segunda", box: CGRect(x: 300, y: 900, width: 400, height: 90), source: .mac),
            IndexedWord(page: 0, text: "café", box: CGRect(x: 300, y: 600, width: 260, height: 90), source: .tablet),
            IndexedWord(page: 0, text: "manhã", box: CGRect(x: 700, y: 610, width: 300, height: 90), source: .tablet),
        ]
        let page = try #require(PDFDocument(data: try VectorExport.pdf(note: note, words: words))?.page(at: 0))
        let text = try #require(page.string)
        #expect(text.contains("café") && text.contains("manhã") && text.contains("segunda"))
        let order = ["café", "manhã", "segunda"].compactMap { text.range(of: $0)?.lowerBound }
        #expect(order.count == 3 && order == order.sorted(), "reading order: \(text)")
        // A word's selection lies on its box: page pixels at 300 dpi, the PDF in points from the bottom.
        let scale = 72.0 / 300
        let height = page.bounds(for: .mediaBox).height
        let range = (text as NSString).range(of: "café")
        let found = try #require(page.selection(for: range)).bounds(for: page)
        let box = words[1].box
        #expect(abs(found.minX - box.minX * scale) < 2 && abs(found.maxX - box.maxX * scale) < 2, "\(found)")
        let middle = height - box.midY * scale
        #expect(found.minY - 2 < middle && middle < found.maxY + 2, "\(found)")
        // Invisible: the drawn page is the same with and without the words.
        let plain = try #require(PDFDocument(data: try VectorExport.pdf(note: note))?.page(at: 0))
        let size = (width: 640, height: 480)
        let withWords = try Self.greys(page, width: size.width, height: size.height)
        #expect(withWords == (try Self.greys(plain, width: size.width, height: size.height)))
    }

    /// Drawn back at 300 dpi, the vector page covers the ink the reader draws, inside the strokes'
    /// boxes: the text boxes are drawn in the Mac's font, not the tablet's.
    @Test(arguments: ["landscape-tablet.note", "elements-tablet.note"])
    func theVectorPageCoversTheDrawnInk(name: String) throws {
        let note = try Fixtures.note(name)
        let drawn = try note.render(page: 0)
        let page = try #require(PDFDocument(data: try VectorExport.pdf(note: note))?.page(at: 0))
        let vector = try Self.greys(page, width: drawn.width, height: drawn.height)
        let strokes = try note.elements(page: 0).filter { $0.kind == .stroke }.map(\.bounds)
        var both = 0
        var either = 0
        for y in 0..<drawn.height {
            for x in 0..<drawn.width where strokes.contains(where: { $0.contains(CGPoint(x: x, y: y)) }) {
                let a = drawn.pixels[y * drawn.width + x] < 128
                let b = vector[y * drawn.width + x] < 128
                if a || b { either += 1 }
                if a && b { both += 1 }
            }
        }
        #expect(either > 0)
        // 0.93 and 0.95 measured: a 4-pixel stroke's smoothed edge pixels stay lighter than the
        // reader's hard edge, with no shift (a pixel either way drops it below 0.82).
        #expect(Double(both) / Double(either) >= 0.9)
    }

    /// A text box is drawn where the tablet draws it (#649): in the PDF, its first dark column and
    /// row inside the box are within 2 pixels of the tablet's own drawing of `elements-tablet.note`;
    /// the SVG names Helvetica at the same inset.
    @Test func aTextBoxIsDrawnWhereTheTabletDrawsIt() throws {
        let note = try Fixtures.note("elements-tablet.note")
        let drawn = try note.render(page: 0, template: false)
        let page = try #require(PDFDocument(data: try VectorExport.pdf(note: note))?.page(at: 0))
        let vector = try Self.greys(page, width: drawn.width, height: drawn.height)
        let boxes = try note.elements(page: 0).filter { $0.kind == .textBox }.map(\.bounds)
        #expect(boxes.count == 2)
        for box in boxes {
            let tablet = try #require(Self.inkStart(drawn.pixels, width: drawn.width, in: box))
            let mac = try #require(Self.inkStart(vector, width: drawn.width, in: box))
            #expect(abs(tablet.x - mac.x) <= 2 && abs(tablet.y - mac.y) <= 2, "\(box): \(mac) for \(tablet)")
        }
        let svg = try VectorExport.svg(note: note, page: 0)
        #expect(svg.contains(#"font-family="Helvetica, Arial, sans-serif""#))
        let left = try #require(boxes.first).minX + NoteWriter.textInset.left
        #expect(svg.contains(#"<text x="\#(VectorExport.number(left))""#))
    }

    /// The preview of a text box on its way is drawn where the tablet draws it (#264, #649): its
    /// first dark column and row are within 2 pixels of the tablet's own drawing of each box of
    /// `elements-tablet.note`. In the system font at the box's corner, they were 20 pixels off.
    @Test func aTextBoxPreviewIsDrawnWhereTheTabletDrawsIt() throws {
        let note = try Fixtures.note("elements-tablet.note")
        let drawn = try note.render(page: 0, template: false)
        let boxes = try note.elements(page: 0).filter { $0.kind == .textBox }
        #expect(boxes.count == 2)
        for element in boxes {
            guard case .textBox(let text, let fontSize) = element.content else { continue }
            let box = element.bounds.integral
            let (width, height) = (Int(box.width), Int(box.height))
            let image = try #require(
                TextPreview.image(text, width: width, height: height, fontSize: Int(fontSize.rounded())))
            let context = try #require(
                CGContext(
                    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
            context.setFillColor(gray: 1, alpha: 1)
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            // The context's rows run from the top in memory, as the page's do.
            let preview = Array(
                UnsafeBufferPointer(start: context.data?.assumingMemoryBound(to: UInt8.self), count: width * height))
            let tablet = try #require(Self.inkStart(drawn.pixels, width: drawn.width, in: box))
            let mac = try #require(
                Self.inkStart(preview, width: width, in: CGRect(x: 0, y: 0, width: width, height: height)))
            let (x, y) = (mac.x + Int(box.minX), mac.y + Int(box.minY))
            #expect(abs(tablet.x - x) <= 2 && abs(tablet.y - y) <= 2, "\(box): (\(x), \(y)) for \(tablet)")
        }
    }

    /// The first column and the first row with a dark pixel inside `box`.
    static func inkStart(_ pixels: [UInt8], width: Int, in box: CGRect) -> (x: Int, y: Int)? {
        let rect = box.integral
        var column = Int.max
        var row = Int.max
        for y in Int(rect.minY)..<Int(rect.maxY) {
            for x in Int(rect.minX)..<Int(rect.maxX) where pixels[y * width + x] < 128 {
                column = min(column, x)
                row = min(row, y)
            }
        }
        return column == Int.max ? nil : (column, row)
    }

    /// A PDF page drawn into greys at `width` x `height` pixels, rows from the top.
    static func greys(_ page: PDFPage, width: Int, height: Int) throws -> [UInt8] {
        let context = try #require(
            CGContext(
                data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue))
        context.setFillColor(gray: 1, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        let box = page.bounds(for: .mediaBox)
        context.scaleBy(x: CGFloat(width) / box.width, y: CGFloat(height) / box.height)
        page.draw(with: .mediaBox, to: context)
        let data = try #require(context.data)
        // A bitmap context's first row is the image's top row.
        return Array(UnsafeBufferPointer(start: data.assumingMemoryBound(to: UInt8.self), count: width * height))
    }
}
