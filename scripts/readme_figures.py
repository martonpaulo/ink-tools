#!/usr/bin/env python3
"""Write the README's credits, tool tables, tool map and level table from the repository's data (#407).

    readme_figures.py [--root DIR] [--check]

Sources, each the one owner of its values:
- docs/tools.json: every tool row (the README Tools and Developer tools tables, the tool map), and
  `credits`, the Supernote projects the README Credits section names (#424);
- docs/architecture.md › Layer rules: the level table's public columns and the rule sentence;
- registry/items/: how many items sit at each level, and each tool's levels;
- AGENTS.md's `- README Status values:` line: the three tool statuses, each shown with its coloured dot, small in <sub><sup> (#816);
- docs/releases.json: each tool's version and download file, which its status links (#816);
- docs/tool-facts.json (written by scripts/tool_facts.py) and the registry's `off` kill switches: which
  released tool is Broken now, with its reason and issue (#436).

Writes four README blocks, each between its marker comments: the Credits section (CREDITS_START), the
Tools tables (TOOLS_START), the
tool map as a Mermaid flowchart with a table of the same facts under it (MAP_START), and the five
levels as a Markdown table (LEVELS_START). GitHub renders the Mermaid block as accessible SVG, so the
repository holds no image of either figure (owner, 2026-11-26). --check writes nothing: it exits 1
when the README differs from a fresh generation, so a data change that forgets them fails the
`docs` gate. It also checks the README Status rules of AGENTS.md's values line, merged from readme_status.py (#268,
#798), in both modes. It also exits 1 when a NOTICE.md links a GitHub repository that `credits` neither
credits nor lists in `notCredited`, so a new credit in a NOTICE.md cannot miss the README. The public wording of what it writes is #408's gate.
"""
import argparse
import html
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import NamedTuple, Optional

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
from tool_facts import REPOSITORY as REPO_NAME  # noqa: E402  the one owner of the name (#659)

CREDITS_START = "<!-- credits:start: written by scripts/readme_figures.py from docs/tools.json -->"
CREDITS_END = "<!-- credits:end -->"
TOOLS_START = "<!-- tools:start: written by scripts/readme_figures.py from docs/tools.json -->"
TOOLS_END = "<!-- tools:end -->"
MAP_START = "<!-- tool-map:start: written by scripts/readme_figures.py from docs/tools.json and registry/items -->"
MAP_END = "<!-- tool-map:end -->"
LEVELS_START = "<!-- levels:start: written by scripts/readme_figures.py from docs/architecture.md and registry/items -->"
LEVELS_END = "<!-- levels:end -->"

ADAPTERS = {
    "ts": ("sn-adapter", "TypeScript"),
    "java": ("Java reader",),
    "swift": ("Swift reader",),
    "python": ("Python reader",),
}
LEVELS = range(1, 6)
# Each level as a keycap emoji (owner, 2026-11-26, #412).
KEYCAPS = {n: f"{n}\ufe0f\u20e3" for n in range(1, 6)}
# The tool map's groups, by where a tool runs, from its tools.json kind: (subgraph id, heading, kinds).
# A GitHub repository link, as owner/name, in a NOTICE.md (#424).
REPOSITORY = re.compile(r"https://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?(?=[/)#>\s`]|$)")
OWN_OWNER = "martonpaulo/"
FACTS = "docs/tool-facts.json"
GROUPS = (("plugins", "Tablet plugins", ("plugin",)), ("apps", "Tablet apps", ("app",)),
          ("computer", "Computer", ("browser extension", "CLI")))

def esc(text):
    return html.escape(text, quote=True)


# ---------------------------------------------------------------- sources


def load_levels(root):
    """The five rows of architecture.md's level table, as dicts keyed by its header."""
    text = (root / "docs/architecture.md").read_text(encoding="utf-8")
    rows = [line.strip() for line in text.splitlines() if line.strip().startswith("| ")]
    header = next(row_cells(r) for r in rows if row_cells(r)[:2] == ["Level", "What"])
    levels = []
    for row in rows:
        cells = row_cells(row)
        if len(cells) == len(header) and cells[0].isdigit():
            levels.append(dict(zip(header, cells)))
    if [lv["Level"] for lv in levels] != [str(n) for n in LEVELS]:
        raise SystemExit("docs/architecture.md: the level table must list levels 1 to 5")
    rule = re.search(r"Use the highest level that delivers.*?\.(?= |$)", plain(" ".join(text.split())))
    if not rule:
        raise SystemExit("docs/architecture.md: no «Use the highest level that delivers» sentence")
    # The owner and issue in parentheses are the document's record, not the figure's.
    return levels, re.sub(r" \((?:owner|#)[^)]*\)", "", rule.group(0))


def load_registry(root):
    """(items per level, levels per registry tool) over registry/items/."""
    counts, tools = {n: 0 for n in LEVELS}, {}
    for path in sorted((root / "registry/items").glob("*.json")):
        for item in json.loads(path.read_text(encoding="utf-8"))["items"]:
            counts[item["level"]] += 1
            for reader in item["readers"]:
                tools.setdefault(reader, set()).add(item["level"])
    return counts, tools


