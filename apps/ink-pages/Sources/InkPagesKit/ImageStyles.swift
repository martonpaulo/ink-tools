// Image Editing's styles and picture edits on the Mac (#356): the Swift twin of the tablet's
// `Retouch.style` and `Retouch.apply` (`plugins/lasso-actions/native/com/retouch/image/Retouch.java`)
// with the shared `Decolor`, `EinkPixels` and `Contour` of `packages/picture-search/native/`, so the
// Mac shows the pixels the tablet writes. The ids are the registry item `image-editing.styles`
// (`Registry.ImageEditingStyles` in NoteFormat), which `ImageStylesTests` holds this file to; the
// pixels are held equal to the Java by `plugins/lasso-actions/native-tests/fixtures/twin-styles.txt`,
// which both test suites read. Every step keeps the Java's integer and float arithmetic, its
// rounding (`Math.round` is half up) and its seeded random pairs, so a change here is a change there.
// The Java owns every value this file repeats, so the DRY checks leave it out (`dry-check.json` ›
// `magicValues.exclude`) and a twins row names the owner, with `twin-styles.txt` as its golden.
import PortableFoundation

/// A picture as unpremultiplied ARGB pixels, alpha in the top byte, row after row, as the Java's
/// `Retouch.Picture`.
public struct ImagePixels: Equatable, Sendable {
    public var argb: [UInt32]
    public let width: Int
    public let height: Int

    public init(argb: [UInt32], width: Int, height: Int) {
        precondition(width >= 1 && height >= 1 && argb.count == width * height, "bad size \(width) x \(height)")
        self.argb = argb
        self.width = width
        self.height = height
    }

    /// RGBA bytes (8 bits each, not premultiplied), as an image decoder gives them.
    public init(rgba: [UInt8], width: Int, height: Int) {
        let argb = stride(from: 0, to: width * height * 4, by: 4).map { index -> UInt32 in
            let (red, green, blue) = (UInt32(rgba[index]), UInt32(rgba[index + 1]), UInt32(rgba[index + 2]))
            return UInt32(rgba[index + 3]) << 24 | red << 16 | green << 8 | blue
        }
        self.init(argb: argb, width: width, height: height)
    }

    /// Each pixel's grey (its low byte; every style and grey edit leaves red, green and blue equal).
    public var greys: [UInt8] { argb.map { UInt8($0 & 0xFF) } }
}

public enum ImageStyleError: Error, Equatable {
    /// An id the registry lists that this port does not know: the port must follow the tablet.
    case unknownStyle(String)
    case unknownEdit(String)
}

public enum ImageStyles {
    /// The style ids this port converts, as `Retouch.Edit.of` names them.
    public static let knownStyles: Set<String> = ["photo", "line_art", "black_white", "dither", "atkinson", "poster"]
    /// The edits that change a picture's pixels in place and keep its size; Rotate, Trim and the
    /// cutouts stay with #326 and #355.
    public static let knownEdits: Set<String> = ["enhance", "lighter", "darker", "invert"]
    /// The style that takes the `thick` option; the others ignore it.
    public static let thickStyle = "line_art"

    /// Runs the style `id` in place (`Retouch.style`): each ends on the screen's greys; `thick`
    /// widens Line art's lines, `transparent` then clears near-white pixels.
    public static func style(_ id: String, _ picture: inout ImagePixels, transparent: Bool, thick: Bool) throws {
        let w = picture.width
        let h = picture.height
        switch id {
        case "photo":
            photo(&picture)
        case "line_art":
            Contour.apply(&picture.argb, w, h)
            if thick { Contour.thicken(&picture.argb, w, h) }
            toGreys(&picture.argb)
        case "black_white":
            Decolor.apply(&picture.argb, w, h)
            threshold(&picture.argb)
        case "dither", "atkinson":
            Decolor.apply(&picture.argb, w, h)
            diffuse(&picture.argb, w, h, atkinson: id == "atkinson")
        case "poster":
            Decolor.apply(&picture.argb, w, h)
            poster(&picture.argb)
        default:
            throw ImageStyleError.unknownStyle(id)
        }
        if transparent { whiteToClear(&picture.argb) }
    }

    /// The Photo style: grey that keeps colour contrast, the e-ink curve and the 16 greys.
    public static func photo(_ picture: inout ImagePixels) {
        Decolor.apply(&picture.argb, picture.width, picture.height)
        Eink.toEink(&picture.argb)
    }

