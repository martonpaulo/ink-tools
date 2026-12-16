// A page matrix to and from the one CoreGraphics draws with, which only Apple's systems have (#905).
#if canImport(CoreGraphics)
    import CoreGraphics

    extension PageMatrix {
        public init(_ affine: CGAffineTransform) {
            self.init(
                a: Double(affine.a), b: Double(affine.b), c: Double(affine.c), d: Double(affine.d),
                tx: Double(affine.tx), ty: Double(affine.ty))
        }

        public var affine: CGAffineTransform {
            CGAffineTransform(
                a: CGFloat(a), b: CGFloat(b), c: CGFloat(c), d: CGFloat(d), tx: CGFloat(tx), ty: CGFloat(ty))
        }
    }
#endif