def load_off(root):
    """(readers, off, issues) for each registry item whose kill switch is set: the firmware watch's
    broken result, recorded in the repository (#293)."""
    out = []
    for path in sorted((root / "registry/items").glob("*.json")):
        for item in json.loads(path.read_text(encoding="utf-8"))["items"]:
            if "off" in item:
                out.append((set(item["readers"]), item["off"], item.get("issues", []), item["id"]))
    return out


RELEASED = ("Stable", "Beta")
BROKEN = "Broken"
ISSUES = "https://github.com/martonpaulo/ink-tools/issues/"


def broken_tools(tools, facts, off_items):
    """{tool name: (reason, issue number)} for each released tool that fails now (#436): a registry item
    it reads is switched off, or an open regression issue names it. A tool that is not released
    (Coming soon) is never Broken; its status already says it is not ready."""
    broken = {}
    for tool in tools:
        if tool["status"] not in RELEASED:
            continue
        readers = set((tool.get("map") or {}).get("registry", []))
        for item_readers, off, issues, item_id in off_items:
            if readers & item_readers:
                if not issues:
                    raise SystemExit(f"registry: {item_id} is off but names no issue; add its issue to `issues`")
                broken.setdefault(tool["name"], (off["reason"], issues[0]))
        for regression in facts.get("regressions", []):
            if regression["tool"] == tool["name"]:
                broken.setdefault(tool["name"], (regression["title"], regression["number"]))
    return broken


def row_levels(tool, registry_tools):
    """A map row's levels: its registry tools' levels, and 1 when it runs on the official API."""
    levels = set()
    for name in tool["map"]["registry"]:
        levels |= registry_tools.get(name, set())
    if tool["map"]["supernote"] == "ts":
        levels.add(1)
    return sorted(levels)


def code(text):
    """Inline Markdown in a tools.json string as README HTML: `code` and [text](url)."""
    out = esc(text)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', out)


def plain(text):
    """A tools.json string as plain text, for a Mermaid label or the rule sentence: no Markdown."""
    return re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text.replace("`", ""))


# ---------------------------------------------------------------- README block


# A feature with one of these statuses is not in a build yet: it names its open issue (#781).
UNSHIPPED = ("Coming soon",)


class Status(NamedTuple):
    dot: str  # the README's mark before the status word
    download: Optional[str]  # the page's Download button word; None for no release
    tint: Optional[str]  # the page's button class: green for Stable, yellow for Beta


# The one status table both pages read (owner, 2026-12-10, #816): green Stable, yellow Beta, grey Coming soon,
# which the page shows as its dashed box and the README as a word with no link.
STATUSES = {"Stable": Status("\U0001F7E2", "Download", "stable"),
            "Beta": Status("\U0001F7E1", "Download Beta", "beta"),
            "Coming soon": Status("\u26aa", None, None)}
DOTS = {status: row.dot for status, row in STATUSES.items()}


def feature_status(tool, feature):
    """A feature's status: its own `status`, else its tool's (#781)."""
    return feature.get("status", tool["status"])


VERSION = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:-(dev|alpha|beta|rc)\.(\d+))?$")
PRE_RELEASES = ("dev", "alpha", "beta", "rc")


def version_key(version):
    """A SemVer version with a numbered pre-release as a sortable key, a stable version after its betas
    (docs/product.md › Product versioning); None for any other text."""
    match = VERSION.match(version)
    if not match:
        return None
    major, minor, patch, pre, number = match.groups()
    return (int(major), int(minor), int(patch)) + ((PRE_RELEASES.index(pre), int(number)) if pre else (len(PRE_RELEASES), 0))


def in_offered(feature, row):
    """Whether the offered release `row` holds the feature: one with `since`, the first version that has it,
    is only in that version or a later one (#979); with no release, the tool's status already says it."""
    since = feature.get("since")
    return not (since and row) or version_key(row["version"]) >= version_key(since)


REPO_URL = f"https://github.com/{REPO_NAME}"
# docs/releases.json, written by site_figures.py fetch: the version and file both pages link (#816).
# shortcut: the README holds the last committed fetch while a deploy fetches afresh; refresh it on a
# schedule when a release leaves the README behind.
RELEASES = "docs/releases.json"
# The kind under a tool's name, the same words on both pages (#816).
KINDS = {"plugin": "plugin", "app": "tablet app", "browser extension": "browser extension", "CLI": "Mac command line"}


def prefix_of(tool):
    match = RELEASE_QUERY.search(tool.get("link", ""))
    return match.group(1) if match else None


def former_prefixes(tools):
    """{release prefix: the prefix of the tool's releases before its rename}, from a tool's `releasedAs`
    (#931): they stand for the tool until its first release under the new name."""
    return {prefix_of(tool): tool["releasedAs"] for tool in tools if "releasedAs" in tool}


def kind_url(tool, row):
    """The link of a tool's kind: its releases, under the earlier prefix while its newest release has it."""
    former = tool.get("releasedAs")
    link = tool.get("link", "")
    return link.replace(f"?q={prefix_of(tool)}&", f"?q={former}&") if row and former and \
        row["tag"].startswith(f"{former}-v") else link


def shown_version(version):
    """A beta's version without its pre-release suffix, «0.2.0» for «0.2.0-beta.34», since the status
    already says it (#787)."""
    return version.split("-", 1)[0]


