import AppKit
import CoreGraphics
import Foundation
import ImageIO
import InkPagesKit
import NoteFormat
import SwiftUI

/// Cut, Copy and Paste of a selection's elements across pages and notes (#327): a cut or a copy
/// puts the elements on the pasteboard as our own type, beside the PNG and the recognised text
/// other apps read (#323); a paste inserts them again as new elements through the write path,
/// drawn at once.
extension EditSession {
    /// The elements `records` of `page` as a clipping, read from the Mac's copy; nil when the
    /// note cannot be edited, nothing is named, or an element cannot be copied as it is: a stroke
    /// whose pen colour is not one of the pen tones.
    /// shortcut: the Mac's copy, not where an edit still on its way puts the elements; a copy
    /// made while a move is on its way pastes the elements where they were before it.
    func clipping(records: Set<Int>, page: Int) -> ElementClipping? {
        guard canEdit, !records.isEmpty else { return nil }
        let elements = ((try? base.elements(page: page)) ?? []).filter { records.contains($0.record) }
        let copied: [ClipElement] = elements.compactMap { element in
            switch element.content {
            case .stroke(let penColor, let thickness):
                PenTone(rawValue: penColor).map { tone in
                    GeometryShape(element).map { .geometry($0, penColor: tone, penWidth: thickness) }
                        ?? .stroke(points: element.points, penColor: tone, thickness: thickness)
                }
            case .textBox(let text, let fontSize):
                .textBox(text: text, frame: EditRect(element.bounds), fontSize: Int(fontSize.rounded()))
            case .picture(let png):
                .picture(png: png, frame: EditRect(element.bounds))
            }
        }
        guard copied.count == records.count else { return nil }
        return ElementClipping(copied, from: ElementClipping.Source(note: tabletPath, page: page))
    }

    /// How far down and right a paste in place moves from the elements it was copied from on the
    /// same page, in page pixels, so it never hides them, as Keynote offsets a pasted object.
    static let pasteOffset = 40

    /// Pastes `clipping` on `page`: its centre at `pointer` (page pixels), or where it was when
    /// there is none, `pasteOffset` further when that is on its own copied page, kept on the page;
    /// each picture written in `pictureFolder` for inkctl to copy. Drawn at once, sent in the
    /// background; Undo is the backup kept before the send. Throws `PasteRefusal` with its reason.
    @discardableResult
    func paste(_ clipping: ElementClipping, page: Int, at pointer: CGPoint?) throws -> Bool {
        guard canEdit else { return false }
        return try insert(placed(clipping, page: page, at: pointer), page: page)
    }

    /// Deletes the selected elements of `page` (#327): drawn at once as the template where they
    /// were, sent in the background; Undo puts them back from the backup kept before the send.
    @discardableResult
    func deleteElements(page: Int, elements: [MovedElement]) -> Bool {
        record(.deleteElements(page: page, elements: elements))
    }

    /// Where a paste of `clipping` on `page` puts each element, as `paste` defines it.
    func placed(_ clipping: ElementClipping, page: Int, at pointer: CGPoint?) throws -> [ClipElement] {
        guard !pictureOnItsWay(page) else { throw PasteRefusal.imageOnItsWay }
        let size = pageSize(page)
        let frame = clipping.frame.rect
        let onItsOwnPage = clipping.sources.last == ElementClipping.Source(note: tabletPath, page: page)
        let centre =
            pointer
            ?? (onItsOwnPage
                ? CGPoint(x: frame.midX + CGFloat(Self.pasteOffset), y: frame.midY + CGFloat(Self.pasteOffset)) : nil)
        guard let placed = clipping.placed(at: centre, width: size.width, height: size.height) else {
            throw PasteRefusal.largerThanThePage
        }
        return placed
    }

    /// Inserts elements already placed on `page` as new elements, drawn at once.
    func insert(_ placed: [ClipElement], page: Int) throws -> Bool {
        guard
            case .insertElements(let elements) = try ElementClipping.change(
                inserting: placed, picturesIn: try pictureFolder())
        else { return false }
        let edit = NoteEdit.pasteElements(page: page, elements: elements)
        guard fitsOneRequest(edit) else { throw PasteRefusal.tooLargeToSend }
        return insert(edit, image: ClipDrawing.image(of: elements))
    }

    /// Why Cut may not delete the elements it copied from `page` as `clipping`: they could not be
    /// pasted back, for their ink or for their size (#884); nil when they could.
    func cutRefusal(of clipping: ElementClipping?, page: Int) -> String? {
        guard let clipping else { return Copy.cannotCut }
        // Nothing is written there: only the length of the path counts.
        let folder = (try? pictureFolder()) ?? FileManager.default.temporaryDirectory
        let paste = NoteEdit.pasteElements(page: page, elements: clipping.measured(picturesIn: folder))
        return fitsOneRequest(paste) ? nil : Copy.tooLargeToSend
    }

