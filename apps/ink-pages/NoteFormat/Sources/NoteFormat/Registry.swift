// swift-format-ignore-file
// The registry of Supernote internals this app reads. Written by scripts/registry.py from registry/ (#294); never edit it by hand.

/// The registry's version, items and values.
public enum Registry {
    public static let version = "2026.11.25"

    /// One registry item: docs/architecture.md › Layer rules gives the levels.
    public struct Item: Sendable, Equatable {
        public let id: String
        public let level: Int
        public let impact: String
        public let owner: String
        /// The probe's name; nil when the item is unprobed.
        public let probe: String?
        /// Why no safe probe exists yet; nil when the item has a probe.
        public let unprobed: String?
        public let active: String
        /// The kill switch: why the module is off and until when it is reviewed; nil when it is on (#293).
        public let off: String?
    }

    public static let items: [Item] = [
        Item(id: "image-editing.styles", level: 1, impact: "user", owner: "lasso-actions", probe: nil, unprobed: "our own names, no device fact; Image Editing's tests and Ink Pages' ImageStylesTests read them", active: "lasso-actions src/image-editing/edits.ts and src/image-editing/native.ts; ink-pages InkPagesKit ImageStyles.swift", off: nil),
        Item(id: "notefile.format-versions", level: 2, impact: "user", owner: "ink-pages", probe: "ink-pages FirmwareFixtureTests", unprobed: nil, active: "ink-pages NoteFile.swift", off: nil),
        Item(id: "notefile.writer-byte-edit", level: 5, impact: "user", owner: "ink-pages", probe: nil, unprobed: "a written note is checked by opening it on the tablet", active: "ink-pages NoteWriter.swift", off: nil),
        Item(id: "notefile.greyscale-codes", level: 2, impact: "user", owner: "ink-pages", probe: nil, unprobed: "the fixture pages are compared with the tablet's PNG in NoteFormat's tests; a new firmware's capture checks them again", active: "ink-pages RattaRLE.swift", off: nil),
        Item(id: "notefile.text-box-font-sizes", level: 5, impact: "user", owner: "ink-pages", probe: nil, unprobed: "the list is only on the Note app's screen; a firmware that changes it leaves the Mac offering the old sizes, which Device Link still accepts", active: "ink-pages InkPagesKit TextDraft.swift", off: nil),
        Item(id: "notefile.stroke-styles", level: 1, impact: "user", owner: "ink-pages", probe: nil, unprobed: "the strokes are checked on the tablet in #510's device round", active: "ink-pages InkPagesKit StrokeStyle.swift", off: nil),
        Item(id: "notefile.page-grid", level: 1, impact: "user", owner: "ink-pages", probe: nil, unprobed: "our own default, no device fact; PageGridTests read it", active: "ink-pages InkPagesKit PageGrid.swift", off: nil),
        Item(id: "pen.pen-tones-and-sizes", level: 1, impact: "user", owner: "ink-pages", probe: nil, unprobed: "the tablet's own pen widths are read in #514's device round", active: "ink-pages InkPagesKit StyleSummary.swift", off: nil),
    ]

    /// Image Editing's styles, style options and edits, in their order, which Ink Pages reads too (image-editing.styles).
    public enum ImageEditingStyles {
        public static let styles: [String] = ["photo", "line_art", "black_white", "dither", "atkinson", "poster"]
        public static let options: [String] = ["transparent", "thick"]
        public static let edits: [String] = ["enhance", "lighter", "darker", "undo", "restore", "rotate", "mirror", "flip", "invert", "trim", "background", "sticker", "document", "styles", "crop", "erase", "redo"]
    }