def download_url(row):
    return f"{REPO_URL}/releases/download/{row['tag']}/{row['file']}"


def load_releases(root):
    path = root / RELEASES
    return json.loads(path.read_text(encoding="utf-8"))["releases"] if path.is_file() else {}


class ToolView(NamedTuple):
    """One tool as both pages show it, in their order (owner, 2026-12-10, #816): icon, name, kind; version;
    download; features; the «Coming» features."""
    icon: str
    name: str
    kind: str
    kind_url: str
    version: Optional[str]  # «v0.2.0», a beta's without its suffix; None with no release
    version_url: Optional[str]
    full_version: Optional[str]  # «0.2.0-beta.34», for the download's accessible name
    status: str
    download: Optional[str]  # the release file; None with no release
    features: list
    coming: list


def tool_view(tool, releases):
    """The ToolView of a tools.json record and its docs/releases.json row, the one model both writers read."""
    if tool["kind"] not in KINDS:
        raise SystemExit(f"docs/tools.json: {tool['name']}: kind {tool['kind']!r} is not one of {', '.join(KINDS)}")
    row = releases.get(prefix_of(tool) or "")
    return ToolView(
        icon=tool.get("icon", ""), name=tool["name"], kind=KINDS[tool["kind"]], kind_url=kind_url(tool, row),
        version=f"v{shown_version(row['version'])}" if row else None,
        version_url=f"{REPO_URL}/releases/tag/{row['tag']}" if row else None,
        full_version=row["version"] if row else None, status=tool["status"],
        download=download_url(row) if row else None,
        # A feature newer than the offered download is coming on both pages until a release holds it (#979).
        features=[f for f in tool["features"] if feature_status(tool, f) not in UNSHIPPED and in_offered(f, row)],
        coming=[f for f in tool["features"] if feature_status(tool, f) in UNSHIPPED or not in_offered(f, row)])


def feature_lines(view):
    """A tool's features for the README (#781, #816): the available ones as bullets, then a «Coming» list of
    the planned ones. Two states only, the same as the landing page."""
    line = lambda f: f"<b>{esc(f['name'])}</b>: {code(f['text'])}"
    bullets = lambda features: "<ul>" + "".join(f"<li>{line(f)}</li>" for f in features) + "</ul>" if features else ""
    out = bullets(view.features)
    if view.coming:
        # With every feature coming, the tool's «Coming soon» already says it: no «Coming» line (#787).
        out += ("<sub>COMING</sub>" if view.features else "") + bullets(view.coming)
    return out


TARGET_DOC = "docs/plugin-scope.md"
MERGING = "docs/tools.json: merging {}"  # where a `merging` problem points (#816)


def target_plugins(root):
    """The five target plugins, the first column of docs/plugin-scope.md › Plugin grouping's table (#816)."""
    text = (root / TARGET_DOC).read_text(encoding="utf-8")
    section = text.split("\n## Plugin grouping\n", 1)[1].split("\n## ", 1)[0]
    return {m.group(1) for m in re.finditer(r"^\| \[([^\]]+)\]\(#plugin-", section, re.M)}


def target_problems(root, data):
    """A plugin both pages show that is not a target plugin, or a target plugin with no row (owner, 2026-12-10,
    #816): a plugin being merged has no row or card; its features are Coming soon features of its target tool,
    and `merging` keeps only what its releases need. A plugin matches by its name or its `tabletName`."""
    targets = target_plugins(root)
    plugins = [t for t in data["tools"] if t["kind"] == "plugin" and t["section"] == "tools"]
    problems = [f"docs/tools.json: {t['name']}: not a target plugin of {TARGET_DOC} › Plugin grouping; show its "
                "features as Coming soon features of its target tool, naming the merge issue"
                for t in plugins if not {t["name"], t.get("tabletName")} & targets]
    shown = {n for t in plugins for n in (t["name"], t.get("tabletName"))}
    problems += [f"docs/tools.json: target plugin {name} of {TARGET_DOC} has no row" for name in sorted(targets - shown)]
    tools = {t["name"] for t in data["tools"]}
    for m in data.get("merging", []):
        if set(m) != {"name", "into", "issue", "network"} or m.get("into") not in tools or not isinstance(m.get("issue"), int):
            problems.append(MERGING.format(m.get("name")) + ": holds the plugin's name, the tool it merges "
                            "into, the merge issue and its network list (#816)")
        elif m["name"] in tools:
            problems.append(MERGING.format(m["name"]) + " is also a tool row; no page shows it (#816)")
    return problems


def name_cell(view, warning):
    """A README Name cell (#816): the icon, name, linked kind, linked version and the dotted status linked to
    the download, each on its own line with no «·», and nothing else but the Broken `warning` (#436)."""
    icon = f'<p align="center"><img src="{esc(view.icon)}" width="48" height="48" alt=""></p>' if view.icon else ""
    lines = [f"{icon}<b>{esc(view.name)}</b>", f'<a href="{esc(view.kind_url)}">{esc(view.kind)}</a>']
    if view.version:
        lines.append(f'<a href="{esc(view.version_url)}">{esc(view.version)}</a>')
    status = f'<a href="{esc(view.download)}">{esc(view.status)}</a>' if view.download else esc(view.status)
    lines.append(f"<sub><sup>{DOTS[view.status]}</sup></sub>&nbsp;{status}{warning}")
    return '<td align="center"><br>' + "<br>".join(lines) + "<br><br></td>"


