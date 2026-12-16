// The path and the picture of a shape (#350): the part of `ShapeDrawing` that needs CoreGraphics,
// which only Apple's systems have (#905).
#if canImport(CoreGraphics)
    import CoreGraphics

    extension ShapeDrawing {
        /// The shape's outline as a path in page pixels: a line, a closed polygon or an ellipse.
        public static func path(_ shape: GeometryShape) -> CGPath {
            let path = CGMutablePath()
            switch shape {
            case .line(let from, let to):
                path.addLines(between: [from, to])
            case .polygon(let corners):
                path.addLines(between: corners)
                path.closeSubpath()
            case .ellipse(let center, let horizontal, let vertical):
                path.addEllipse(
                    in: CGRect(
                        x: center.x - CGFloat(horizontal), y: center.y - CGFloat(vertical),
                        width: CGFloat(2 * horizontal),
                        height: CGFloat(2 * vertical)))
            }
            return path
        }

        /// The shape drawn in black on a clear ground, as the Mac shows it until the tablet's copy
        /// returns, and the page box it covers: the shape's box grown by its line. Nil when no bitmap
        /// can be made.
        public static func preview(_ shape: GeometryShape) -> (rect: EditRect, image: CGImage)? {
            let grow = Int(lineWidth.rounded(.up))
            let box = shape.box
            let rect = EditRect(
                left: box.left - grow, top: box.top - grow, right: box.right + grow, bottom: box.bottom + grow)
            guard
                let context = CGContext(
                    data: nil, width: rect.right - rect.left, height: rect.bottom - rect.top, bitsPerComponent: 8,
                    bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return nil }
            // Page pixels run down; the bitmap's rows run up.
            context.translateBy(x: 0, y: CGFloat(rect.bottom - rect.top))
            context.scaleBy(x: 1, y: -1)
            context.translateBy(x: CGFloat(-rect.left), y: CGFloat(-rect.top))
            context.addPath(path(shape))
            context.setStrokeColor(CGColor(gray: 0, alpha: 1))
            context.setLineWidth(lineWidth)
            context.setLineJoin(.round)
            context.setLineCap(.round)
            context.strokePath()
            return context.makeImage().map { (rect, $0) }
        }
    }
#endif