    /// Runs the picture edit `id` in place (`Retouch.apply`).
    public static func edit(_ id: String, _ picture: inout ImagePixels) throws {
        switch id {
        case "enhance": enhance(&picture)
        case "lighter", "darker": step(&picture, lighter: id == "lighter")
        case "invert": picture.argb = picture.argb.map(invertShown)
        default: throw ImageStyleError.unknownEdit(id)
        }
    }

    // MARK: Retouch

    /// The negative of what the page shows, opaque (`Retouch.invert`, #735): the pixel over white
    /// paper, then inverted, so a clear pixel becomes black.
    static func invertShown(_ pixel: UInt32) -> UInt32 {
        let a = pixel >> 24
        let channel = { (shift: UInt32) in a - (pixel >> shift & 0xFF) * a / 0xFF }
        return 0xFF00_0000 | channel(16) << 16 | channel(8) << 8 | channel(0)
    }

    static let enhanceGamma = 1.2
    static let gammaStep = 1.25
    static let sharpenAmount = 0.6
    static let clearFrom = 240

    static func gammaTable(_ gamma: Double) -> [Int] {
        (0...maxGrey).map { g in Int(javaRound(Double(maxGrey) * pow(Double(g) / Double(maxGrey), 1 / gamma))) }
    }

    static func enhance(_ picture: inout ImagePixels) {
        Decolor.apply(&picture.argb, picture.width, picture.height)
        let gamma = gammaTable(enhanceGamma)
        picture.argb = picture.argb.map { greyPixel(gamma[Int($0 & 0xFF)]) }
        let eink = (0...maxGrey).map { Eink.quantize(Eink.contrast($0)) }
        sharpen(&picture.argb, picture.width, picture.height, sharpenAmount, out: eink)
    }

    static func step(_ picture: inout ImagePixels, lighter: Bool) {
        Decolor.apply(&picture.argb, picture.width, picture.height)
        let table = gammaTable(lighter ? gammaStep : 1 / gammaStep).map(Eink.quantize)
        picture.argb = picture.argb.map { greyPixel(table[Int($0 & 0xFF)]) }
    }

    /// `Retouch.sharpen` with its out table: each grey plus `amount` times its difference from its
    /// 3 x 3 mean, the edge repeating its nearest pixel.
    static func sharpen(_ grey: inout [UInt32], _ width: Int, _ height: Int, _ amount: Double, out: [Int]) {
        let source = grey.map { Int($0 & 0xFF) }
        var column = [Int](repeating: 0, count: width)
        for y in 0..<height {
            let above = max(0, y - 1) * width
            let row = y * width
            let below = min(height - 1, y + 1) * width
            for x in 0..<width { column[x] = source[above + x] + source[row + x] + source[below + x] }
            for x in 0..<width {
                let sum = column[x == 0 ? 0 : x - 1] + column[x] + column[x == width - 1 ? x : x + 1]
                let centre = source[row + x]
                let value = javaRound(Double(centre) + amount * (Double(centre) - Double(sum) / 9.0))
                let g = value < 0 ? 0 : value > Int64(maxGrey) ? maxGrey : Int(value)
                grey[row + x] = greyPixel(out[g])
            }
        }
    }

    static func toGreys(_ grey: inout [UInt32]) {
        grey = grey.map { greyPixel(Eink.quantize(Int($0 & 0xFF))) }
    }

    /// Otsu's split: the grey at or below which a pixel is black; one grey splits at the middle.
    static func otsu(_ grey: [UInt32]) -> Int {
        var count = [Int64](repeating: 0, count: maxGrey + 1)
        for pixel in grey { count[Int(pixel & 0xFF)] += 1 }
        let total = Int64(grey.count)
        var sumAll = 0.0
        for g in 0...maxGrey { sumAll += Double(g) * Double(count[g]) }
        var best = 0.0
        var split = Eink.midGrey - 1
        var below: Int64 = 0
        var sumBelow = 0.0
        for t in 0..<maxGrey {
            below += count[t]
            sumBelow += Double(t) * Double(count[t])
            let above = total - below
            if below == 0 || above == 0 { continue }
            let meanBelow = sumBelow / Double(below)
            let meanAbove = (sumAll - sumBelow) / Double(above)
            let between = Double(below) * Double(above) * (meanBelow - meanAbove) * (meanBelow - meanAbove)
            if between > best {
                best = between
                split = t
            }
        }
        return split
    }

    static func threshold(_ grey: inout [UInt32]) {
        let split = otsu(grey)
        grey = grey.map { greyPixel(Int($0 & 0xFF) > split ? maxGrey : 0) }
    }