def readme_block(data, values, broken=None, releases=None):
    """The Tools tables, one row per tool_view; `broken` gives a tool's warning line, its reason linked to its
    issue (#436)."""
    broken, releases = broken or {}, releases or {}
    out = []
    for section in data["sections"]:
        out += ([] if out and out[-1] == "" else [""]) + [f"## {section['title']}", ""]
        if section["intro"]:
            out += [section["intro"], ""]
        out += ["<table>", "  <tr><th>Name</th><th>What it does</th></tr>"]
        for tool in (t for t in data["tools"] if t["section"] == section["id"]):
            for where, value in [(tool["name"], tool["status"])] + [
                    (f"{tool['name']} › {f['name']}", feature_status(tool, f)) for f in tool["features"]]:
                if value not in values:
                    raise SystemExit(f"docs/tools.json: {where}: status {value!r} is not one of {', '.join(values)}")
            warning = ""
            if tool["name"] in broken:
                reason, number = broken[tool["name"]]
                warning = f'<br><sub>{BROKEN}: {esc(reason)} (<a href="{ISSUES}{number}">#{number}</a>)</sub>'
            view = tool_view(tool, releases)
            out.append(f"  <tr>{name_cell(view, warning)}<td><br>{feature_lines(view)}<br></td></tr>")
        out += ["</table>", ""]
    return "\n".join([TOOLS_START] + out + [TOOLS_END])


def with_block(readme, block, start_marker, end_marker):
    """`readme` with the text from `start_marker` to `end_marker` replaced by `block`, which holds both."""
    start, end = readme.find(start_marker), readme.find(end_marker)
    if start < 0 or end < start:
        raise SystemExit(f"README.md: no {start_marker} ... {end_marker} markers")
    return readme[:start] + block + readme[end + len(end_marker):]


# ---------------------------------------------------------------- credits


def repository(url):
    """The owner/name of a GitHub repository URL, lower case, or None."""
    match = REPOSITORY.match(url)
    return match.group(1).lower() if match else None


def repository_name(url):
    """The owner/name of a GitHub repository URL, as GitHub spells it (#429)."""
    match = REPOSITORY.match(url)
    if not match:
        raise SystemExit(f"docs/tools.json: credits: {url} is not a GitHub repository URL")
    return match.group(1)


def credits_block(credits):
    """The README Credits section: a thank-you, then one list with one line per repository, its code and
    ideas joined, no table, group heading or version (#425, #429)."""
    lines = {}
    for group in credits["groups"]:
        for row in group["rows"]:
            lines.setdefault(row["url"], []).append(row["text"])
    out = [CREDITS_START, "", "## Credits", "", credits["intro"], ""]
    out += [f"- [{repository_name(url)}]({url}): {' and '.join(texts)}." for url, texts in lines.items()]
    out += ["", credits["closing"], ""]
    return "\n".join(out + [CREDITS_END])


def tracked_notices(root):
    """Every tracked NOTICE.md, from Git's index: walking the tree read every node_modules folder (#798)."""
    listed = subprocess.run(["git", "-C", str(root), "ls-files", "-z", "--", "NOTICE.md", "*/NOTICE.md"],
                            capture_output=True, text=True, check=True).stdout
    return sorted(rel for rel in listed.split("\0") if rel)

def credit_problems(root, credits):
    """What the credits break: a row whose Where file is missing, or a NOTICE.md that links a GitHub
    repository the credits neither credit nor leave out by name (#424)."""
    problems = []
    named = set()
    for group in credits["groups"]:
        for row in group["rows"]:
            named.add(repository(row["url"]))
            if not (root / row["where"]).is_file():
                problems.append(f"docs/tools.json: credits: {row['project']}: no file {row['where']}")
    named |= {repository(url) for url in credits["notCredited"]}
    for rel in tracked_notices(root):
        found = {m.group(1).lower() for m in REPOSITORY.finditer((root / rel).read_text(encoding="utf-8"))}
        for repo in sorted(found - named):
            if not repo.startswith(OWN_OWNER):
                problems.append(f"{rel}: links {repo}, which docs/tools.json credits neither credits nor lists "
                                "in notCredited")
    return problems


# ---------------------------------------------------------------- level table


def levels_block(levels, rule, counts):
    """The five levels as a Markdown table, the rule sentence above it and the reading line under it."""
    out = [LEVELS_START, "", rule, "",
           "| Level | Examples | When it breaks | Where it is tested | Registry items |",
           "| :--- | :--- | :--- | :--- | ---: |"]
    for lv in levels:
        n = int(lv["Level"])
        breaks = lv["Breaks when"]
        if breaks.strip().lower() == "silently":
            breaks = f"**{breaks}**"
        impact = "affects only our tests" if "test" in lv["Impact"] else "affects the person"
        count = str(counts[n]) if counts[n] else "none needed"
        out.append(f"| {KEYCAPS[n]} {lv['Public name']} | {lv['Public examples']} | {breaks}; {impact} "
                   f"| {lv['Tested by']} | {count} |")
    out += ["", "Level 1 is the highest and the most stable. Level 5 is the lowest and changes with no error.", "",
            LEVELS_END]
    return "\n".join(out)


