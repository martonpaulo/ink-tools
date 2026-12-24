#!/usr/bin/env python3
"""Write the home page's tool cards, install guide, language packs and credits from the repository's data (#437, #443), and check the page (#439, #443).

    site_figures.py [--root DIR] [--check | --refresh]
    site_figures.py fetch [--root DIR]

The README's sibling: the same sources, in a landing page's form, so no tool fact is typed twice.

- docs/tools.json: the Tools and Developer tools sections, each tool's kind, status and features, and
  `credits`; readme_figures.py's check holds each status to AGENTS.md's README Status values;
- docs/releases.json: each release prefix's newest stable release, else its newest beta, which `fetch`
  writes from the GitHub REST API; the Download button links its file, so the page stays static. The
  hero's counts are the shared scripts/render-download-count.sh's, at the deploy only (#988);
- docs/install.md: every `## Install ...` section, as the page's numbered install guide;
- site/icons/<icon>.svg: each tool's icon, which scripts/icons.py draws in the plugin icons' style.

Writes the source that Workbench's site library builds the page from (#988, workbench#3144): the whole
fragments `tools` and `packs` of site-source/fragments/, and one block of `install` and `credits`
between its marker comments. Then rebuild site/ with the library's `site.mjs build`. The tools fragment
ends with a section of the tools' pictures and videos, outside the cards (#757, D185 A); it keeps the
body of its `<!-- media:gallery -->` block, which scripts/site_media.py owns.

--refresh is for the deploy, which has no library: after `fetch` it writes `tools` and `packs` straight
into site/index.html, between their `<!-- refresh:NAME:start/end -->` comments, the only places where
`validate-site.sh --refreshed` lets a page differ from what the library wrote.

--check writes nothing: it exits 1 when a fragment differs from a fresh generation, or site/ does not
hold every fragment as it is, so the `site` gate fails on a page that fell behind.
It also fails on a repeated fact or a narrowed section (#439):

- a sentence of four words or more, or a link target, that appears twice on a page outside its
  navigation (the site header and any <nav>);
- a width the layout does not own: every block of <main> is a band of the library (`.hero`,
  `.section`, `.page-hero`) or the text of an inner page (`.page-body`), each padded to the one `--edge`, the
  header's edge, and no rule of site.css caps the width of a text (no `max-width`, no `ch` length), so no
  section's or paragraph's content box is narrower than the header's (#444);
- a tablet interface name the install guide does not show in bold: in each `## Install`, `## Update`
  and `## Remove` section of docs/install.md, every item of a «›» menu path and the button after
  «tap» is `**bold**`; a folder stays `code` (#443);
- a card or install box whose title sits lower than its padding: `.card` and `.install` share one
  padding, and no rule gives a heading inside a section a top margin (#443).

Cards and install boxes flow in balanced columns, each box as tall as its content (#687): the
generator marks a list `flow` and, with fewer boxes than the widest column count, `flow-N`, so no
column stays empty; `.flow` is CSS multi-column, never a grid, whose rows stretch a box to the
tallest one beside it and leave an empty slot in a short last row.

The two columns of tool cards end at about the same height (#989): `balanced` orders the cards of a
section from their text, so a new tool or feature never needs an order by hand. docs/tools.json keeps
the order of the README.
"""
import argparse
import html
from html.parser import HTMLParser
import json
import posixpath
import re
import subprocess
import sys
import textwrap
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import readme_figures  # noqa: E402

PAGE = "site/index.html"
SITE_JSON = "site-source/site.json"
FRAGMENTS = "site-source/fragments"
REFRESHED = ("tools", "packs")  # whole fragments, `refresh: true` in site.json; the deploy writes them again
RELEASES = readme_figures.RELEASES
SHOTS = "design/site-media/shots.json"
GALLERY_AFTER = "tools"  # the section the pictures and videos follow (#757)
from tool_facts import REPOSITORY as REPO  # noqa: E402  the one owner of the name (#659)
REPO_URL = readme_figures.REPO_URL
SITE_URL = "https://inktools.martonpaulo.com/"
PAGES = ("site/index.html", "site/privacy/index.html", "site/404.html")
CSS = "site/styles/site.css"  # Ink Tools' own sheet, after the library's
LIBRARY_CSS = "site/styles/main.css"
NEW_TAB = '<span class="visually-hidden"> (opens in a new tab)</span>'  # as the library's nameNewTabs writes it
MIN_WORDS = 4  # a shorter run, such as «Download» or «Version 0.1.0», is a label, not a sentence
PACKS = "docs/packs.json"
PACKS_TAG = "packs-"  # the packs workflow's releases (#802), never a tool's Download
PACKS_INDEX = "index.json"
MEGABYTE = 1000 * 1000  # a pack's size on the page, in decimal megabytes as a download shows it
CATALOG = "site/packs/catalog.json"
# A tool card's height in pixels, measured on the page (#989): `balanced` compares columns with it.
CARD_MEASURES = (38, 44, 50, 58)  # characters in a line of a card, from an 860 px window to a 1440 px one
CARD_LINE = 28
CARD_FRAME = 4 * CARD_LINE  # the padding, the header and the space under the card
CARD_ITEM_GAP = 4
CARD_COMING = 46  # the «Coming» subheading
MAX_COLUMNS = 3  # a flow's widest column count, on a desktop; the stylesheet narrows it on a tablet and a phone
INSTALL_HEADING = re.compile(r"^## (Install .+)$", re.M)
STEP_HEADING = re.compile(r"^## ((?:Install|Update|Remove) .+)$", re.M)
SUBTITLE = "hero-summary"  # the line under a page's title
BOLD = r"\*\*[^*]+\*\*"
STABLE = re.compile(r"-v(\d+\.\d+\.\d+)$")
BETA = re.compile(r"-v(\d+\.\d+\.\d+-beta\.\d+)$")
RELEASE_FILES = (".snplg", ".apk", ".zip")  # a plugin, an Android app, a computer's archive (#445)
EXTERNAL = 'target="_blank" rel="noopener"'


