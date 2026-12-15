// Compares, page by page, what NoteFormat reads with what snnote-swift reads (#465). Built only by
// scripts/compare-snnote.sh, in a scratch package beside a pinned snnote-swift; never part of the
// app or of NoteFormat. Prints counts and record kind names only, never a note's content.
import Foundation
import NoteFormat
import SNNote

/// One page's counts: NoteFormat's strokes, pictures, text boxes and stepped-over records, and
/// snnote-swift's drawn records by kind.
struct PageCounts {
    var strokes = 0, pictures = 0, textBoxes = 0, skipped = 0
    var drawn: [String: Int] = [:]

    /// The drawn records that NoteFormat reads as strokes: ink of any kind but a frame, a
    /// Heading's box or a picture, which snnote-swift names `bitmap`.
    var drawnStrokes: Int {
        drawn.filter { !["frame", "headingBox", "bitmap"].contains($0.key) }.values.reduce(0, +)
    }
}

func name(_ kind: SNStroke.Kind) -> String {
    switch kind {
    case .freehand: "freehand"
    case .straightLine: "straightLine"
    case .headingBox: "headingBox"
    case .frame: "frame"
    case .star: "star"
    case .other(let name): name
    }
}

let folder = URL(filePath: CommandLine.arguments[1], directoryHint: .isDirectory)
let notes = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
    .filter { $0.pathExtension == "note" }
    .sorted { $0.lastPathComponent < $1.lastPathComponent }
var differing = 0
var pages = 0
for url in notes {
    let data = try Data(contentsOf: url)
    let file = try NoteFile(data: data)
    let other = try SNParser.parse(data)
    if other.pages.count != file.pages.count {
        print("\(url.lastPathComponent): \(file.pages.count) pages, snnote-swift \(other.pages.count)  DIFF")
        differing += 1
    }
    for index in file.pages.indices {
        pages += 1
        var counts = PageCounts()
        do {
            let read = try file.readElements(page: index)
            counts.skipped = read.skipped.count
            for element in read.elements {
                switch element.kind {
                case .stroke: counts.strokes += 1
                case .picture: counts.pictures += 1
                case .textBox: counts.textBoxes += 1
                }
            }
        } catch {
            print("\(url.lastPathComponent) p\(index + 1): NoteFormat failed: \(error)  DIFF")
            differing += 1
            continue
        }
        if index < other.pages.count {
            for stroke in other.pages[index].strokes where stroke.isDrawn {
                counts.drawn[name(stroke.kind), default: 0] += 1
            }
        }
        let same = counts.strokes == counts.drawnStrokes && counts.pictures == counts.drawn["bitmap", default: 0]
        if !same { differing += 1 }
        let kinds = counts.drawn.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: " ")
        print(
            "\(url.lastPathComponent) p\(index + 1): strokes \(counts.strokes)/\(counts.drawnStrokes)"
                + " pictures \(counts.pictures)/\(counts.drawn["bitmap", default: 0])"
                + " textBoxes \(counts.textBoxes) skipped \(counts.skipped)  [\(kinds)]\(same ? "" : "  DIFF")")
    }
}
print("\(notes.count) notes, \(pages) pages, \(differing) differing")
exit(differing == 0 ? 0 : 1)