    /// The flat greys of Poster (`Retouch.POSTER_LEVELS`, #672).
    static let posterLevels = 4

    /// Poster (`Retouch.poster`): the grey range in equal bands, each at 0, 85, 170 or 255, no dots.
    static func poster(_ grey: inout [UInt32]) {
        grey = grey.map { greyPixel(Int($0 & 0xFF) * posterLevels / (maxGrey + 1) * maxGrey / (posterLevels - 1)) }
    }

    /// Floyd-Steinberg to the 16 greys, or Atkinson to black and white (6/8 of the error).
    static func diffuse(_ grey: inout [UInt32], _ w: Int, _ h: Int, atkinson: Bool) {
        var value = grey.map { Int($0 & 0xFF) }
        func spread(_ x: Int, _ y: Int, _ error: Int) {
            if x >= 0 && x < w && y < h { value[y * w + x] += error }
        }
        for y in 0..<h {
            for x in 0..<w {
                let i = y * w + x
                let old = max(0, min(maxGrey, value[i]))
                let level = atkinson ? (old < Eink.midGrey ? 0 : maxGrey) : Eink.quantize(old)
                grey[i] = greyPixel(level)
                let error = old - level
                if atkinson {
                    let share = error / 8
                    spread(x + 1, y, share)
                    spread(x + 2, y, share)
                    spread(x - 1, y + 1, share)
                    spread(x, y + 1, share)
                    spread(x + 1, y + 1, share)
                    spread(x, y + 2, share)
                } else {
                    spread(x + 1, y, error * 7 / 16)
                    spread(x - 1, y + 1, error * 3 / 16)
                    spread(x, y + 1, error * 5 / 16)
                    spread(x + 1, y + 1, error / 16)
                }
            }
        }
    }

    static func whiteToClear(_ argb: inout [UInt32]) {
        argb = argb.map { Int($0 & 0xFF) >= clearFrom ? $0 & 0x00FF_FFFF : $0 }
    }
}

// MARK: Shared arithmetic

public let maxGrey = 255

/// An opaque grey pixel.
func greyPixel(_ grey: Int) -> UInt32 {
    let g = UInt32(grey)
    return 0xFF00_0000 | g << 16 | g << 8 | g
}

/// Java's `Math.round(double)`: the nearest integer, a half rounded up (so -2.5 gives -2).
func javaRound(_ value: Double) -> Int64 {
    let floor = value.rounded(.down)
    return Int64(value - floor >= 0.5 ? floor + 1 : floor)
}

func channel(_ pixel: UInt32, _ shift: UInt32) -> Int { Int((pixel >> shift) & 0xFF) }

/// `EinkPixels`: the grey of a pixel on white, the e-ink curve and the 16 greys.
enum Eink {
    static let midGrey = 128
    static let contrastSlope = 1.25
    static let levels = 16

    static func overWhite(_ value: Int, _ alpha: Int) -> Int {
        (value * alpha + maxGrey * (maxGrey - alpha) + maxGrey / 2) / maxGrey
    }

    /// Rec. 601 luma, in thousandths, of the pixel laid on white.
    static func luminance(_ pixel: UInt32) -> Int {
        let alpha = channel(pixel, 24)
        let red = overWhite(channel(pixel, 16), alpha)
        let green = overWhite(channel(pixel, 8), alpha)
        let blue = overWhite(channel(pixel, 0), alpha)
        return (red * 299 + green * 587 + blue * 114 + 500) / 1000
    }

    static func contrast(_ grey: Int) -> Int {
        let stretched = javaRound(Double(midGrey) + Double(grey - midGrey) * contrastSlope)
        return Int(max(0, min(Int64(maxGrey), stretched)))
    }

    /// The nearest of the 16 greys, by Java's `Math.round(float)`.
    static func quantize(_ grey: Int) -> Int {
        let step = maxGrey / (levels - 1)
        let ratio = Float(grey) / Float(step)
        let floor = ratio.rounded(.down)
        return Int(ratio - floor >= 0.5 ? floor + 1 : floor) * step
    }

    static func toEink(_ argb: inout [UInt32]) {
        argb = argb.map { greyPixel(quantize(contrast(luminance($0)))) }
    }
}

/// `java.util.Random`'s generator, for Decolor's seeded pairs.
struct JavaRandom {
    private static let multiplier: UInt64 = 0x5_DEEC_E66D
    private static let mask: UInt64 = (1 << 48) - 1
    private var seed: UInt64