# ---------------------------------------------------------------- tool map


def node_text(lines, bold_first=False):
    """A Mermaid node label: one line per entry, the first bold when asked, quotes as entities."""
    parts = [plain(line).replace('"', "#quot;") for line in lines]
    if bold_first and parts:
        parts[0] = f"<b>{parts[0]}</b>"
    return "<br/>".join(parts)


def keycaps(levels):
    """Each level as its keycap, separated by spaces: «1️⃣ 2️⃣ 5️⃣»."""
    return " ".join(KEYCAPS[n] for n in levels)


def cell(items):
    """A Markdown table cell: one value as itself, several as a bullet list, never bare lines (owner,
    2026-12-10, #816)."""
    if len(items) == 1:
        return plain(items[0])
    return "<ul>" + "".join(f"<li>{plain(item)}</li>" for item in items) + "</ul>" if items else ""


def slug(name):
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def group_of(tool):
    """The tool map group of a tool, from its kind."""
    for key, _, kinds in GROUPS:
        if tool["kind"] in kinds:
            return key
    raise SystemExit(f"docs/tools.json: {tool['name']}: kind {tool['kind']!r} has no tool map group")


def map_block(data, registry_tools):
    """The tool map as one top-to-bottom Mermaid flowchart that draws each part once (owner, 2026-11-26,
    #412): the outside service groups, the service adapters, the tools in three groups by where they run,
    the Supernote adapters, the registry and the tablet; and a table of the same facts with the levels."""
    rows = [t for t in data["tools"] if "map" in t]
    names = "; ".join(t["name"] + (" (planned)" if t["status"] == "Coming soon" else "") for t in rows)
    outside, services, edges, planned, table = [], {}, [], [], []
    members = {key: [] for key, _, _ in GROUPS}
    for tool in rows:
        m, node = tool["map"], "t_" + slug(tool["name"])
        is_planned = tool["status"] == "Coming soon"
        title = tool["name"] + (" (planned)" if is_planned else "")
        members[group_of(tool)].append((node, tool))
        if is_planned:
            planned.append(node)
        for source in m["sources"]:
            source_node = "o_" + slug(source["outside"][0])
            dashed = source.get("planned") or is_planned
            outside.append(f'    {source_node}["{node_text(source["outside"])}"]')
            if dashed:
                planned.append(source_node)
            if source.get("via"):
                service = "s_" + slug(source["via"])
                services.setdefault(service, f'    {service}["{node_text([source["via"]])}"]')
                if dashed:
                    planned.append(service)
                edges += [(source_node, service, dashed), (service, node, dashed)]
            else:
                edges.append((source_node, node, dashed))
        levels = row_levels(tool, registry_tools)
        sources = [name + (" (planned)" if s.get("planned") else "") for s in m["sources"] for name in s["outside"]]
        via = [s["via"] + (" (planned)" if s.get("planned") else "") for s in m["sources"] if s.get("via")]
        table.append(f"| {title} | {cell(sources) or 'nothing from outside'} | {cell(via + [ADAPTERS[m['supernote']][0]])} "
                     f"| {cell(m['tablet'])} | {keycaps(levels)} |")
    used = []
    for key, _, _ in GROUPS:
        runtimes = {t["map"]["supernote"] for _, t in members[key]}
        if len(runtimes) == 1:
            edges.append((f"g_{key}", f"a_{runtimes.pop()}", False))
        else:
            edges += [(node, f"a_{t['map']['supernote']}", False) for node, t in members[key]]
        used += [t["map"]["supernote"] for _, t in members[key]]
    adapters = [a for a in ADAPTERS if a in used]
    out = [MAP_START, "", "```mermaid", "flowchart TB",
           "  accTitle: Tool map: where each tool's data comes from and where it lands",
           "  accDescr: Top to bottom: the outside services, the service adapters they enter through, the tools "
           "grouped by where they run (tablet plugins, tablet apps, computer), the Supernote adapter of each runtime, "
           f"the one registry of device dependencies they all read, and the tablet. Tools: {names}."]
    out += ['  subgraph outside["Outside world"]'] + outside + ["  end"]
    out += ['  subgraph services["Service adapters"]'] + list(services.values()) + ["  end"]
    for key, head, _ in GROUPS:
        if not members[key]:
            continue
        out.append(f'  subgraph g_{key}["{head}"]')
        out += [f'    {node}["{node_text([t["name"] + (" (planned)" if node in planned else "")] + t["map"]["logic"], bold_first=True)}"]'
                for node, t in members[key]]
        out.append("  end")
    out += ['  subgraph adapters["Supernote adapters"]']
    out += [f'    a_{a}["{node_text(ADAPTERS[a], bold_first=True)}"]' for a in adapters] + ["  end"]
    out += ['  registry["<b>Registry</b><br/>of device dependencies"]', '  tablet["<b>Supernote tablet</b>"]']
    out += [f"  {a} {'-.->' if dashed else '-->'} {b}" for a, b, dashed in edges]
    out += [f"  a_{a} --> registry" for a in adapters] + ["  registry --> tablet"]
    out += ["  classDef planned stroke-dasharray: 5 5"]
    if planned:
        out.append("  class " + ",".join(dict.fromkeys(planned)) + " planned")
    out += ["```", "", "| Tool | Source | Adapter | On the tablet | Levels |", "| :--- | :--- | :--- | :--- | :--- |"]
    out += table + ["", MAP_END]
    return "\n".join(out)


