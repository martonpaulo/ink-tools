import AppKit
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import InkPagesKit
import NoteFormat
import SwiftUI
import UniformTypeIdentifiers

/// A note's ink as vectors (#365): each stroke the outline the tablet fills, as a PDF of the note or
/// an SVG of one page, sharp at any zoom. The template stays the raster the reader draws, under the
/// ink, since a template is a bitmap in the file; a picture stays its image, a text box its text.
nonisolated enum VectorExport {
    /// One stroke's ink: its path in page pixels, filled, and its pen tone's grey.
    struct Ink {
        let path: CGPath
        let grey: UInt8
    }

    /// The ink of `elements`, one path per stroke, in record order; pictures and text boxes have
    /// none.
    static func ink(_ elements: [PageElement]) -> [Ink] {
        elements.compactMap { element in
            guard case .stroke(let penColor, _) = element.content else { return nil }
            // shortcut: only black (0) is measured on a fixture, as `PageElement.Content` says; a
            // record colour that is no pen tone draws black. Upgrade with the device round of #327.
            let grey = UInt8((PenTone(rawValue: penColor) ?? .black).rawValue)
            if let rings = element.outline {
                let path = CGMutablePath()
                for ring in rings {
                    path.addLines(between: ring)
                    path.closeSubpath()
                }
                return Ink(path: path, grey: grey)
            }
            let line = CGMutablePath()
            line.addLines(between: element.points)
            // A stroke whose outline does not read is drawn along its points, as thin as a lifted
            // stroke whose box gives no width.
            return Ink(
                path: line.copy(
                    strokingWithWidth: LiftedInk.thinnestStroke, lineCap: .round, lineJoin: .round, miterLimit: 1),
                grey: grey)
        }
    }

    /// The elements of page `index` on a layer the page shows, as the page view draws them.
    static func shownElements(of note: NoteFile, page index: Int) throws -> [PageElement] {
        let visibility = note.pages[index].visibility
        return try note.elements(page: index).filter { element in
            let name = element.layer == 0 ? "MAINLAYER" : "LAYER\(element.layer)"
            return visibility.isEmpty || (visibility[name] ?? (name == "MAINLAYER"))
        }
    }

    /// The whole note as a PDF, one page per note page, each as large as the page on paper, with
    /// `words`, the note's recognised words, as an invisible text layer at their boxes, so the PDF
    /// is searchable (#364).
    static func pdf(note: NoteFile, words: [IndexedWord] = []) throws -> Data {
        let data = NSMutableData()
        guard let consumer = CGDataConsumer(data: data), let context = CGContext(consumer: consumer, mediaBox: nil, nil)
        else { throw PageExport.ExportError.noImage }
        let scale = PageExport.pointsPerInch / PageExport.dotsPerInch
        for index in note.pages.indices {
            let template = try PageExport.template(of: note, page: index)
            let size = CGSize(width: template.width, height: template.height)
            var box = CGRect(x: 0, y: 0, width: size.width * scale, height: size.height * scale)
            let info = [kCGPDFContextMediaBox as String: Data(bytes: &box, count: MemoryLayout<CGRect>.size)]
            context.beginPDFPage(info as CFDictionary)
            context.scaleBy(x: scale, y: scale)
            // Page pixels from the top left, as the reader stores them.
            context.translateBy(x: 0, y: size.height)
            context.scaleBy(x: 1, y: -1)
            context.interpolationQuality = .high
            draw(template, in: CGRect(origin: .zero, size: size), on: context)
            for element in try shownElements(of: note, page: index) {
                switch element.content {
                case .stroke:
                    for ink in ink([element]) {
                        context.setFillColor(gray: CGFloat(ink.grey) / CGFloat(UInt8.max), alpha: 1)
                        context.addPath(ink.path)
                        context.fillPath(using: .winding)
                    }
                case .picture(let png):
                    if let image = image(png) { draw(image, in: element.bounds, on: context) }
                case .textBox(let text, let fontSize):
                    TextPreview.draw(text, fontSize: fontSize, in: element.bounds, on: context)
                }
            }
            for word in ReadingOrder.sorted(words.filter { $0.page == index }) {
                drawInvisible(word.text, in: word.box, on: context)
            }
            context.endPDFPage()
        }
        context.closePDF()
        return data as Data
    }

    /// `text` drawn invisible across `box` (page pixels, a context whose y runs down): Helvetica at
    /// the box's height, stretched to its width, its baseline at the box's bottom less the font's
    /// descent, so a PDF reader finds and selects the word where the ink is (#364).
    static func drawInvisible(_ text: String, in box: CGRect, on context: CGContext) {
        guard !text.isEmpty, box.width > 0, box.height > 0 else { return }
        let font = CTFontCreateWithName(NoteWriter.textFont as CFString, box.height, nil)
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(string: text, attributes: [.font: font]) as CFAttributedString)
        let width = CTLineGetTypographicBounds(line, nil, nil, nil)
        guard width > 0 else { return }
        context.saveGState()
        context.setTextDrawingMode(.invisible)
        context.textMatrix = .identity
        context.translateBy(x: box.minX, y: box.maxY - CTFontGetDescent(font))
        // The page runs down; text runs up.
        context.scaleBy(x: box.width / width, y: -1)
        context.textPosition = .zero
        CTLineDraw(line, context)
        context.restoreGState()
    }

    /// Page `index` as an SVG document in page pixels.
    static func svg(note: NoteFile, page index: Int) throws -> String {
        let template = try PageExport.template(of: note, page: index)
        let (width, height) = (template.width, template.height)
        var body = [
            #"<svg xmlns="http://www.w3.org/2000/svg" width="\#(width)" height="\#(height)" viewBox="0 0 \#(width) \#(height)">"#,
            image(png: try PageExport.png(template), in: CGRect(x: 0, y: 0, width: width, height: height)),
        ]
        for element in try shownElements(of: note, page: index) {
            switch element.content {
            case .stroke:
                for ink in ink([element]) {
                    let grey = String(format: "#%02X%02X%02X", ink.grey, ink.grey, ink.grey)
                    body.append(#"<path fill="\#(grey)" fill-rule="nonzero" d="\#(pathData(ink.path))"/>"#)
                }
            case .picture(let png):
                body.append(image(png: png, in: element.bounds))
            case .textBox(let text, let fontSize):
                // As the tablet draws it (#649): Helvetica, the capitals' top `textInset` in from the
                // box's top left, so the first baseline is one cap height below that.
                let box = element.bounds
                let left = box.minX + NoteWriter.textInset.left
                let baseline =
                    box.minY + NoteWriter.textInset.top
                    + CTFontGetCapHeight(CTFontCreateWithName(NoteWriter.textFont as CFString, fontSize, nil))
                let lines = text.split(separator: "\n", omittingEmptySubsequences: false).enumerated().map {
                    #"<tspan x="\#(number(left))" dy="\#($0.offset == 0 ? "0" : "1.2em")">\#(escaped(String($0.element)))</tspan>"#
                }
                body.append(
                    #"<text x="\#(number(left))" y="\#(number(baseline))" font-family="\#(NoteWriter.textFont), Arial, sans-serif" font-size="\#(number(fontSize))">\#(lines.joined())</text>"#
                )
            }
        }
        body.append("</svg>")
        return body.joined(separator: "\n") + "\n"
    }

    // MARK: Drawing

    /// Draws `image` upright in `rect` of a context whose y axis runs down.
    private static func draw(_ image: CGImage, in rect: CGRect, on context: CGContext) {
        context.saveGState()
        context.translateBy(x: rect.minX, y: rect.maxY)
        context.scaleBy(x: 1, y: -1)
        context.draw(image, in: CGRect(origin: .zero, size: rect.size))
        context.restoreGState()
    }

    private static func image(_ png: Data) -> CGImage? {
        CGImageSourceCreateWithData(png as CFData, nil).flatMap { CGImageSourceCreateImageAtIndex($0, 0, nil) }
    }

    // MARK: SVG text

    private static func image(png: Data, in rect: CGRect) -> String {
        #"<image x="\#(number(rect.minX))" y="\#(number(rect.minY))" width="\#(number(rect.width))" height="\#(number(rect.height))" preserveAspectRatio="none" href="data:image/png;base64,\#(png.base64EncodedString())"/>"#
    }

    /// The SVG path data of `path`: moves, lines and closes, as the outlines and the strokes'
    /// widened lines hold, and curves for the round caps.
    static func pathData(_ path: CGPath) -> String {
        var parts: [String] = []
        path.applyWithBlock { element in
            let points = element.pointee.points
            let pair = { (point: CGPoint) in "\(number(point.x)) \(number(point.y))" }
            switch element.pointee.type {
            case .moveToPoint: parts.append("M" + pair(points[0]))
            case .addLineToPoint: parts.append("L" + pair(points[0]))
            case .addQuadCurveToPoint: parts.append("Q" + pair(points[0]) + " " + pair(points[1]))
            case .addCurveToPoint:
                parts.append("C" + pair(points[0]) + " " + pair(points[1]) + " " + pair(points[2]))
            case .closeSubpath: parts.append("Z")
            @unknown default: break
            }
        }
        return parts.joined()
    }

    /// A coordinate with at most two decimals, the precision of a 300 dpi pixel's hundredth.
    static func number(_ value: CGFloat) -> String {
        let rounded = (value * 100).rounded() / 100
        return Int(exactly: rounded).map(String.init) ?? String(format: "%.2f", rounded)
    }

    static func escaped(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }
}