    /// The .note format and the versions the reader accepts (notefile.format-versions).
    public enum NotefileFormatVersions {
        public static let signaturePrefix: String = "SN_FILE_VER_"
        public static let knownVersions: [Int] = [20200001, 20200005, 20200006, 20200007, 20200008, 20210009, 20210010, 20220011, 20220013, 20230014, 20230015, 20260016]
        public static let firstGreyscaleVersion: Int = 20230015
        public static let recognitionBoxDotsPerInch: Int = 300
        public static let pictureKind: String = "bitmap"
        public static let strokeDocument: String = "superNoteNote"
        public static let eraserColour: Int = 255
        public static let lassoRole: Int = -5
        public static let lassoPen: Int = 4
        public static let textBoxKind: String = "0000"
        public static let headingKind: String = "0001"
        public static let shapeKinds: [String] = ["straightLine", "GEO_circle", "GEO_ellipse", "GEO_polygon", "fiveStarsSignal"]
        public static let starKind: String = "fiveStarsSignal"
        public static let headingStyles: [String] = ["1000254", "1157254", "1201000", "1000000"]
        public static let models: [String] = ["N5", "N6", "A5X", "A6X"]
        public static let largePageModels: [String] = ["N5"]
    }

    /// NoteWriter edits a .note file's bytes in place (notefile.writer-byte-edit).
    public enum NotefileWriterByteEdit {
        public static let tailMarker: String = "tail"
        public static let blankPageLayerSequence: String = "MAINLAYER,BGLAYER"
        public static let blankPageLayerInfo: String = "[{\"layerId\"#3,\"name\"#\"Layer 3\",\"isBackgroundLayer\"#false,\"isAllowAdd\"#false,\"isCurrentLayer\"#false,\"isVisible\"#true,\"isDeleted\"#true,\"isAllowUp\"#false,\"isAllowDown\"#false},{\"layerId\"#2,\"name\"#\"Layer 2\",\"isBackgroundLayer\"#false,\"isAllowAdd\"#false,\"isCurrentLayer\"#false,\"isVisible\"#true,\"isDeleted\"#true,\"isAllowUp\"#false,\"isAllowDown\"#false},{\"layerId\"#1,\"name\"#\"Layer 1\",\"isBackgroundLayer\"#false,\"isAllowAdd\"#false,\"isCurrentLayer\"#false,\"isVisible\"#true,\"isDeleted\"#true,\"isAllowUp\"#false,\"isAllowDown\"#false},{\"layerId\"#0,\"name\"#\"Main Layer\",\"isBackgroundLayer\"#false,\"isAllowAdd\"#false,\"isCurrentLayer\"#true,\"isVisible\"#true,\"isDeleted\"#false,\"isAllowUp\"#false,\"isAllowDown\"#false},{\"layerId\"#-1,\"name\"#\"Background Layer\",\"isBackgroundLayer\"#true,\"isAllowAdd\"#true,\"isCurrentLayer\"#false,\"isVisible\"#true,\"isDeleted\"#false,\"isAllowUp\"#false,\"isAllowDown\"#false}]"
        public static let pageKeyPrefixes: [String] = ["TITLE_", "KEYWORD_", "LINKO_", "LINKI_"]
        public static let penTones: [Int] = [0, 157, 201, 254]
        public static let strokeHead: [Int] = [0, 32, 32, 0]
        public static let strokeRecordClass: Int = 5000
        public static let strokeBoxWord: Int = 26
        public static let storedPressure: Int = 2000
        public static let screenUnits: [Int] = [16224, 21632]
        public static let widthUnitsPerPixel: Int = 100
        public static let needlePenThickness: Int = 400
        public static let areaRecordClass: Int = 0
        public static let areaOperations: [Int] = [30, 20, 400]
        public static let areaThickness: [Int] = [100, 0, 1500]
        public static let areaElementTypes: [Int] = [5000000, 2000000]
        public static let areaBoxGrowth: Int = 228
        public static let areaPageSize: [Int] = [1404, 1872]
        public static let areaDocument: String = "name is not set"
        public static let textBoxStyle: String = "0,0,0,0.000000,0.000000,1.000000,0,1,0,0,0,0,0,3,0,0,255,0,"
        public static let textBoxEndField: Int = 47
        public static let footerKeys: [String] = ["FILE_FEATURE", "DIRTY", "PDFSTYLELIST"]
        public static let footerKeyPrefixes: [String] = ["STYLE_", "COVER_"]
        public static let pageKeys: [String] = ["PAGEID", "PAGESTYLE", "PAGESTYLEMD5", "ORIENTATION", "LAYERSEQ", "LAYERINFO", "LAYERSWITCH", "MAINLAYER", "LAYER1", "LAYER2", "LAYER3", "BGLAYER", "TOTALPATH", "THUMBNAILTYPE", "RECOGNSTATUS", "RECOGNTEXT", "RECOGNFILE", "RECOGNTYPE", "RECOGNFILESTATUS", "RECOGNLANGUAGE", "PAGETEXTBOX", "DISABLE", "EXTERNALLINKINFO", "IDTABLE", "FIVESTAR"]
        public static let layerKeys: [String] = ["LAYERTYPE", "LAYERPROTOCOL", "LAYERNAME", "LAYERBITMAP", "LAYERPATH", "LAYERVECTORGRAPH", "LAYERRECOGN"]
        public static let toolHead: [Int] = [10, 0, 32, -1]
        public static let eraserMark: [Int] = [16, 255, 2500, -1, 602]
        public static let partlyErasedStatus: Int = -4
        public static let eraserWidth: Int = 1200
        public static let lassoMoveOperation: Int = 97
        public static let toolRecordEnd: [Int] = [0, 3, 2, 0, 0, 0, 0, 0]
        public static let eraserEndPadding: Int = 1
    }