    /// Whether the tablet can take `edit` in one request (#884).
    func fitsOneRequest(_ edit: NoteEdit) -> Bool {
        TabletOperation(edit, note: tabletPath, baseHash: "")?.fitsOneRequest ?? true
    }
}

extension GeometryShape {
    /// The shape `element` is on the tablet (#884); nil for ink, and for a shape the tablet's helper
    /// cannot insert again as it is, such as a turned ellipse, which is copied as its outline.
    init?(_ element: PageElement) {
        switch element.shape {
        case .line: self.init(lineThrough: element.points)
        case .polygon: self.init(polygonOutline: element.points)
        case .circle, .ellipse: self.init(ellipseOutline: element.points)
        case nil: return nil
        }
    }
}

/// Why a paste of elements was not made (#327).
enum PasteRefusal: Error, Equatable {
    /// An image's change is on its way to the page: the tablet renumbers its elements.
    case imageOnItsWay
    /// The copied elements are wider or taller than the page.
    case largerThanThePage
    /// The elements make a request larger than the tablet takes (#884).
    case tooLargeToSend
}

/// The picture of pasted elements while they are on their way (#327): as the tablet draws them,
/// each stroke in its pen tone and width, each text box in Helvetica at its inset, each picture in
/// its greys, see-through elsewhere.
nonisolated enum ClipDrawing {
    /// The box the picture covers, in page pixels: every element's box, grown by half the widest
    /// stroke so its ink is not cut.
    static func frame(of elements: [HelperElement]) -> EditRect? {
        guard let first = elements.first else { return nil }
        let box = elements.dropFirst().reduce(first.box) { $0.union($1.box) }
        let grow = Int((elements.map(width).max() ?? 0).rounded(.up))
        return EditRect(left: box.left - grow, top: box.top - grow, right: box.right + grow, bottom: box.bottom + grow)
    }

    /// A stroke's or a shape's line width in page pixels; zero for a box.
    private static func width(_ element: HelperElement) -> Double {
        switch element {
        case .stroke(_, _, let thickness): Double(thickness) / Self.hundredths
        case .geometry(_, _, let penWidth): Double(penWidth) / Self.hundredths
        case .text, .picture: 0
        }
    }

    /// A stroke's thickness and a shape's width count hundredths of a pixel, as the record stores
    /// a width.
    private static let hundredths = Double(Registry.NotefileWriterByteEdit.widthUnitsPerPixel)

    /// A Heading's band over `rect`: filled with the band's grey, or hatched with it.
    /// shortcut: the band covers the box the Mac sent; the tablet's covers the lasso of the text it
    /// drew, a few pixels off, which the pulled note then shows.
    private static func drawBand(
        _ band: (band: UInt8, ink: UInt8, hatched: Bool), in rect: EditRect, on context: CGContext
    ) {
        context.setFillColor(CGColor(gray: CGFloat(band.band) / CGFloat(UInt8.max), alpha: 1))
        guard band.hatched else {
            context.fill(rect.rect)
            return
        }
        let width = rect.right - rect.left
        for row in 0..<(rect.bottom - rect.top) {
            for column in 0..<width where NoteWriter.hatchCovers(row: row, column: column) {
                context.fill(CGRect(x: rect.left + column, y: rect.top + row, width: 1, height: 1))
            }
        }
    }

    /// A Heading's ink when it has one, else the element's own tone.
    private static func gray(_ ink: UInt8?, or tone: CGFloat) -> CGColor {
        CGColor(gray: (ink.map { CGFloat($0) } ?? tone) / CGFloat(UInt8.max), alpha: 1)
    }

    /// With a `heading` level, the elements are drawn on one band in its ink, as the tablet titles
    /// a selection (#345).
    static func image(of elements: [HelperElement], heading: Int? = nil) -> CGImage? {
        let title = heading.flatMap(NoteWriter.headingBand(level:))
        guard let frame = frame(of: elements), frame.right > frame.left, frame.bottom > frame.top,
            let context = CGContext(
                data: nil, width: frame.right - frame.left, height: frame.bottom - frame.top, bitsPerComponent: 8,
                bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return nil }
        // Page pixels run down; the bitmap's rows run up.
        context.translateBy(x: 0, y: CGFloat(frame.bottom - frame.top))
        context.scaleBy(x: 1, y: -1)
        context.translateBy(x: CGFloat(-frame.left), y: CGFloat(-frame.top))
        context.setLineCap(.round)
        context.setLineJoin(.round)
        if let title, let first = elements.first {
            drawBand(title, in: elements.dropFirst().reduce(first.box) { $0.union($1.box) }, on: context)
        }
        for element in elements {
            switch element {
            case .stroke(let points, let penColor, _):
                context.addLines(between: points)
                context.setStrokeColor(gray(title?.ink, or: CGFloat(penColor.rawValue)))
                context.setLineWidth(width(element))
                context.strokePath()
            case .geometry(let shape, let penColor, _):
                context.addPath(ShapeDrawing.path(shape))
                context.setStrokeColor(gray(title?.ink, or: CGFloat(penColor.rawValue)))
                context.setLineWidth(width(element))
                context.strokePath()
            case .text(let text, let rect, let fontSize, let style, let heading):
                // A Heading's box is drawn on its band, in the band's ink, as the tablet titles it (#404).
                let band = heading.flatMap(NoteWriter.headingBand(level:))
                if let band { drawBand(band, in: rect, on: context) }
                TextPreview.draw(
                    text, fontSize: Double(fontSize), style: style, tone: (title ?? band)?.ink ?? 0, in: rect.rect,
                    on: context)
            case .picture(let file, let rect):
                guard let source = CGImageSourceCreateWithURL(URL(filePath: file) as CFURL, nil),
                    let picture = CGImageSourceCreateImageAtIndex(source, 0, nil)
                else { continue }
                let box = rect.rect
                context.saveGState()
                context.translateBy(x: box.minX, y: box.maxY)
                context.scaleBy(x: 1, y: -1)
                context.draw(picture, in: CGRect(origin: .zero, size: box.size))
                context.restoreGState()
            }
        }
        return context.makeImage()
    }
}

