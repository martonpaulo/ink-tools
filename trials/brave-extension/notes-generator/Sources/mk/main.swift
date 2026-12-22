// Writes the trial's three synthetic notes: 1, then 1 2, then 1 2 3.
//   swift run mk ../../../apps/ink-pages/NoteFormat/Tests/NoteFormatTests/Fixtures/blank.note ../extension/synthetic
import Foundation
import CoreGraphics
import NoteFormat
// Polyline between corners, a point every 12 px.
func line(_ c: [(Double, Double)]) -> PenStroke {
  var p: [CGPoint] = []
  for (a, b) in zip(c, c.dropFirst()) {
    let n = max(1, Int(hypot(b.0 - a.0, b.1 - a.1) / 12))
    for i in 0..<n { let t = Double(i) / Double(n); p.append(CGPoint(x: (a.0 + (b.0 - a.0) * t).rounded(), y: (a.1 + (b.1 - a.1) * t).rounded())) }
  }
  p.append(CGPoint(x: c.last!.0, y: c.last!.1))
  return PenStroke(points: p, thickness: 1400)
}
let digits: [[(Double, Double)]] = [
  [(300, 800), (450, 650), (450, 1450)],
  [(750, 800), (850, 650), (1050, 650), (1130, 800), (1130, 900), (750, 1450), (1150, 1450)],
  [(1350, 700), (1450, 650), (1650, 650), (1730, 800), (1500, 1020), (1730, 1240), (1650, 1450), (1450, 1450), (1350, 1380)],
]
let out = URL(fileURLWithPath: CommandLine.arguments[2])
var data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
for (i, d) in digits.enumerated() {
  data = Data(try NoteWriter.addStrokes(try NoteFile(data: data), page: 0, strokes: [line(d)]))
  let f = try NoteFile(data: data)
  try data.write(to: out.appending(path: "v\(i + 1).note"))
  print("v\(i + 1)", data.count, f.pages.count)
}
