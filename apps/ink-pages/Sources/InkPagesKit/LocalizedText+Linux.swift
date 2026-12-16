#if !canImport(Darwin)
    extension String {
        /// Foundation on Linux has no `String(localized:)`. The rules' tests there read the English
        /// text of the source, which is the app's only language (#905).
        init(localized text: String) { self = text }
    }
#endif