    /// The colour codes of a layer bitmap: ink, greyscale ink and the greys inside a picture or a text box (notefile.greyscale-codes).
    public enum NotefileGreyscaleCodes {
        public static let inkCodes: [Int] = [97, 0, 98, 255, 99, 157, 100, 201, 101, 254, 102, 0, 103, 157, 104, 201]
        public static let greyscaleInkCodes: [Int] = [97, 0, 98, 255, 157, 157, 201, 201, 101, 254, 102, 0, 158, 157, 202, 201, 99, 48, 100, 80]
        public static let pictureCodeSwaps: [Int] = [97, 0, 102, 1, 99, 48, 100, 80, 101, 254, 98, 255, 103, 49, 104, 81]
    }

    /// The font sizes a typed text box offers in Ink Pages, and the one a new box starts at (notefile.text-box-font-sizes).
    public enum NotefileTextBoxFontSizes {
        public static let sizes: [Int] = [36, 40, 44, 48, 52, 68, 72, 86]
        public static let defaultSize: Int = 72
    }

    /// The line patterns and hatch densities Ink Pages' Style panel draws as plain strokes (notefile.stroke-styles).
    public enum NotefileStrokeStyles {
        public static let patterns: [String] = ["solid", "dashed", "longDashes", "dotted", "dashDot"]
        public static let dashed: [Int] = [3, 2]
        public static let longDashes: [Int] = [8, 3]
        public static let dotted: [Int] = [1, 2]
        public static let dashDot: [Int] = [8, 3, 1, 3]
        public static let hatchDensities: [Int] = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
        public static let defaultHatchDensity: Int = 30
    }

    /// The grid step Ink Pages shows on a page whose template names none (notefile.page-grid).
    public enum NotefilePageGrid {
        public static let defaultStepMillimeters: Int = 5
    }

    /// The pen tones and pen widths a stroke or shape takes in Ink Pages, and the width a new stroke starts at (pen.pen-tones-and-sizes).
    public enum PenPenTonesAndSizes {
        public static let tones: [Int] = [0, 157, 201, 254]
        public static let widths: [Int] = [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000]
        public static let defaultWidth: Int = 400
    }
}