def start_marker(name):
    return f"<!-- site-{name}:start: written by scripts/site_figures.py -->"


def end_marker(name):
    return f"<!-- site-{name}:end -->"


def esc(text):
    return html.escape(text, quote=True)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def inline(text, base=""):
    """Inline Markdown as page HTML: `code`, **bold** (a tablet interface name, #443) and [text](url); a
    path relative to `base`, the folder of the Markdown file it comes from, links to GitHub; a link to
    this site's home page stays on the page."""
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", esc(text))
    out = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", out)
    out = out.replace(" › ", "&nbsp;› ")  # a menu path wraps after its «›», never before it

    def link(match):
        label, url = match.group(1), html.unescape(match.group(2))
        if url.startswith(SITE_URL + "#"):
            return f'<a href="{esc(url.removeprefix(SITE_URL))}">{label}</a>'
        if not url.startswith("https://"):
            url = f"{REPO_URL}/blob/main/{posixpath.normpath(posixpath.join(base, url.split('#')[0]))}" + (
                "#" + url.split("#", 1)[1] if "#" in url else "")
        return f'<a href="{esc(url)}" {EXTERNAL}>{label}</a>'

    return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, out)


# ---------------------------------------------------------------- releases


def pick_releases(releases, prefixes, former=None):
    """{prefix: row} for each prefix with a release: the newest stable one, else the newest beta, with
    its first release file. `releases` is the REST list, newest first; drafts and dev builds never count.
    `former` maps a renamed tool's prefix to its earlier one, whose newest release stands for the tool
    until the first under the new name (#931)."""
    chosen = {}
    for prefix in prefixes:
        best = {}
        for rel in releases:
            tag = rel["tag_name"]
            if rel.get("draft") or not tag.startswith(f"{prefix}-v"):
                continue
            files = [a["name"] for a in rel.get("assets", []) if a["name"].endswith(RELEASE_FILES)]
            stable, beta = STABLE.search(tag), BETA.search(tag)
            kind = "stable" if stable and not rel.get("prerelease") else "beta" if beta else None
            if files and kind and kind not in best:
                best[kind] = {"tag": tag, "version": (stable or beta).group(1), "file": files[0],
                              "stable": kind == "stable"}
        if best:
            chosen[prefix] = best.get("stable") or best["beta"]
        elif prefix in (former or {}):
            row = pick_releases(releases, [former[prefix]]).get(former[prefix])
            if row:
                chosen[prefix] = row
    return chosen


prefix_of = readme_figures.prefix_of