# ---------------------------------------------------------------- main


def data_problems(root, data):
    """What docs/tools.json breaks: a row with no icon file (#412), or a list joined with «·» on one
    line in the tool map's data, where each item takes its own line (owner, 2026-11-26)."""
    problems = []
    for tool in data["tools"]:
        if tool.get("status") == BROKEN:
            problems.append(f"docs/tools.json: {tool['name']}: Broken comes from the firmware watch or a regression "
                            "issue, never by hand; set the status the tool had before it broke")
        for f in tool.get("features", []):
            # Only a feature's own status asks for an issue: a feature that follows its tool's status is
            # covered by the tool's row (#781).
            status, where = f.get("status"), f"docs/tools.json: {tool['name']} › {f['name']}"
            if status == BROKEN:
                problems.append(f"{where}: Broken comes from the firmware watch or a regression issue, never by hand")
            elif status in UNSHIPPED and not isinstance(f.get("issue"), int):
                problems.append(f"{where}: status {status} names its open issue in `issue`")
            elif status not in UNSHIPPED and "issue" in f:
                problems.append(f"{where}: status {status or tool['status']} names no open issue; "
                                "drop `issue` or set Coming soon")
            if "since" in f and (status in UNSHIPPED or version_key(str(f["since"])) is None):
                problems.append(f"{where}: `since` names the first released version that has the feature, "
                                "such as 0.2.0-beta.2, and a Coming soon feature has none (#979)")
            if "planned" in f:
                problems.append(f"{where}: `planned` is gone; set `status` to Coming soon and name its `issue` (#781)")
            if "hidden" in f:
                problems.append(f"{where}: `hidden` is gone: every feature ships or leaves the code (#741)")
        icon = tool.get("icon")
        if not icon or not (root / icon).is_file():
            problems.append(f"docs/tools.json: {tool['name']}: no icon file ({icon or 'no icon'}); draw it with scripts/icons.py")
        m = tool.get("map") or {}
        texts = m.get("logic", []) + m.get("tablet", [])
        for source in m.get("sources", []):
            texts += source["outside"] + [source.get("via") or ""]
        problems += [f"docs/tools.json: {tool['name']}: «{x}» joins a list with «·»; give each item its own line"
                     for x in texts if "\u00b7" in x]
    return problems


def closed_issue_problems(data, facts):
    """A feature listed as coming whose issue is closed (#781): it shipped, or the work was dropped, so the page
    must list it as available or remove it. The reverse, an available feature that still names an issue, is
    data_problems's «names no open issue». The states come from docs/tool-facts.json (tool_facts.py)."""
    states = facts.get("featureIssues", {})
    return [f"docs/tools.json: {tool['name']} › {f['name']}: issue {f['issue']} is closed, so the feature is not "
            "coming; drop `status` and `issue` if it shipped, or remove it (run scripts/tool_facts.py to refresh)"
            for tool in data["tools"] for f in tool.get("features", [])
            if feature_status(tool, f) in UNSHIPPED and states.get(str(f.get("issue"))) == "closed"] + [
        MERGING.format(m["name"]) + f": issue {m['issue']} is closed, so the merge landed; remove it (#816)"
        for m in data.get("merging", []) if states.get(str(m.get("issue"))) == "closed"]


# «formerly Word Lookup», «formerly Device Transfer, then Device Link» in docs/product.md › Display names.
FORMERLY = re.compile(r"formerly ([A-Z][\w&]*(?: [A-Z&][\w&]*)*)(?:, then ([A-Z][\w&]*(?: [A-Z&][\w&]*)*))?")
PUBLIC_PAGES = ("README.md", "site/index.html")


def old_names(product):
    """Every former display name docs/product.md › Display names records (#781)."""
    section = product.split("## Display names", 1)[-1].split("\n## ", 1)[0]
    return sorted({name for match in FORMERLY.finditer(section) for name in match.groups() if name})


def old_name_problems(root, pages):
    """A former display name on a public page (#781); `pages` maps each page to its text."""
    names = old_names((root / "docs/product.md").read_text(encoding="utf-8"))
    return [f"{page}: shows the former name «{name}»; use the current one of docs/product.md › Display names"
            for page, text in pages.items() for name in names if re.search(rf"\b{re.escape(name)}\b", text)]


RELEASE_QUERY = re.compile(r"/releases\?q=([a-z0-9-]+)")
STABLE_TAG = re.compile(r"-v\d+\.\d+\.\d+$")


def release_tags(root, prefix):
    """The release tags `<prefix>-v...` this checkout knows; none in a checkout without tags."""
    out = subprocess.run(["git", "-C", str(root), "tag", "-l", f"{prefix}-v*"], capture_output=True, text=True)
    return out.stdout.split() if out.returncode == 0 else []


