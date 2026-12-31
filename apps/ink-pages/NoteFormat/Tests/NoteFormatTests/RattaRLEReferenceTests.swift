import Foundation
import Testing

@testable import NoteFormat

/// `RattaRLE.decode` writes into raw memory for speed (#917). The plain decoder it replaced stays here as the
/// reference: both give the same bytes, or refuse with the same error.
@Suite struct RattaRLEReferenceTests {
    @Test func everySampleNoteDecodesAsTheReference() throws {
        let folder = try #require(Bundle.module.url(forResource: "Fixtures", withExtension: nil))
        let samples = try FileManager.default.subpathsOfDirectory(atPath: folder.path).filter { $0.hasSuffix(".note") }
        var seen: Set<[UInt8]> = []
        for sample in samples.sorted() {
            let file = try NoteFile(data: try Data(contentsOf: folder.appending(path: sample)))
            // A picture's pixels take a second table one by one, slow without the optimizer: one page a note.
            var pictureRead = false
            for (index, page) in file.pages.enumerated() {
                let (short, long) = file.pageSize
                for layer in page.layers where layer.encoding == NoteFile.rleEncoding && layer.bitmapAddress != 0 {
                    let isBackground = layer.name == NoteFile.backgroundLayer
                    if isBackground, page.style?.hasPrefix(NoteFile.customStylePrefix) == true { continue }
                    let data = Array(try file.block(at: layer.bitmapAddress))
                    let run = Run(
                        data: data, width: page.isHorizontal ? long : short, height: page.isHorizontal ? short : long,
                        blankPage: isBackground && page.style == NoteFile.whiteStyle
                            && data.count == NoteFile.blankWhiteBlockSize,
                        greyscale: file.storesGreyscale, pictures: isBackground ? [] : file.pictureBoxes(page: index))
                    guard run.pictures.isEmpty || !pictureRead else { continue }
                    pictureRead = pictureRead || !run.pictures.isEmpty
                    // The same background on each page of a note is read once.
                    let kind: [UInt8] = [run.greyscale ? 1 : 0, run.pictures.isEmpty ? 0 : 1]
                    guard seen.insert(data + kind).inserted else { continue }
                    #expect(run.decoded() == run.reference(), "\(sample) page \(index + 1) \(layer.name)")
                }
            }
        }
        #expect(seen.count > samples.count)
    }

    @Test func randomRunsDecodeOrFailAsTheReference() {
        var random = NoteWriterPagesTests.Seeded(state: 917)
        // The codes with a meaning of their own, and four plain greys.
        let codes: [UInt8] = [0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x9d, 0xc9, 0x00, 0x42, 0xfe, 0xff]
        var whole = 0
        for _ in 0..<4_000 {
            var data: [UInt8] = []
            for _ in 0..<Int.random(in: 0...12, using: &random) {
                let length = UInt8.random(in: 0...(Bool.random(using: &random) ? 0xff : 0x0f), using: &random)
                data += [codes[Int.random(in: codes.indices, using: &random)], length]
            }
            if Int.random(in: 0..<8, using: &random) == 0 { data.append(0x61) }
            let blankPage = Bool.random(using: &random)
            // Half of the pages have the size that the runs give, so both the result and the refusal are read.
            let exact = Run.length(data, blankPage: blankPage)
            let run = Run(
                data: data, width: Bool.random(using: &random) ? exact : Int.random(in: 0...600, using: &random),
                height: 1, blankPage: blankPage, greyscale: Bool.random(using: &random),
                pictures: Bool.random(using: &random) ? [CGRect(x: 3, y: 0, width: 90, height: 1)] : [])
            let decoded = run.decoded()
            #expect(decoded == run.reference(), "\(run)")
            if case .success = decoded { whole += 1 }
        }
        #expect(whole > 1_000)
    }
}

/// One bitmap and the ways to decode it.
private struct Run {
    var data: [UInt8]
    var width: Int
    var height: Int
    var blankPage = false
    var greyscale: Bool
    var pictures: [CGRect]

    func decoded() -> Result<[UInt8], NoteFormatError> {
        Self.result {
            // A slice that does not start at 0, as a block of a file is.
            try RattaRLE.decode(
                ([0xff] + data).dropFirst(), width: width, height: height, blankPage: blankPage, greyscale: greyscale,
                pictures: pictures)
        }
    }

    /// The decoder before #917: a growing array, and a dictionary read for each run and each pixel.
    func reference() -> Result<[UInt8], NoteFormatError> {
        Self.result {
            let expected = width * height
            let ink = greyscale ? RattaRLE.greyscaleCodes : RattaRLE.codes
            let table = pictures.isEmpty ? ink : [:]
            var pixels: [UInt8] = []
            for (code, length) in Self.runs(data, blankPage: blankPage, expected: expected) {
                guard pixels.count + length <= expected else {
                    throw NoteFormatError.badBitmapLength(expected: expected, got: pixels.count + length)
                }
                pixels.append(contentsOf: repeatElement(table[code] ?? code, count: length))
            }
            guard pixels.count == expected else {
                throw NoteFormatError.badBitmapLength(expected: expected, got: pixels.count)
            }
            guard !pictures.isEmpty else { return pixels }
            let inPicture = RattaRLE.mask(pictures, width: width, height: height)
            return pixels.indices.map { offset in
                let code = pixels[offset]
                return (inPicture[offset] && greyscale ? RattaRLE.pictureCodes[code] : ink[code]) ?? code
            }
        }
    }

    /// The pixels that `data` gives on a page large enough for its last run whole.
    static func length(_ data: [UInt8], blankPage: Bool) -> Int {
        runs(data, blankPage: blankPage, expected: 1 << 20).reduce(0) { $0 + $1.1 }
    }

    private static func runs(_ data: [UInt8], blankPage: Bool, expected: Int) -> [(UInt8, Int)] {
        var runs: [(UInt8, Int)] = []
        var held: (UInt8, Int)?
        for index in stride(from: 0, to: data.count - 1, by: 2) {
            let (code, length) = (data[index], Int(data[index + 1]))
            if let (before, high) = held {
                held = nil
                if before == code {
                    runs.append((code, 1 + length + (high << 7)))
                    continue
                }
                runs.append((before, high << 7))
            }
            if length == 0xff {
                runs.append((code, blankPage ? 0x400 : 0x4000))
            } else if length > 0x7f {
                held = (code, length - 0x7f)
            } else {
                runs.append((code, length + 1))
            }
        }
        if let (code, high) = held {
            let gap = expected - runs.reduce(0) { $0 + $1.1 }
            if let shift = (0...7).reversed().first(where: { high << $0 <= gap }) { runs.append((code, high << shift)) }
        }
        return runs
    }

    private static func result(_ body: () throws -> [UInt8]) -> Result<[UInt8], NoteFormatError> {
        do {
            return .success(try body())
        } catch let error as NoteFormatError {
            return .failure(error)
        } catch {
            Issue.record(error)
            return .success([])
        }
    }
}