/// File › Export as PDF… (the note, its words searchable, #364), Export as Markdown… (#364)
/// and Export Page as SVG… (the page in view; an SVG holds one page), each to a file the save panel
/// names after the note (#365). The Markdown waits for the note's words, as Copy Note as Text does;
/// the PDF goes without them only on the person's yes.
struct ExportCommands: View {
    @FocusedValue(\.pageImages) private var pages
    @FocusedValue(\.pageNavigator) private var navigator
    @FocusedValue(\.noteText) private var text

    /// The note's file name, which the exported file takes.
    private var name: String {
        text.map { $0.name.isEmpty ? Copy.untitledNote : $0.name } ?? Copy.untitledNote
    }

    var body: some View {
        let page = navigator?.wrappedValue.index
        let words = text?.index
        Button(Copy.exportPDF) {
            guard let note = pages?.note else { return }
            // While the handwriting is read, the PDF can still go out now, its words not searchable,
            // when the person says so: never without saying it (#364).
            guard words != nil || Self.exportWithoutWords() else { return }
            Self.save(name: name, types: [.pdf]) {
                try VectorExport.pdf(note: note, words: words?.textWords(pages: nil) ?? [])
            }
        }
        .disabled(pages == nil)
        .help(Copy.exportPDFHelp)
        Button(Copy.exportMarkdown) {
            guard let note = pages?.note, let text, words != nil else { return }
            Self.save(name: name, types: Self.markdownTypes) { Data(try Self.markdown(note, text: text).utf8) }
        }
        .disabled(pages == nil || words == nil)
        .help(words == nil ? Copy.textNotReady : Copy.exportMarkdownHelp)
        Button(Copy.exportPageSVG) {
            guard let note = pages?.note, let page else { return }
            Self.save(name: PageExport.name(note: name, page: page), types: [.svg]) {
                Data(try VectorExport.svg(note: note, page: page).utf8)
            }
        }
        .disabled(pages == nil || page == nil)
        .help(Copy.exportVectorHelp)
    }

