// The Finder's Trash, which only a Mac has (#905): elsewhere the caller says where a discarded
// folder goes, so nothing is ever deleted for want of one.
#if canImport(CoreGraphics)
    import Foundation

    extension LegacyNames {
        /// The Finder's Trash, where a moved item can be put back.
        public static let finderTrash: Trash = { try FileManager.default.trashItem(at: $0, resultingItemURL: nil) }

        /// `migrate` into the app's own folders, the discarded Caches folder to the Finder's Trash.
        public static func migrate(support: URL, caches: URL? = nil) -> [Report] {
            migrate(support: support, caches: caches, trash: finderTrash)
        }
    }
#endif
