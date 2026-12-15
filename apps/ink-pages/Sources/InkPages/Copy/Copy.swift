import Foundation
import InkPagesKit

/// Every visible word of Ink Pages. English only (AGENTS.md, product copy); each value goes
/// through `String(localized:)`, and `make strings` refreshes the catalog. Each area keeps its
/// words in its own `Copy+<Area>.swift` beside this file, an extension of `Copy` (#693).
nonisolated enum Copy {}