    init(seed: Int64) { self.seed = (UInt64(bitPattern: seed) ^ Self.multiplier) & Self.mask }

    mutating func next(_ bits: Int) -> Int32 {
        seed = (seed &* Self.multiplier &+ 0xB) & Self.mask
        return Int32(truncatingIfNeeded: Int64(seed >> UInt64(48 - bits)))
    }

    mutating func nextInt(_ bound: Int32) -> Int32 {
        var r = next(31)
        let m = bound - 1
        if bound & m == 0 { return Int32(truncatingIfNeeded: (Int64(bound) * Int64(r)) >> 31) }
        var u = r
        r = u % bound
        while u &- r &+ m < 0 {
            u = next(31)
            r = u % bound
        }
        return r
    }
}

/// `Decolor`: colour to grey that keeps the contrast between colours (Lu, Xu and Jia 2012).
enum Decolor {
    static let sampleEdge = 64
    static let sigma = 0.05
    static let steps = 10
    static let seed: Int64 = 89
    static let labScale = 100 * 2.0.squareRoot()
    static let luma = [3, 6, 1]

    static func weights(_ argb: [UInt32], _ width: Int, _ height: Int) -> [Int] {
        let step = max(1, (max(width, height) + sampleEdge - 1) / sampleEdge)
        let w = (width + step - 1) / step
        let h = (height + step - 1) / step
        let n = w * h
        var rgb = [Double](repeating: 0, count: 3 * n)
        var lab = [Double](repeating: 0, count: 3 * n)
        for y in 0..<h {
            for x in 0..<w {
                let pixel = argb[min(height - 1, y * step) * width + min(width - 1, x * step)]
                let i = 3 * (y * w + x)
                let alpha = channel(pixel, 24)
                rgb[i] = Double(Eink.overWhite(channel(pixel, 16), alpha)) / Double(maxGrey)
                rgb[i + 1] = Double(Eink.overWhite(channel(pixel, 8), alpha)) / Double(maxGrey)
                rgb[i + 2] = Double(Eink.overWhite(channel(pixel, 0), alpha)) / Double(maxGrey)
                toLab(rgb, i, &lab)
            }
        }
        let pairs = Self.pairs(w, h)
        let pairCount = pairs.count / 2
        var delta = [Double](repeating: 0, count: pairCount)
        var channels = [[Double]](repeating: [Double](repeating: 0, count: pairCount), count: 3)
        for p in 0..<pairCount {
            let a = 3 * pairs[2 * p]
            let b = 3 * pairs[2 * p + 1]
            let dl = lab[a] - lab[b]
            let da = lab[a + 1] - lab[b + 1]
            let db = lab[a + 2] - lab[b + 2]
            delta[p] = (dl * dl + da * da + db * db).squareRoot() / labScale
            for c in 0..<3 { channels[c][p] = rgb[a + c] - rgb[b + c] }
        }
        var best = luma
        var bestEnergy = energy(luma, delta, channels)
        for r in 0...steps {
            for g in 0...(steps - r) {
                let candidate = [r, g, steps - r - g]
                let e = energy(candidate, delta, channels)
                if e < bestEnergy {
                    bestEnergy = e
                    best = candidate
                }
            }
        }
        return best
    }

    static func apply(_ argb: inout [UInt32], _ width: Int, _ height: Int) {
        let weight = weights(argb, width, height)
        argb = argb.map { pixel in
            let alpha = channel(pixel, 24)
            let red = Eink.overWhite(channel(pixel, 16), alpha)
            let green = Eink.overWhite(channel(pixel, 8), alpha)
            let blue = Eink.overWhite(channel(pixel, 0), alpha)
            let grey = (red * weight[0] + green * weight[1] + blue * weight[2] + steps / 2) / steps
            return greyPixel(max(0, min(maxGrey, grey)))
        }
    }

    static func energy(_ weight: [Int], _ delta: [Double], _ channels: [[Double]]) -> Double {
        let twoSigmaSquared = 2 * sigma * sigma
        var sum = 0.0
        for p in 0..<delta.count {
            let g =
                (Double(weight[0]) * channels[0][p] + Double(weight[1]) * channels[1][p]
                    + Double(weight[2]) * channels[2][p]) / Double(steps)
            let minus = g - delta[p]
            let plus = g + delta[p]
            let likely = exp(-minus * minus / twoSigmaSquared) + exp(-plus * plus / twoSigmaSquared)
            sum -= log(likely + Double.leastNormalMagnitude)
        }
        return sum
    }