def status_problems(tools, tags_of):
    """A tool whose README status trails its newest release (#429): a stable tag needs Stable, a beta
    tag Beta or Stable. A tool with no tags is left alone."""
    problems = []
    for tool in tools:
        match = RELEASE_QUERY.search(tool.get("link", ""))
        if not match:
            continue
        tags = tags_of(match.group(1)) or (tags_of(tool["releasedAs"]) if "releasedAs" in tool else [])
        if any(STABLE_TAG.search(t) for t in tags):
            need = ("Stable",)
        elif tags:
            need = ("Beta", "Stable")
        else:
            continue
        if tool["status"] not in need:
            problems.append(f"docs/tools.json: {tool['name']}: status {tool['status']} trails its releases "
                            f"({match.group(1)}-v...); set {need[0]}")
    return problems


def generate(root):
    """{relative path: expected text} for every file this script owns."""
    data = json.loads((root / "docs/tools.json").read_text(encoding="utf-8"))
    facts = json.loads((root / FACTS).read_text(encoding="utf-8"))
    problems = (data_problems(root, data) + target_problems(root, data) + closed_issue_problems(data, facts) + credit_problems(root, data["credits"])
                + status_problems(data["tools"], lambda prefix: release_tags(root, prefix)))
    if problems:
        raise SystemExit("\n".join(problems))
    values = allowed((root / "AGENTS.md").read_text(encoding="utf-8"))
    if not values:
        raise SystemExit("AGENTS.md: no README Status values line")
    levels, rule = load_levels(root)
    counts, registry_tools = load_registry(root)
    readme = (root / "README.md").read_text(encoding="utf-8")
    readme = with_block(readme, credits_block(data["credits"]), CREDITS_START, CREDITS_END)
    broken = broken_tools(data["tools"], facts, load_off(root))
    readme = with_block(readme, readme_block(data, values, broken, load_releases(root)), TOOLS_START, TOOLS_END)
    readme = with_block(readme, map_block(data, registry_tools), MAP_START, MAP_END)
    readme = with_block(readme, levels_block(levels, rule, counts), LEVELS_START, LEVELS_END)
    pages = {"README.md": readme}
    site = root / PUBLIC_PAGES[1]
    if site.is_file():
        pages[PUBLIC_PAGES[1]] = site.read_text(encoding="utf-8")
    problems = old_name_problems(root, pages)
    if problems:
        raise SystemExit("\n".join(problems))
    return {"README.md": readme}


# ---------------------------------------------------------------- README Status (#268, merged from
# readme_status.py, #798): every Status cell or status word in the vocabulary AGENTS.md records

VALUES_LINE = "- README Status values:"


def allowed(agents_text):
    """The backticked values on AGENTS.md's values line, or None when the line is missing."""
    for line in agents_text.splitlines():
        if line.startswith(VALUES_LINE):
            return re.findall(r"`([^`]+)`", line)
    return None