def fetch(root):
    """Write docs/releases.json from the GitHub REST API, through the gh command line.

    validate-site.yml runs it in the deploy's staging step, on each deploy and weekly, as windowhop's
    deploy.yml does (#443); a fetch commit only refreshes the counts the committed page shows."""
    out = subprocess.run(["gh", "api", "--paginate", "--slurp", f"repos/{REPO}/releases?per_page=100"],
                         capture_output=True, text=True, check=True).stdout
    releases = [rel for page in json.loads(out) for rel in page]
    releases.sort(key=lambda rel: rel.get("published_at") or "", reverse=True)
    data = json.loads((root / "docs/tools.json").read_text(encoding="utf-8"))
    prefixes = sorted({p for p in map(prefix_of, data["tools"]) if p})
    body = {"about": "Written by scripts/site_figures.py fetch from the GitHub releases (#437): for each "
                     "release prefix of docs/tools.json, the newest stable release, else the newest beta, "
                     "and its file. The home page's Download buttons link these files.",
            "releases": pick_releases(releases, prefixes, readme_figures.former_prefixes(data["tools"]))}
    (root / RELEASES).write_text(json.dumps(body, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tag = newest_packs(releases)
    index = json.loads(subprocess.run(["gh", "release", "download", tag, "--repo", REPO, "--pattern", PACKS_INDEX,
                                       "--output", "-"], capture_output=True, text=True, check=True).stdout) if tag else None
    write_packs(root, tag, index)


def newest_packs(releases):
    """The tag of the newest published packs release that holds its index, or None before the first."""
    for rel in releases:
        if not rel.get("draft") and rel["tag_name"].startswith(PACKS_TAG) and \
                any(a["name"] == PACKS_INDEX for a in rel.get("assets", [])):
            return rel["tag_name"]
    return None


def write_packs(root, tag, index):
    """docs/packs.json: each pack of the release's index with its download URL; an empty list before
    the first packs release, so the page shows no packs section and the catalog offers no pack."""
    packs = [{"language": p["language"], "name": p["name"], "version": p["version"], "size": p["bytes"],
              "sha256": p["sha256"], "licences": p["licences"],
              "url": f"{REPO_URL}/releases/download/{tag}/{p['file']}"}
             for p in (index or {}).get("packs", [])]
    body = {"about": "Written by scripts/site_figures.py fetch from the newest packs-<version> release's "
                     "index.json (#802): the home page's Language packs section and site/packs/catalog.json, "
                     "the tablet's remote catalog (#503), list these.",
            "tag": tag, "packs": sorted(packs, key=lambda p: p["name"])}
    (root / PACKS).write_text(json.dumps(body, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def catalog(packs):
    """site/packs/catalog.json, the remote catalog pack-store's parseRemoteCatalog reads (#503, #802)."""
    rows = [{"language": p["language"], "version": p["version"], "size": p["size"], "sha256": p["sha256"],
             "licence": ", ".join(p["licences"]), "url": p["url"]} for p in packs]
    return json.dumps({"packs": rows}, indent=1, ensure_ascii=False) + "\n"


# ---------------------------------------------------------------- blocks


def flow_class(count, extra):
    """The classes of a list of `count` boxes in balanced columns (#687): `flow`, and `flow-N` when it
    holds fewer boxes than MAX_COLUMNS, so it shows only as many columns as it has boxes."""
    return " ".join([extra, "flow"] + ([f"flow-{count}"] if count < MAX_COLUMNS else []))


COMING_SOON = "Coming soon"


def version_link(view):
    """The version in the meta line of a readme_figures.ToolView, linked to its release notes; empty with no
    release."""
    if not view.version:
        return ""
    return f'<a class="version" href="{esc(view.version_url)}" {EXTERNAL}>{esc(view.version)}</a>'


def download_button(view):
    """The Download link that says its status, from readme_figures.STATUSES: «Download» green for Stable,
    «Download Beta» yellow for Beta; the tool's name and full version complete its accessible name and title."""
    status, label = readme_figures.STATUSES[view.status], f"{view.name} {view.full_version}"
    return (f'<a class="button download {status.tint}" href="{esc(view.download)}" title="{esc(label)}" {EXTERNAL}>'
            f'{status.download}<span class="visually-hidden"> {esc(label)}</span></a>')


def download(view, section):
    """The action at the right of a card's header (#688, #781, #787): the Download button of the tool's
    status for a tool with a release, its full version in the link's name; «Coming soon» for a tool of
    people who use the tablet with none; the source for a developer tool that ships as source; and
    nothing else, so no empty gap."""
    if view.download:
        return [download_button(view)]
    if section == "tools":
        return [f'<span class="chip">{COMING_SOON}</span>']
    if view.kind_url and not view.kind_url.startswith("http"):
        return [f'<a class="button secondary" href="{esc(REPO_URL)}/tree/main/{esc(view.kind_url)}" {EXTERNAL}>View source<span class="visually-hidden"> of {esc(view.name)}</span></a>']
    return []


def feature_items(features):
    """One feature per line, its name in bold and its description after it."""
    return "".join(f"<li><strong>{esc(f['name'])}</strong>: {inline(f['text'])}</li>" for f in features)


def features_block(view):
    """The tool's features, always shown (#781): the available ones first, then a grey «Coming» subheading
    with the planned and in-progress ones, as the README lists them. When every feature is coming, the list
    stands grey with no subheading: the «Coming soon» box already says it (#787)."""
    out = [f'      <ul class="features">{feature_items(view.features)}</ul>'] if view.features else []
    if view.coming:
        out += ['      <h4 class="coming-title">Coming</h4>'] if view.features else []
        out.append(f'      <ul class="features coming">{feature_items(view.coming)}</ul>')
    return out


def slug(name):
    """A tool name as an address: «Ink Pages» is `ink-pages`."""
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def card(tool, releases, classes="card", broken=None):
    """One tool's card, from the readme_figures.ToolView the README row also reads (#816): the icon, name,
    the kind and version under it, the action that carries the status, with no status pill (owner, #787),
    and the features; `broken` is its (reason, issue number) when it fails now (#436)."""
    view = readme_figures.tool_view(tool, releases)
    version = version_link(view)
    meta = [f'<span class="kind">{view.kind[0].upper() + view.kind[1:]}</span>'] + ([version] if version else [])
    action = download(view, tool["section"])
    # An address of its own for each card: /ink-pages/ opens its card (#931).
    out = [f'    <li class="{classes}" id="{slug(tool["name"])}">',
           '      <div class="tool-head">',
           f'        <img src="/{icon_path(tool)}" width="48" height="48" alt="">',
           '        <div class="tool-title">',
           f"          <h3>{esc(view.name)}</h3>",
           '          <p class="tool-meta">' + "".join(meta) + "</p>",
           "        </div>"]
    if action:
        out += ['        <div class="tool-action">' + "".join(action) + "</div>"]
    out.append("      </div>")
    if broken:
        reason, number = broken
        out.append(f'      <p class="tool-note">{esc(reason)} (<a href="{readme_figures.ISSUES}{number}" {EXTERNAL}>#{number}</a>)</p>')
    return out + features_block(view) + ["    </li>"]


def card_height(view, measure):
    """The height of a tool's card whose lines hold `measure` characters."""
    height = CARD_FRAME + (CARD_COMING if view.features and view.coming else 0)
    for features in filter(None, (view.features, view.coming)):
        lines = [len(textwrap.wrap(f"{f['name']}: {f['text']}", measure)) for f in features]
        height += sum(lines) * CARD_LINE + (len(lines) - 1) * CARD_ITEM_GAP
    return height


def column_gap(left, right):
    """The largest empty space, over CARD_MEASURES, under the shorter of two columns of card heights."""
    return max(abs(sum(a) - sum(b)) for a, b in zip(zip(*left), zip(*right)))


def balanced(tools, releases):
    """The tools in the order that fills two columns evenly (#989): the stylesheet's columns take the cards
    in page order, so the left column's come first. The first tool stays first, each column keeps the
    record's order, and of two equal splits the first one wins, so the same data gives the same page.
    shortcut: it tries every split, 2^(n-1); past about 16 cards in one section use a partition algorithm."""
    if not tools[1:]:
        return tools
    views = [readme_figures.tool_view(t, releases) for t in tools]
    heights = [[card_height(view, measure) for measure in CARD_MEASURES] for view in views]
    splits = []
    for mask in range(1, 2 ** (len(tools) - 1)):  # a bit puts a later tool in the right column
        right = [i for i in range(1, len(tools)) if mask >> (len(tools) - 1 - i) & 1]
        left = [i for i in range(len(tools)) if i not in right]
        splits.append((column_gap([heights[i] for i in left], [heights[i] for i in right]), left + right))
    return [tools[i] for i in min(splits)[1]]


def section_head(name, title_html):
    """The opening lines every generated section shares: the section and its heading."""
    return [f'<section class="section" id="{name}" aria-labelledby="{name}-title">',
            f'  <h2 id="{name}-title">{title_html}</h2>']


def gallery(media):
    """The section of the tools' pictures and videos, whose figures site_media.py writes (#757)."""
    note, body = media
    return ["", *section_head("gallery", esc("See the tools at work")),
            '  <div class="gallery">', f"    <!-- media:gallery: {note} -->", *("    " + line for line in body),
            "    <!-- /media:gallery -->", "  </div>", "</section>"]


def tools_block(data, releases, media, broken=None):
    """The tool cards of each section; `broken` is readme_figures.broken_tools's map (#436)."""
    broken = broken or {}
    out = []
    for section in data["sections"]:
        out += ([""] if out else []) + section_head(section["id"], esc(section["title"]))
        if section["intro"]:
            out.append(f'  <p class="lead">{inline(section["intro"])}</p>')
        tools = [t for t in data["tools"] if t["section"] == section["id"]]
        out.append('  <ul class="tools">')
        for tool in balanced(tools, releases):
            out += card(tool, releases, "card tool", broken.get(tool["name"]))
        out += ["  </ul>", "</section>"]
        if section["id"] == GALLERY_AFTER:
            out += gallery(media)
    return out


def markdown_steps(text, source):
    """One install section's Markdown as HTML: paragraphs and one numbered list, nothing else."""
    out, items, para = [], [], []
    for line in text.strip().splitlines() + [""]:
        step = re.match(r"^\d+\. (.*)$", line)
        if step:
            items.append(step.group(1))
        elif line.startswith("   ") and items:
            items[-1] += " " + line.strip()
        elif line.strip():
            if line.startswith(("#", "|", "-", "*", ">", "```")):
                raise SystemExit(f"{source}: the page reads only paragraphs and numbered steps: {line!r}")
            para.append(line.strip())
        else:
            if para:
                out.append(f"<p>{inline(' '.join(para), 'docs')}</p>")
                para = []
    if items:
        out.append("<ol class=\"steps\">" + "".join(f"<li>{inline(i, 'docs')}</li>" for i in items) + "</ol>")
    return out


def md_sections(text, heading):
    """[(title, body)] for every `## ` section of a Markdown text whose heading `heading` matches."""
    out = []
    for head in heading.finditer(text):
        rest = text[head.end():]
        nxt = re.search(r"^## ", rest, re.M)
        out.append((head.group(1), rest[:nxt.start()] if nxt else rest))
    return out


def install_block(text):
    """Every `## Install ...` section of docs/install.md, in its order, plugin first."""
    heads = md_sections(text, INSTALL_HEADING)
    if not heads or not heads[0][0].lower().endswith("plugin"):
        raise SystemExit("docs/install.md: the first «## Install ...» section must be the plugin's")
    out = [f'<div class="{flow_class(len(heads), "install-grid")}">']
    for title, body in heads:
        out += ['  <article class="install">', f"    <h3>{esc(title)}</h3>"]
        out += ["    " + line for line in markdown_steps(body, "docs/install.md")]
        out.append("  </article>")
    return out + ["</div>"]


def packs_block(packs):
    """The Language packs section (#802), one line per pack with its size and licences; nothing
    before the first packs release."""
    if not packs:
        return []
    notice = f"{REPO_URL}/blob/main/NOTICE.md"
    out = [*section_head("packs", "Puzzles language packs"),
           f'  <p class="lead">Each pack gives Puzzles the words and clues of one language. Their sources are in '
           f'<a href="{esc(notice)}" {EXTERNAL}>the notice</a>.</p>', '  <ul class="credits">']
    out += [f'    <li><a href="{esc(p["url"])}" {EXTERNAL}>{esc(p["name"])}</a>: {p["size"] / MEGABYTE:.2f} MB, '
            f'{" and ".join(f"<code>{esc(licence)}</code>" for licence in p["licences"])}.</li>' for p in packs]
    return out + ["  </ul>", "</section>"]


def credits_block(credits):
    lines = {}
    for group in credits["groups"]:
        for row in group["rows"]:
            lines.setdefault(row["url"], []).append(row["text"])
    out = [f"<p>{inline(credits['intro'])}</p>", '<ul class="credits">']
    out += [f'  <li><a href="{esc(url)}" {EXTERNAL}>{esc(readme_figures.repository_name(url))}</a>: '
            f"{inline(' and '.join(texts))}.</li>" for url, texts in lines.items()]
    # The licence is said once, in the footer of every page (#439).
    return out + ["</ul>", f"<p>{inline(credits['closing'])}</p>"]


def media_blocks(page):
    """(writer note, body lines) of the media:gallery block: the figures site_media.py wrote in the
    tools fragment, or an empty body for it to fill."""
    pattern = re.compile(r"^(?P<indent>[ \t]*)<!-- media:gallery: (?P<note>.*?) -->\n(?P<body>.*?)^[ \t]*<!-- /media:gallery -->$", re.M | re.S)
    match = pattern.search(page)
    if not match:
        return (f"written by scripts/site_media.py from {SHOTS}", [])
    # each line without the marker's indent, which the section writes again
    return (match["note"], [line.removeprefix(match["indent"]) for line in match["body"].splitlines()])


def replace(text, name, lines, source):
    """`text` with `lines` between the block's marker comments, at their indent."""
    pattern = re.compile(rf"^([ \t]*){re.escape(start_marker(name))}\n.*?^[ \t]*{re.escape(end_marker(name))}$", re.M | re.S)
    found = pattern.search(text)
    if not found:
        raise SystemExit(f"{source}: no {start_marker(name)} ... {end_marker(name)} markers")
    body = "\n".join(found[1] + line for line in (start_marker(name), *lines, end_marker(name)))
    return text[:found.start()] + body + text[found.end():]


def fragment(name):
    return f"{FRAGMENTS}/{name}.html"


def generate(root):
    """{path: text} of the four fragments, as a fresh generation would write them."""
    def text(path):
        return (root / path).read_text(encoding="utf-8")
    data = json.loads(text("docs/tools.json"))
    releases = json.loads(text(RELEASES))["releases"]
    broken = readme_figures.broken_tools(data["tools"], json.loads(text(readme_figures.FACTS)), readme_figures.load_off(root))
    tools = tools_block(data, releases, media_blocks(text(fragment("tools"))), broken)
    packs = packs_block(json.loads(text(PACKS))["packs"])
    install, credits = fragment("install"), fragment("credits")
    return {fragment("tools"): "\n".join(tools) + "\n",
            fragment("packs"): "\n".join(packs) + "\n" if packs else "",
            install: replace(text(install), "install", install_block(text("docs/install.md")), install),
            credits: replace(text(credits), "credits", credits_block(data["credits"]), credits)}


# ---------------------------------------------------------------- the built page

LINK = re.compile(r'(<a\b[^>]*\btarget="_blank"[^>]*>)(.*?)</a>', re.S)


def as_built(text):
    """A fragment as the library writes it inside <main>: four spaces in, and each link that opens a new
    tab says so (site.mjs's `ind` and `nameNewTabs`). refresh and stale_problems compare it with the page
    the library wrote, so a change of the library shows at the next build."""
    text = LINK.sub(lambda m: m[0] if "new tab" in m[0].lower() else f"{m[1]}{m[2]}{NEW_TAB}</a>", text.rstrip("\n"))
    return "\n".join("    " + line if line else "" for line in text.split("\n"))


def refresh(root):
    """The built home page with its refresh blocks written again from the data (#988, workbench#3144)."""
    page, fresh = (root / PAGE).read_text(encoding="utf-8"), generate(root)
    for name in REFRESHED:
        start, end = f"    <!-- refresh:{name}:start -->\n", f"    <!-- refresh:{name}:end -->"
        if page.count(start) != 1 or page.count(end) != 1:
            raise SystemExit(f"{PAGE}: needs one refresh block {name}; build it with the site library's site.mjs")
        head, rest = page.split(start)
        page = head + start + as_built(fresh[fragment(name)]) + "\n" + end + rest.split(end)[1]
    return page


def stale_problems(root):
    """A page of site/ that does not hold a fragment of its source as it is: site/ was not rebuilt."""
    problems = []
    for page in json.loads((root / SITE_JSON).read_text(encoding="utf-8"))["pages"]:
        built = (root / "site" / page["path"]).read_text(encoding="utf-8")
        for section in page["sections"]:
            if section["type"] == "fragment":
                source = fragment(section["name"])
                if as_built((root / source).read_text(encoding="utf-8")) not in built:
                    problems.append(f"site/{page['path']}: differs from {source}; rebuild site/ with the site library's site.mjs build")
    return problems


def icon_path(tool):
    """The tool's page icon, named as its README icon is: scripts/icons.py writes it (#439)."""
    return f"icons/{Path(tool['icon']).stem}.svg"


def icon_problems(root, data):
    return [f"site/{icon_path(t)}: {t['name']} has no page icon; run python3 scripts/icons.py"
            for t in data["tools"] if not (root / "site" / icon_path(t)).is_file()]


# ---------------------------------------------------------------- page checks (#439)

BLOCK_TAGS = {"p", "li", "h1", "h2", "h3", "h4", "figcaption", "td", "th", "dt", "dd", "div", "section", "header", "footer", "ul", "ol"}
SKIPPED = {"head", "header", "nav", "script", "style"}  # the site header is navigation
VOID = {"br", "hr", "img", "input", "link", "meta", "source"}
BANDS = {"hero", "section", "page-hero", "page-body"}  # each pads itself to --edge


class Reader(HTMLParser):
    """A page's visible text, one block per line, and its link targets, outside <head>, the site header, <nav>
    and scripts; and the class of each direct child of <main>."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text, self.links, self.skip, self.bands, self.open = [], [], 0, [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if self.open == ["main"]:
            self.bands.append(attrs.get("class") or "")
        if tag == "main" or self.open and tag not in VOID:
            self.open.append(tag)
        if tag in SKIPPED:
            self.skip += 1
        if self.skip:
            return
        if tag in BLOCK_TAGS:
            self.text.append("\n")
        if tag == "a" and attrs.get("href"):
            self.links.append(attrs["href"])

    def handle_startendtag(self, tag, attrs):  # an SVG shape: it opens nothing
        pass

    def handle_endtag(self, tag):
        if self.open and tag not in VOID:
            self.open.pop()
        if tag in SKIPPED:
            self.skip -= 1
        elif tag in BLOCK_TAGS and not self.skip:
            self.text.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.text.append(data)


def sentences(text):
    for block in text.split("\n"):
        for sentence in re.split(r"(?<=[.!?])\s+", " ".join(block.split())):
            if len(sentence.split()) >= MIN_WORDS:
                yield sentence


def repetition_problems(name, page):
    """A sentence or a link target that a page says twice outside its navigation."""
    reader = Reader()
    reader.feed(page.replace(NEW_TAB, ""))  # said once per link by the library, never a fact
    seen, problems = set(), []
    for kind, items in (("sentence", sentences("".join(reader.text))), ("link target", reader.links)):
        for item in items:
            if (kind, item) in seen:
                problems.append(f"{name}: the {kind} «{item}» appears twice; say it once")
            seen.add((kind, item))
    return problems


def section_problems(name, page):
    """A block of <main> that is no band with the page's edge."""
    reader = Reader()
    reader.feed(page)
    return [f"{name}: a block of <main> with class «{classes}»: each one is a band of the page's width ({', '.join(sorted(BANDS))})"
            for classes in reader.bands if not BANDS & set(classes.split())]


WIDTH = re.compile(r"(?:^|;|\{)\s*(max-width|max-inline-size|width|inline-size)\s*:\s*([^;}]+)")
RULE = re.compile(r"([^{}]+)\{([^{}]*)\}")
SMALL_LENGTH = re.compile(r"^-?[\d.]+(px|em)$|^100%$")  # an icon, a dot, a hidden label, a full-width picture


def width_problems(css):
    """A width declaration the layout does not own (#439): the page's width is the padding `--edge`, set
    once in :root; no text takes a width cap of its own (#444): no `max-width` or `max-inline-size` at all,
    and no length in `ch`; any other width is a small fixed size or 100%."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    problems = []
    for selectors, body in RULE.findall(css):
        selectors = [" ".join(sel.split()) for sel in re.split(r",(?![^()]*\))", selectors)]  # not a comma inside :not(...)
        if selectors[0].startswith("@"):
            continue
        for prop, value in WIDTH.findall(body):
            value = value.strip()
            if value == "auto" or prop in ("width", "inline-size") and SMALL_LENGTH.match(value) and not value.endswith("ch"):
                continue
            problems.append(f"{CSS}: {', '.join(selectors)} {{ {prop}: {value} }}: only --edge sets the page's width; "
                            "text never takes a width cap (#444)")
    if len(re.findall(r"--edge\s*:", css)) != 1:
        problems.append(f"{CSS}: --edge, the one width of the page, is set once, in :root (#439)")
    if not re.search(r"\.page-body\s*\{[^}]*padding:\s*0 var\(--edge\)", css):
        problems.append(f"{CSS}: .page-body {{ padding: 0 var(--edge) }}: an inner page's text shares the header's edge (#439)")
    return problems


def gutter_problems(css):
    """No `html` rule reserving the scrollbar's space, so a short page and a long page would not share
    one content left edge (martonpaulo/workbench#2124, #443)."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    if any(re.search(r"scrollbar-gutter\s*:\s*stable", body)
           for selectors, body in RULE.findall(css) if selectors.strip() in ("html", ":root")):
        return []
    return [f"{LIBRARY_CSS}: no html {{ scrollbar-gutter: stable }}: the page reserves the scrollbar's space "
            "(martonpaulo/workbench#2124)"]


def arrow_problems(css):
    """An external-link symbol the link's underline reaches (#456) or that wraps alone: the `::after` that
    draws it is not an inline box with a zero-width joiner and the symbol in its left padding."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    for selectors, body in RULE.findall(css):
        if "::after" in selectors and "clip-path" in body:
            if (re.search(r"(?:^|;|\{)\s*content\s*:\s*\"\\200d\"", body)
                    and re.search(r"(?:^|;|\{)\s*padding-left\s*:", body)
                    and not re.search(r"(?:^|;|\{)\s*display\s*:", body)):
                return []
            return [f"{CSS}: {' '.join(selectors.split())} {{ content: \"\\200d\"; padding-left }}, with no display: "
                    "the external-link symbol is never underlined (#456) and never wraps alone"]
    return [f"{CSS}: no ::after rule draws the external-link symbol (clip-path)"]


VERSION_RULES = {".version": "text-decoration: none", "a.version::after": "visibility: hidden",
                 "a.version:hover, a.version:focus-visible": "text-decoration: underline",
                 "a.version:hover::after, a.version:focus-visible::after": "visibility: visible"}


def version_problems(css):
    """#758 (owner D183 A): the version under a Download button is grey text with no underline and no
    arrow at rest; its release-notes link shows its underline and arrow only on hover or keyboard focus."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    rules = {" ".join(selectors.split()): " ".join(body.split()) for selectors, body in RULE.findall(css)}
    return [f"{CSS}: {selector} {{ {declaration} }}: the version reads as quiet text until hover or focus (#758)"
            for selector, declaration in VERSION_RULES.items() if declaration not in rules.get(selector, "")]


def subtitle_problems(name, page):
    """A `.hero-summary` that is not the one paragraph directly under the page's `<h1>` (owner, on #444)."""
    count = len(re.findall(rf'class="[^"]*\b{SUBTITLE}\b', page))
    placed = len(re.findall(rf'</h1>\s*<p class="{SUBTITLE}">', page))
    if count > 1 or count != placed:
        return [f"{name}: .{SUBTITLE} marks only the one <p> directly under the page's <h1>, found {count}"]
    return []


def install_problems(text, source="docs/install.md"):
    """A tablet interface name the install guide writes without bold (#443): each item of a «›» path,
    and the button after «tap», in every Install, Update and Remove section."""
    problems = []
    for title, body in md_sections(text, STEP_HEADING):
        for line in body.splitlines():
            for path in re.findall(r"[^,.;:()]*›[^,.;:()]*", line):
                parts = [part.strip() for part in path.split("›")]
                # The first item ends its part, the last starts its part, every other is the whole part.
                checks = [(parts[0], BOLD + "$")] + [(part, f"^{BOLD}$") for part in parts[1:-1]] + [(parts[-1], "^" + BOLD)]
                for part, pattern in checks:
                    if not re.search(pattern, part):
                        problems.append(f"{source}: «{part}» in «{title}» names a tablet menu item: write it **bold**")
            for word in re.findall(r"\btap ([A-Z]\w*)", line):
                problems.append(f"{source}: «tap {word}» in «{title}»: write the button **bold**")
    return problems


def box_problems(css):
    """A box whose title sits lower than its padding (#443), and a box stretched to its neighbour (#687):
    `.card` and `.install` share one `padding`, no rule gives a section heading a top margin, `.flow`
    is multi-column (`columns`), never a grid, each box in it stays whole, and each `flow-N` sets N columns."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    problems, paddings = [], {}
    for selectors, body in RULE.findall(css):
        names = [" ".join(sel.split()) for sel in re.split(r",(?![^()]*\))", selectors)]
        for sel in names:
            margin = re.search(r"(?:^|;|\{)\s*margin(-top|-block|-block-start)?\s*:\s*([^;}]+)", body)
            if re.search(r"\bh[1-6]$", sel) and re.match(r"^\.(section|card|install)\b", sel) and margin:
                top = margin.group(2).split()[0]
                if top not in ("0", "auto"):
                    problems.append(f"{CSS}: {sel} {{ margin: {margin.group(2).strip()} }}: a heading in a section "
                                    "or a box takes no top margin, so a card's title sits at its padding")
            if sel in (".card", ".install"):
                pad = re.search(r"(?:^|;|\{)\s*padding\s*:\s*([^;}]+)", body)
                if pad:
                    paddings[sel] = pad.group(1).strip()
    if len(set(paddings.values())) != 1 or len(paddings) != 2 or len(paddings[".card"].split()) != 1:
        problems.append(f"{CSS}: .card and .install share one even padding (one value), found {paddings}")
    flow = [body for selectors, body in RULE.findall(css) if selectors.strip() == ".flow"]
    if not flow or not any(re.search(r"(?:^|;|\{)\s*columns\s*:", body) for body in flow):
        problems.append(f"{CSS}: .flow {{ columns: ... }}: cards and install boxes flow in balanced columns (#687)")
    if any(re.search(r"display\s*:\s*(inline-)?grid", body) for body in flow):
        problems.append(f"{CSS}: .flow is never a grid, whose rows stretch a box to its neighbour (#687)")
    if not re.search(r"\.flow\s*>\s*\*\s*\{[^}]*break-inside:\s*avoid", css):
        problems.append(f"{CSS}: .flow > * {{ break-inside: avoid }}: a box never splits across columns (#687)")
    for count in range(1, MAX_COLUMNS):
        if not re.search(rf"\.flow-{count}\s*\{{[^}}]*columns:\s*{count}\b", css):
            problems.append(f"{CSS}: no rule gives .flow-{count} {count} column{'s' if count > 1 else ''}")
    return problems


SHIP = re.compile(r"\bship(s|ped|ping|ment)?\b", re.I)
DEVELOPER_TERMS = re.compile(r"\binkctl\b|\bfirmware watch\b", re.I)
DEVELOPER_SECTION = re.compile(r'<section class="section" id="developer".*?</section>', re.S)


def copy_problems(name, page):
    """Jargon on the home page (#691): «ship» in any form anywhere, and a developer term (inkctl, the
    Firmware watch) outside the Developer tools section. An icon's file name is not copy."""
    reader = Reader()
    reader.feed(page)
    text = " ".join("".join(reader.text).split())
    problems = [f"{name}: «{word}»: say «release», «come out» or «is in beta», never «ship» (#691)"
                for word in sorted({m.group(0) for m in SHIP.finditer(text)})]
    user = Reader()
    user.feed(DEVELOPER_SECTION.sub("", page))
    for word in sorted({m.group(0) for m in DEVELOPER_TERMS.finditer(" ".join("".join(user.text).split()))}):
        problems.append(f"{name}: «{word}» outside the Developer tools section: name it there only (#691)")
    return problems


DOWNLOAD_LINK = re.compile(r'<a class="button download (\w+)"[^>]*>([^<]*)<')
PILL = re.compile(r'class="[^"]*\b(?:badge|status-[a-z-]+)\b')


def status_problems(name, page):
    """The action carries the status (owner, #787): no status pill on the page, and each Download button
    says its status in the word readme_figures.STATUSES gives its tint."""
    words = {row.tint: row.download for row in readme_figures.STATUSES.values() if row.tint}
    problems = [f"{name}: a status pill; the Download button or the «Coming soon» box carries the status (#787)"
                for _ in PILL.finditer(page)][:1]
    problems += [f"{name}: a {tint} Download button reads «{text}», not «{words.get(tint)}» (#787)"
                 for tint, text in DOWNLOAD_LINK.findall(page) if words.get(tint) != text]
    return problems


def page_problems(root):
    css = (root / CSS).read_text(encoding="utf-8")
    problems = width_problems(css) + box_problems(css) + gutter_problems((root / LIBRARY_CSS).read_text(encoding="utf-8")) + arrow_problems(css) + version_problems(css)
    problems += install_problems((root / "docs/install.md").read_text(encoding="utf-8"))
    problems += copy_problems(PAGE, (root / PAGE).read_text(encoding="utf-8"))
    problems += status_problems(PAGE, (root / PAGE).read_text(encoding="utf-8"))
    for name in PAGES:
        page = (root / name).read_text(encoding="utf-8")
        problems += section_problems(name, page) + repetition_problems(name, page) + subtitle_problems(name, page)
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", nargs="?", choices=["fetch"])
    parser.add_argument("--root", default=".")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    root = Path(args.root)
    if args.command == "fetch":
        fetch(root)
        return 0
    data = json.loads((root / "docs/tools.json").read_text(encoding="utf-8"))
    written = {**({PAGE: refresh(root)} if args.refresh else generate(root)),
               CATALOG: catalog(json.loads((root / PACKS).read_text(encoding="utf-8"))["packs"])}
    problems = []
    if args.check:
        problems = icon_problems(root, data) + page_problems(root) + stale_problems(root)
        for name, body in written.items():
            path = root / name
            if not path.is_file() or path.read_text(encoding="utf-8") != body:
                problems.append(f"{name}: differs from a fresh generation; run python3 scripts/site_figures.py, then rebuild site/")
    else:
        for name, body in written.items():
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_text(body, encoding="utf-8")
    for line in problems:
        print(line)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
