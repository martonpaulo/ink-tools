import InkPagesKit
import SwiftUI

/// An image edit that waits on its preview (#357): the selected image, the change Vision found for
/// it, and the image before and after it, both in Manta greys.
struct ImageChangeRequest: Identifiable {
    let id = UUID()
    let page: Int
    let items: [Selectable]
    let change: PictureChange
    let before: CGImage
    let after: CGImage
}

/// Remove Image Background and Straighten Image before they are sent (#357): the image before and
/// after, side by side at the same height, as the tablet will show them. Return applies, Escape
/// cancels, as Preview's Adjust Color sheet does.
struct ImageChangePreview: View {
    /// The sheet's width in points: two images side by side.
    static let width: CGFloat = 560
    /// Each image's height, in points.
    static let imageHeight = CGFloat(220)
    /// The gap between the sheet's parts, and between an image and its caption.
    static let spacing: CGFloat = 16
    static let captionSpacing: CGFloat = 6

    let editor: EditSession
    let request: ImageChangeRequest
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: Self.spacing) {
            Text(Copy.name(of: request.change)).font(.headline)
            HStack(alignment: .top, spacing: Self.spacing) {
                side(request.before, caption: Copy.imageCaption(after: false))
                side(request.after, caption: Copy.imageCaption(after: true))
            }
            Text(Copy.imageChangeNote(request.change)).font(.callout).foregroundStyle(.secondary)
                // A narrow window wraps the note, never cuts it.
                .fixedSize(horizontal: false, vertical: true)
            HStack {
                Spacer()
                SheetCancelButton()
                Button(Copy.apply) {
                    let (items, page, change) = (request.items, request.page, request.change)
                    Task { await editor.edit(items, page: page, change) }
                    dismiss()
                }
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(InsertPageSheet.inset)
        .frame(width: Self.width)
    }

    /// One image on white, as the page shows it, with its caption under it.
    private func side(_ image: CGImage, caption: String) -> some View {
        VStack(spacing: Self.captionSpacing) {
            Image(image, scale: 1, label: Text(caption))
                .resizable()
                .scaledToFit()
                .background(.white)
                // A hairline shows where a white image ends on the light sheet.
                .overlay(Rectangle().strokeBorder(.separator))
                .frame(maxWidth: .infinity)
                .frame(height: Self.imageHeight)
            Text(caption).font(.callout).foregroundStyle(.secondary).accessibilityHidden(true)
        }
    }
}

/// Remove Image Background and Straighten Image of one image (#357): Vision finds the subject or
/// the page in the Mac's copy, and the preview sheet shows the image before and after.
extension EditSession {
    /// What Vision looks for in an image.
    enum ImageFinding {
        case subject, page
    }

    /// Finds the subject or the page of the one selected image `items` of `page` and opens its
    /// preview; when Vision finds nothing, or the change would keep the image as it is, the bar
    /// says so and nothing opens.
    @discardableResult
    func previewImageChange(_ items: [Selectable], page: Int, finding: ImageFinding) async -> Bool {
        guard canEdit, imageFinding == nil, items.count == 1, let item = items.first, item.isPicture,
            !pictureOnItsWay(page)
        else { return false }
        imageFinding = finding
        defer { imageFinding = nil }
        let original = baseElements(page, records: [item.record])
        guard let picture = original.first else { return false }
        let matrix = ElementChain(original, page: page, after: pending.map(\.edit)).matrix
        do {
            let pixels = try await PictureImport.pixels(
                shown, page: page, record: picture.record, box: picture.box, matrix: matrix)
            guard let before = PictureImport.image(of: pixels) else {
                throw PictureImport.Failure.unreadable("the image")
            }
            let change: PictureChange
            let edited: PictureEdit?
            switch finding {
            case .subject:
                guard let mask = try await ImageVision.subjectMask(of: before) else {
                    refusal = Copy.refusal(.noSubject)
                    return false
                }
                (change, edited) = (.removeBackground(mask: mask), pixels.masked(by: mask))
            case .page:
                guard let corners = try await ImageVision.documentCorners(of: before) else {
                    refusal = Copy.refusal(.noPage)
                    return false
                }
                (change, edited) = (.straighten(corners: corners), pixels.straightened(corners: corners))
            }
            guard let edited, let after = PictureImport.image(of: edited) else {
                refusal = Copy.refusal(finding == .page ? .noPage : .imageNotRead)
                return false
            }
            // A subject that fills the image leaves nothing to remove, and nothing is sent.
            guard edited != pixels else {
                refusal = Copy.refusal(.noBackground)
                return false
            }
            imageChange = ImageChangeRequest(page: page, items: items, change: change, before: before, after: after)
            return true
        } catch {
            refusal = Copy.refusal(.imageNotRead)
            return false
        }
    }
}