    /// Markdown, or plain text: the same words, the file's kind the person picks in the save panel.
    static let markdownTypes = [UTType(filenameExtension: "md", conformingTo: .plainText) ?? .plainText, .plainText]

    /// The note as Markdown (#364): each page's Headings with their words and levels, text boxes and
    /// handwriting, from the note and its words in `text`. A Heading block that cannot be read fails.
    static func markdown(_ note: NoteFile, text: NoteText) throws -> String {
        let headings = try text.headings(of: note).get()
        let index = text.index
        let pages = try note.pages.indices.map { page in
            NoteMarkdown.Page(
                headings: headings.filter { $0.page == page }.map { heading in
                    .init(
                        level: heading.level, box: NoteText.rect(heading.box), text: text.words(in: heading))
                },
                textBoxes: try note.elements(page: page).compactMap { element in
                    guard case .textBox(let words, _) = element.content else { return nil }
                    return .init(box: element.bounds, text: words)
                },
                words: index?.textWords(pages: [page]) ?? [])
        }
        return NoteMarkdown.text(pages, untitled: Copy.heading)
    }

    /// Asks whether to export the PDF before the handwriting is read, its words not searchable;
    /// true for Export Without Words.
    static func exportWithoutWords() -> Bool {
        let alert = NSAlert()
        alert.messageText = Copy.wordsNotReadTitle
        alert.informativeText = Copy.wordsNotReadNext
        alert.addButton(withTitle: Copy.exportWithoutWords)
        alert.addButton(withTitle: Copy.cancel)
        return alert.runModal() == .alertFirstButtonReturn
    }

    /// Asks where to save, then writes what `make` gives; a failure says why in an alert. With more
    /// than one kind of file, the panel shows its File Format menu. False when nothing was written.
    @discardableResult
    static func save(name: String, types: [UTType], make: () throws -> Data) -> Bool {
        let panel = NSSavePanel()
        panel.allowedContentTypes = types
        panel.showsContentTypes = types.count > 1
        panel.nameFieldStringValue = name
        guard panel.runModal() == .OK, let url = panel.url else { return false }
        do {
            try make().write(to: url, options: .atomic)
            return true
        } catch {
            let alert = NSAlert()
            alert.messageText = Copy.exportFailed
            alert.informativeText = error.localizedDescription
            alert.runModal()
            return false
        }
    }
}
