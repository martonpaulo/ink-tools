import InkPagesKit
import PortableFoundation

// The page list's selection (#920), apart from `OpenNote.swift`, which stays within SwiftLint's length limits.

/// The page list's selection after one press (#920), on the JSON `{"selection", "pick", "page"}`.
func pickingPages(_ input: [UInt8]) throws -> [UInt8] {
    struct Asked: Decodable {
        let selection: PageListSelection
        let pick: PagePick
        let page: Int?
    }
    let asked: Asked = try decoded(input)
    var selection = PageListSelection(
        pageCount: asked.selection.pageCount, pages: asked.selection.pages, anchor: asked.selection.anchor)
    selection.pick(asked.pick, page: asked.page)
    return try json(selection)
}
