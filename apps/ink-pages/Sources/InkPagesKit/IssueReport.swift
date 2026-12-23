// Help › Report a Bug… (bench-apple-app-shell system-integration.md, #659): the repository's bug
// form, prefilled through the shared form's field ids (martonpaulo/workbench#2406) as each plugin's
// «Report a bug» row fills it: the title prefix, the app, its version, build and release date, and
// the macOS version; nothing personal. The person reviews the form before sending.
import PortableFoundation

public enum IssueReport {
    /// The repository's new-issue form for a bug (`.github/ISSUE_TEMPLATE/bug_report.yml`); its field
    /// ids `tool`, `version` and `system` must stay as the form declares them.
    public static func url(version: String, build: String, releaseDate: String?, macOS: String) -> URL? {
        var parts = URLComponents(string: "https://github.com/martonpaulo/ink-tools/issues/new")
        let released = releaseDate.map { ", released \($0)" } ?? ""
        parts?.queryItems = [
            URLQueryItem(name: "template", value: "bug_report.yml"),
            URLQueryItem(name: "title", value: titlePrefix),
            URLQueryItem(name: "tool", value: toolOption),
            URLQueryItem(name: "version", value: "\(version) (\(build))\(released)"),
            URLQueryItem(name: "system", value: "macOS \(macOS)"),
        ]
        return parts?.url
    }

    /// The title the form starts with, as a plugin's row starts it with the plugin's name.
    public static let titlePrefix = "Ink Pages: "

    /// The form's dropdown option for this app.
    public static let toolOption = "Ink Pages (Mac app)"
}
