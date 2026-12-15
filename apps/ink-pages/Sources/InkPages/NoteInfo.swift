import Foundation
import NoteFormat
import SwiftUI

/// The facts Get Info shows about a note (#468), as Preview's Inspector shows a document's, each read
/// from the note file; a fact the file does not hold is nil, and the panel shows it as Unknown.
nonisolated struct NoteInfo: Equatable {
    enum Orientation: Equatable {
        case portrait, landscape, mixed
    }

    let pages: Int
    let bytes: Int
    let pageSize: CGSize
    let orientation: Orientation
    /// The page styles in use, each once, in page order.
    let templates: [String]
    /// The model code the header names (`APPLY_EQUIPMENT`).
    let device: String?
    /// The firmware that wrote the note: no header key names it in any note measured (`APP_VERSION`
    /// is 0 in every fixture), so it stays nil until one does.
    let firmware: String?
    let created: Date?
    let modified: Date?

    /// `modified` is the file's own date, from the tablet's listing or the Mac's file, which the
    /// note's bytes do not hold.
    init(note: NoteFile, modified: Date?) {
        pages = note.pages.count
        bytes = note.bytes.count
        pageSize = CGSize(width: note.pageSize.width, height: note.pageSize.height)
        let landscape = note.pages.filter(\.isHorizontal).count
        orientation = landscape == 0 ? .portrait : landscape == note.pages.count ? .landscape : .mixed
        var seen = Set<String>()
        templates = note.pages.compactMap(\.style).filter { seen.insert($0).inserted }
        device = note.header["APPLY_EQUIPMENT"].flatMap { $0.isEmpty || $0 == "none" ? nil : $0 }
        firmware = nil
        created = Self.created(fileID: note.header["FILE_ID"])
        self.modified = modified
    }

    /// The time a note was made, from the start of its `FILE_ID`: «F» and the tablet's clock as
    /// year, month, day, hour, minute and second (`F20261125064017…` on a note made at 06:40:17 on
    /// 2026-11-25), the rest random. Read in the Mac's time zone, as the tablet keeps no zone in it.
    static func created(fileID: String?) -> Date? {
        guard let fileID, fileID.hasPrefix("F"), fileID.count >= stampLength + 1 else { return nil }
        let stamp = String(fileID.dropFirst().prefix(stampLength))
        guard stamp.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
        return stampFormat.date(from: stamp)
    }

    private static let stampLength = 14
    private static let stampFormat: DateFormatter = {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.dateFormat = "yyyyMMddHHmmss"
        return format
    }()

    /// A page style as the panel names it: without the screen's suffix (`style_5mm_grid_a5x2`) and
    /// a landscape page's `h_` (`style_h_white_a5x2`), so one template reads the same either way.
    static func templateName(_ style: String) -> String {
        Copy.templateName(style.replacing(/_a\d+x\d*$/, with: "").replacing(/^style_h_/, with: "style_"))
    }
}

/// Get Info: the note's facts in a popover under the toolbar, from the toolbar's Get Info button or
/// Tools › Show Inspector (#468), in a grouped form as Preview's Inspector lists a file's.
struct NoteInfoView: View {
    /// The widest the app's other inspector, Style's, grows: a date and a page size fit on one line.
    static let width = StyleInspector.maxWidth

    let info: NoteInfo

    var body: some View {
        Form {
            Section {
                row(Copy.infoPages, String(info.pages))
                row(Copy.infoSize, info.bytes.formatted(.byteCount(style: .file)))
                row(Copy.infoPageSize, Copy.pixels(Int(info.pageSize.width), Int(info.pageSize.height)))
                row(Copy.infoOrientation, Copy.orientation(info.orientation))
                row(
                    Copy.infoTemplates,
                    info.templates.isEmpty ? nil : info.templates.map(NoteInfo.templateName).joined(separator: "\n"))
            }
            Section {
                row(Copy.infoDevice, info.device.map(Copy.deviceName))
                row(Copy.infoFirmware, info.firmware)
                row(Copy.infoCreated, info.created?.formatted(date: .abbreviated, time: .shortened))
                row(Copy.infoModified, info.modified?.formatted(date: .abbreviated, time: .shortened))
            }
        }
        .formStyle(.grouped)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Copy.getInfo)
        .frame(width: Self.width)
        .fixedSize(horizontal: false, vertical: true)
    }

    /// One fact, or Unknown where the file holds none, never an empty or zero value.
    private func row(_ title: String, _ value: String?) -> some View {
        LabeledContent(title) {
            // The primary colour: the secondary one fails contrast in light (3.9:1, #521 audit).
            Text(value ?? Copy.unknown)
                .multilineTextAlignment(.trailing)
                .foregroundStyle(.primary)
                .textSelection(.enabled)
        }
    }
}