    static func pairs(_ w: Int, _ h: Int) -> [Int] {
        let n = w * h
        var pairs: [Int] = []
        pairs.reserveCapacity(2 * ((w - 1) * h + w * (h - 1) + n))
        for y in 0..<h {
            for x in 0..<w {
                let i = y * w + x
                if x + 1 < w { pairs += [i, i + 1] }
                if y + 1 < h { pairs += [i, i + w] }
            }
        }
        var random = JavaRandom(seed: seed)
        for i in 0..<n { pairs += [i, Int(random.nextInt(Int32(n)))] }
        return pairs
    }

    static func toLab(_ rgb: [Double], _ at: Int, _ lab: inout [Double]) {
        let r = linear(rgb[at])
        let g = linear(rgb[at + 1])
        let b = linear(rgb[at + 2])
        let x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047
        let y = 0.2126 * r + 0.7152 * g + 0.0722 * b
        let z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883
        let fx = labF(x)
        let fy = labF(y)
        let fz = labF(z)
        lab[at] = 116 * fy - 16
        lab[at + 1] = 500 * (fx - fy)
        lab[at + 2] = 200 * (fy - fz)
    }

    static func linear(_ c: Double) -> Double { c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }

    static func labF(_ t: Double) -> Double {
        let edge = 216.0 / 24389
        return t > edge ? cbrt(t) : (24389.0 / 27 * t + 16) / 116
    }
}

/// `Contour`: a contour drawing (stretch, two medians, XDoG, specks removed, thickened, softened).
enum Contour {
    static let sigma = 1.0
    static let k = 1.6
    static let tau = 0.98
    static let epsilon = 0.0
    static let phi = 200.0
    static let stretchLow = 0.01
    static let stretchHigh = 0.99
    static let speckPixels = 8
    static let speckWidth = 640
    static let fragmentShare = 0.04
    static let medianPasses = 2
    static let kernelSigmas = 3.0
    static let white = greyPixel(maxGrey)

    static func apply(_ argb: inout [UInt32], _ width: Int, _ height: Int) {
        let n = width * height
        var grey = stretched(argb, n)
        var tmp = [Float](repeating: 0, count: n)
        var fine = [Float](repeating: 0, count: n)
        var coarse = [Float](repeating: 0, count: n)
        for _ in 0..<medianPasses {
            median(grey, &tmp, width, height)
            grey = tmp
        }
        blur(grey, &fine, &tmp, width, height, sigma)
        blur(grey, &coarse, &tmp, width, height, sigma * k)
        for i in 0..<n {
            let d = Double(fine[i]) - tau * Double(coarse[i])
            let t = d >= epsilon ? 1 : 1 + tanh(phi * (d - epsilon))
            let level = Int(max(0, min(Int64(maxGrey), javaRound(t * Double(maxGrey)))))
            argb[i] = greyPixel(level)
        }
        removeSpecks(&argb, width, height, speckSize(width), fragmentSize(width, height))
        thicken(&argb, width, height)
        soften(&argb, width, height)
    }

    static func soften(_ argb: inout [UInt32], _ w: Int, _ h: Int) {
        let copy = argb
        for y in 0..<h {
            for x in 0..<w {
                var sum = 0
                var weight = 0
                for dy in -1...1 {
                    let yy = max(0, min(h - 1, y + dy))
                    for dx in -1...1 {
                        let xx = max(0, min(w - 1, x + dx))
                        let k = (2 - abs(dx)) * (2 - abs(dy))
                        sum += k * Int(copy[yy * w + xx] & 0xFF)
                        weight += k
                    }
                }
                argb[y * w + x] = greyPixel((sum + weight / 2) / weight)
            }
        }
    }

    static func fragmentSize(_ width: Int, _ height: Int) -> Int {
        Int(max(1, javaRound(Double(max(width, height)) * fragmentShare)))
    }

    static func median(_ src: [Float], _ dst: inout [Float], _ w: Int, _ h: Int) {
        var window = [Float](repeating: 0, count: 9)
        for y in 0..<h {
            for x in 0..<w {
                var k = 0
                for dy in -1...1 {
                    let yy = max(0, min(h - 1, y + dy))
                    for dx in -1...1 {
                        let xx = max(0, min(w - 1, x + dx))
                        let v = src[yy * w + xx]
                        var j = k
                        k += 1
                        while j > 0 && window[j - 1] > v {
                            window[j] = window[j - 1]
                            j -= 1
                        }
                        window[j] = v
                    }
                }
                dst[y * w + x] = window[4]
            }
        }
    }

