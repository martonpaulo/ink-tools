import Foundation
import InkPagesKit
import NoteFormat

// The templates Insert Page… and Change Template… offer (#451), beside EditSession for its length.

extension EditSession {
    /// What Insert Page… offers: the tablet's templates while it answers, else the note's own.
    enum TemplateList: Equatable {
        case loading
        case tablet([PageTemplateChoice])
        /// The tablet did not answer: the note's own system templates, and why.
        case noteOnly([PageTemplateChoice], reason: String)

        var choices: [PageTemplateChoice] {
            switch self {
            case .loading: []
            case .tablet(let choices), .noteOnly(let choices, _): choices
            }
        }
    }

    /// Reads the tablet's templates for an add next to `page`, its template first; on a failure,
    /// or no answer within `limit` (#531), the system templates the note's pages use, each once,
    /// with the reason. A call past the limit is cancelled, which stops inkctl.
    func loadTemplates(nextTo page: Int, within limit: Duration = TabletTemplates.answerLimit) async {
        templateList = .loading
        let style = shown.pages.indices.contains(page) ? shown.pages[page].style : nil
        let answer = await TabletTemplates.read(from: tablet, within: limit)
        // The sheet closed while the list loaded: nothing to show, and no failure.
        guard !Task.isCancelled else { return }
        switch answer {
        case .success(let choices):
            templateList = .tablet(TabletTemplates.ordered(choices, first: style))
        case .failure(.cancelled):
            return
        case .failure(let error):
            templateList = .noteOnly(
                TabletTemplates.ordered(noteTemplates, first: style), reason: Copy.templatesCause(error))
        case nil:
            templateList = .noteOnly(
                TabletTemplates.ordered(noteTemplates, first: style), reason: Copy.templatesTimedOut(limit))
        }
    }

    /// The system templates the note's pages use, in page order, each once. A custom template is
    /// left out: the note holds its picture, not the path in `MyStyle/` the tablet takes.
    var noteTemplates: [PageTemplateChoice] {
        var seen = Set<String>()
        return shown.pages.compactMap { $0.style.flatMap(PageTemplate.systemName(ofStyle:)) }
            .filter { seen.insert($0).inserted }.map(PageTemplateChoice.system)
    }
}