def row_cells(line):
    """A row's cells: a Markdown `| a | b |` row, or an HTML `<tr><td>a</td><td>b</td></tr>` row on one line."""
    if line.lstrip().startswith("<tr>"):
        return [cell.strip() for cell in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", line)]
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


LINKED = re.compile(r'^<a href="[^"]+">(.*)</a>$|^\[(.*)\]\([^)]+\)$')
# The emoji stays outside the link, so only the word is underlined (owner, 2026-11-25).
EMOJI_THEN_LINK = re.compile(r'^(\S+)(?:&nbsp;| )<a href="[^"]+">([^<]*)</a>$')


# `plugin</a>[<br><a href="...">v0.2.0</a>]<br>🟡 <a href="...">Beta</a>`: the dot and word on the line after
# the kind and the version.
STATUS_AFTER_KIND = re.compile(r'</a>(?:<br><a href="[^"]*">v[^<]*</a>)?<br>(?:<sub><sup>(?P<dot>[^<]+)</sup></sub>&nbsp;|(?=[^<]))(?P<word>[^<]*)(?:<a href="[^"]*">(?P<link>[^<]*)</a>)?')
# The whole Name cell (#816): icon, name, linked kind, linked version and dotted status, each on its own line,
# and at most the Broken warning (#436).
NAME_CELL = re.compile(r'^<br>(?:<p align="center"><img [^>]*></p>)?<b>[^<]+</b><br><a href="[^"]*">[^<]+</a>'
                       r'(?:<br><a href="[^"]*">v[^<]+</a>)?<br>(?:<sub><sup>[^<]+</sup></sub>&nbsp;)?[^<]*(?:<a href="[^"]*">[^<]+</a>)?'
                       r'(?:<br><sub>Broken: [^<]*\(<a href="[^"]+">#\d+</a>\)</sub>)?<br><br>$')
MARKS = re.compile("[\U0001F534\U0001F535\U0001F7E0-\U0001F7EB\u26AA\u26AB]")  # coloured circles: only a status has one


def status_value(cell):
    """A Status cell's value: the cell, or the text of the one release link that wraps it."""
    split = EMOJI_THEN_LINK.match(cell)
    if split:
        return f"{split.group(1)} {split.group(2)}".replace("&nbsp;", " ")
    linked = LINKED.match(cell)
    return (linked.group(1) or linked.group(2) if linked else cell).replace("&nbsp;", " ")


def is_row(line):
    """True for a Markdown table row or a one-line HTML table row (fixed widths need HTML, owner 2026-11-25)."""
    return line.startswith("|") or line.lstrip().startswith("<tr>")


def bad_cells(readme_text, values):
    """(line number, cell) for each Status cell outside `values`, and whether a Status table exists."""
    found, bad, in_table, name_status = False, [], False, False
    for number, line in enumerate(readme_text.splitlines(), 1):
        if line.strip() in ("<table>", "</table>"):
            in_table = in_table and line.strip() == "<table>"
            continue
        if not is_row(line):
            in_table = False
            continue
        row = row_cells(line)
        if not in_table:
            in_table = row[-1] == "Status" or (row[0] == "Name" and "Status" not in row)
            name_status = row[-1] != "Status"
            continue
        if name_status:
            if "<img" not in row[0]:
                continue
            found = True
            status = STATUS_AFTER_KIND.search(row[0])
            if not status:
                bad.append((number, "no status after the kind"))
            else:
                dot = status["dot"] or ""
                word = (status["word"] + (status["link"] or "")).strip()
                if word not in values:
                    bad.append((number, word))
                elif dot != DOTS.get(word):
                    bad.append((number, f"{word} without its dot {DOTS.get(word)}"))
                elif not NAME_CELL.match(row[0]):
                    bad.append((number, "text beyond icon, name, kind and status in the Name cell"))
            if any(MARKS.search(cell) for cell in row[1:]):
                bad.append((number, "a colour mark: a feature carries none"))
            continue
        found = True
        if set(row[-1]) <= set(":- "):
            continue
        # No-break spaces keep a status on one line, which widens the column (owner, 2026-11-25).
        if status_value(row[-1]) not in values:
            bad.append((number, row[-1]))
    return found, bad

def plugin_status_problems(root):
    """Account Sync's README opens with its docs/tools.json status (#490: it said «scaffolded» while
    docs/tools.json said Beta)."""
    tools = json.loads((root / "docs" / "tools.json").read_text(encoding="utf-8"))
    tools = tools["tools"] if isinstance(tools, dict) else tools
    status = next(tool["status"] for tool in tools if tool["name"].startswith("Account Sync"))
    readme = "plugins/account-sync/README.md"
    if f"**Status: {status}.**" in (root / readme).read_text(encoding="utf-8"):
        return []
    return [f"{readme}: no «**Status: {status}.**», the status docs/tools.json gives Account Sync"]


PADDING = re.compile(r"^(?:<br>)+|(?:<br>)+$")


def bare_line_cells(readme_text):
    """(line number, cell) for each table cell that lists values on bare lines joined by <br>, not as bullets
    (owner, 2026-12-10, #816). A Tools Name cell, whose lines are its fields, is NAME_CELL's, and the <br>
    that pads a cell's top and bottom is no line of values."""
    bad = []
    for number, line in enumerate(readme_text.splitlines(), 1):
        if not is_row(line):
            continue
        cells = row_cells(line)
        if line.lstrip().startswith('<tr><td align="center">'):
            cells = cells[1:]
        bad += [(number, c) for c in cells if "<br>" in PADDING.sub("", c)]
    return bad


def readme_status_problems(root):
    """The README Status rules as problem lines: AGENTS.md's values line, a Status table, each cell or
    status word in the vocabulary with its dot, nothing else in a Name cell, no colour mark on a feature, no
    legend line, and Account Sync's README status."""
    values = allowed((root / "AGENTS.md").read_text(encoding="utf-8"))
    if not values:
        return [f"AGENTS.md: no `{VALUES_LINE}` line with backticked values"]
    readme = (root / "README.md").read_text(encoding="utf-8")
    found, bad = bad_cells(readme, values)
    problems = [] if found else ["README.md: no table whose last column is Status"]
    if re.search(r"^Status: ", readme, re.M):
        problems.append("README.md: a «Status:» legend line; each dot sits beside its word, so no legend is needed")
    problems += [f"README.md:{number}: {cell!r} is not a status ({', '.join(values)})" for number, cell in bad]
    problems += [f"README.md:{number}: {cell!r} lists values on bare lines; show them as bullets (#816)"
                 for number, cell in bare_line_cells(readme)]
    return problems + plugin_status_problems(root)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=".")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = Path(args.root)
    problems = []
    for rel, body in generate(root).items():
        path = root / rel
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != body:
                problems.append(f"{rel}: differs from a fresh generation; run python3 scripts/readme_figures.py")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body, encoding="utf-8")
    problems += credits_place_problems((root / "README.md").read_text(encoding="utf-8"))
    problems += readme_status_problems(root)
    for line in problems:
        print(line)
    return 1 if problems else 0


def credits_place_problems(readme):
    """The Credits block sits after «Before you install» and before «License», the owner's place (#427)."""
    marks = [readme.find(mark) for mark in ("## Before you install", CREDITS_START, "## License")]
    if -1 in marks or not marks[0] < marks[1] < marks[2]:
        return ["README.md: the credits must sit after «## Before you install» and before «## License» (#427)"]
    return []


if __name__ == "__main__":
    sys.exit(main())