    /// Each ink pixel inks its 8 neighbours too: lines two pixels wider.
    static func thicken(_ argb: inout [UInt32], _ w: Int, _ h: Int) {
        let copy = argb
        for y in 0..<h {
            for x in 0..<w {
                var darkest = maxGrey
                for yy in (y - 1)...(y + 1) where yy >= 0 && yy < h {
                    for xx in (x - 1)...(x + 1) where xx >= 0 && xx < w {
                        darkest = min(darkest, Int(copy[yy * w + xx] & 0xFF))
                    }
                }
                argb[y * w + x] = greyPixel(darkest)
            }
        }
    }

    static func speckSize(_ width: Int) -> Int {
        let scale = Double(width) / Double(speckWidth)
        return Int(max(1, javaRound(Double(speckPixels) * scale * scale)))
    }

    static func stretched(_ argb: [UInt32], _ n: Int) -> [Float] {
        var histogram = [Int](repeating: 0, count: maxGrey + 1)
        let luma = argb.prefix(n).map(Eink.luminance)
        for value in luma { histogram[value] += 1 }
        let low = level(histogram, Double(n) * stretchLow)
        let high = level(histogram, Double(n) * stretchHigh)
        let range = Float(high > low ? high - low : maxGrey)
        let base = high > low ? low : 0
        return luma.map { max(Float(0), min(Float(1), Float($0 - base) / range)) }
    }

    static func level(_ histogram: [Int], _ count: Double) -> Int {
        var seen = 0
        for g in 0...maxGrey {
            seen += histogram[g]
            if Double(seen) > count { return g }
        }
        return maxGrey
    }

    static func kernel(_ sigma: Double) -> [Float] {
        let radius = Int((kernelSigmas * sigma).rounded(.up))
        var weights = [Float](repeating: 0, count: 2 * radius + 1)
        var sum = 0.0
        for x in -radius...radius {
            let w = exp(Double(-(x * x)) / (2 * sigma * sigma))
            weights[x + radius] = Float(w)
            sum += w
        }
        let total = Float(sum)
        return weights.map { $0 / total }
    }

    static func blur(_ src: [Float], _ dst: inout [Float], _ tmp: inout [Float], _ w: Int, _ h: Int, _ sigma: Double) {
        let k = kernel(sigma)
        let r = k.count / 2
        for y in 0..<h {
            let row = y * w
            for x in 0..<w {
                var sum: Float = 0
                for j in -r...r {
                    let product = k[j + r] * src[row + max(0, min(w - 1, x + j))]
                    sum += product
                }
                tmp[row + x] = sum
            }
        }
        for y in 0..<h {
            for x in 0..<w {
                var sum: Float = 0
                for j in -r...r {
                    let product = k[j + r] * tmp[max(0, min(h - 1, y + j)) * w + x]
                    sum += product
                }
                dst[y * w + x] = sum
            }
        }
    }

    static func isInk(_ pixel: UInt32) -> Bool { Int(pixel & 0xFF) < Eink.midGrey }

    /// Whitens every 8-connected ink part under `minPixels` pixels or under `minSide` on its longer side.
    static func removeSpecks(_ argb: inout [UInt32], _ w: Int, _ h: Int, _ minPixels: Int, _ minSide: Int) {
        var seen = [Bool](repeating: false, count: w * h)
        var stack: [Int] = []
        var part: [Int] = []
        for start in 0..<(w * h) where !seen[start] && isInk(argb[start]) {
            seen[start] = true
            stack = [start]
            part.removeAll(keepingCapacity: true)
            var left = w
            var right = -1
            var upper = h
            var lower = -1
            while let i = stack.popLast() {
                part.append(i)
                let x = i % w
                let y = i / w
                left = min(left, x)
                right = max(right, x)
                upper = min(upper, y)
                lower = max(lower, y)
                for dy in -1...1 {
                    for dx in -1...1 {
                        let nx = x + dx
                        let ny = y + dy
                        if nx < 0 || ny < 0 || nx >= w || ny >= h { continue }
                        let j = ny * w + nx
                        if !seen[j] && isInk(argb[j]) {
                            seen[j] = true
                            stack.append(j)
                        }
                    }
                }
            }
            let side = max(right - left, lower - upper) + 1
            if part.count < minPixels || side < minSide {
                for p in part { argb[p] = white }
            }
        }
    }
}