extension NoteText {
    /// The selection `items` of `page` as Edit › Copy and a drag out give it: its PNG, PDF and
    /// recognised text (#323), with its elements as our own type when `editor` can edit the note
    /// (#327, #517).
    func selectionProvider(
        of note: NoteFile, page: Int, selected items: [Selectable], editor: EditSession?
    ) -> NSItemProvider {
        let provider = provider(of: note, page: page, selected: items)
        guard let clipping = editor?.clipping(records: Set(items.map(\.record)), page: page) else { return provider }
        return ElementPasteboard.adding(clipping, to: provider)
    }
}

/// Our own pasteboard type beside what other apps read (#327).
enum ElementPasteboard {
    static let type = NSPasteboard.PasteboardType(ElementClipping.pasteboardType)

    /// `provider` with `clipping` added as our own type.
    static func adding(_ clipping: ElementClipping, to provider: NSItemProvider) -> NSItemProvider {
        let data = try? clipping.data()
        provider.registerDataRepresentation(forTypeIdentifier: ElementClipping.pasteboardType, visibility: .all) {
            done in
            done(data, data == nil ? CocoaError(.coderInvalidValue) : nil)
            return nil
        }
        return provider
    }

    /// The clipping `pasteboard` holds; nil when it holds none, or what it holds cannot be read.
    static func clipping(on pasteboard: NSPasteboard) -> ElementClipping? {
        pasteboard.data(forType: type).flatMap { try? ElementClipping(data: $0) }
    }

    /// Edit › Add to Clipboard: `clipping` gathered after the one `pasteboard` holds, as the
    /// tablet's Collection gathers lassoed pieces (#249), so one paste lands them together. Other
    /// apps get the gathered elements as one PNG, drawn as `ClipDrawing` draws a paste, its
    /// pictures written in `folder`, and the text already there.
    static func gather(_ clipping: ElementClipping, on pasteboard: NSPasteboard, picturesIn folder: URL) {
        let gathered = Self.clipping(on: pasteboard)?.gathering(clipping) ?? clipping
        guard let data = try? gathered.data() else { return }
        let text = pasteboard.string(forType: .string)
        let png = (try? ElementClipping.change(inserting: gathered.elements, picturesIn: folder)).flatMap {
            change -> Data? in
            guard case .insertElements(let elements) = change, let image = ClipDrawing.image(of: elements) else {
                return nil
            }
            return try? PageExport.png(image)
        }
        pasteboard.clearContents()
        pasteboard.setData(data, forType: type)
        if let png { pasteboard.setData(png, forType: .png) }
        if let text { pasteboard.setString(text, forType: .string) }
    }
}

/// Edit › Add to Clipboard: the selection's elements gathered after those already copied, so one
/// paste lands them together, as the tablet's Collection gathers lassoed pieces (#327, #249).
struct GatherCommand: View {
    private var focus = FocusedSelection()

    var body: some View {
        let (editor, selected) = (focus.editor, focus.selected)
        let clipping = selected.flatMap { editor?.clipping(records: Set($0.items.map(\.record)), page: $0.page) }
        Button(Copy.addToClipboard) {
            if let clipping, let folder = try? editor?.pictureFolder() {
                ElementPasteboard.gather(clipping, on: .general, picturesIn: folder)
            }
        }
        .keyboardShortcut(MenuKey.addToClipboard)
        .disabled(clipping == nil)
        .help(clipping == nil ? Copy.addToClipboardHelp : "")
    }
}
