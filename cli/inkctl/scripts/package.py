#!/usr/bin/env python3
"""Stage the inkctl package (#982): `package.py stage DIR` writes a folder that `pip wheel DIR` or
`python -m build DIR` builds. It copies, and never moves, the one source of each file:

- src/inkctl as inkctl/__init__.py, and pyproject.toml and LICENSE as they are;
- every repository file of PACKAGED_FILES in src/inkctl to inkctl/data/<its repository path>;
- README.md, with each relative link and picture made absolute, so the PyPI page shows them.

`package.py version` prints the version src/inkctl declares, for the release workflow's tag check.
"""

import ast
import posixpath
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
REPOSITORY = HERE.parents[1]
SOURCE = HERE / "src/inkctl"
BLOB = "https://github.com/martonpaulo/ink-tools/blob/main/"
RAW = "https://raw.githubusercontent.com/martonpaulo/ink-tools/main/"
FOLDER = "cli/inkctl"  # the README's folder in the repository, which its relative links start from
# A Markdown link or picture whose target has no scheme and is no anchor of the page itself.
LINK = re.compile(r"(!?)\[([^\]]*)\]\((?![a-z][a-z0-9+.-]*:|#)([^)\s]+)\)")


def source_value(name: str):
    """A literal assigned at the top of src/inkctl, read without running it."""
    for node in ast.parse(SOURCE.read_text()).body:
        if isinstance(node, ast.Assign) and any(getattr(target, "id", None) == name for target in node.targets):
            return ast.literal_eval(node.value)
    raise SystemExit(f"package.py: src/inkctl assigns no {name}")


def absolute_links(text: str) -> str:
    def absolute(match: re.Match) -> str:
        picture, label, target = match.groups()
        path, anchor, fragment = target.partition("#")
        address = (RAW if picture else BLOB) + posixpath.normpath(posixpath.join(FOLDER, path))
        return f"{picture}[{label}]({address}{anchor}{fragment})"
    return LINK.sub(absolute, text)


def stage(folder: Path) -> None:
    if folder.exists() and any(folder.iterdir()):
        raise SystemExit(f"package.py: {folder} is not empty; stage into a new folder")
    package = folder / "inkctl"
    package.mkdir(parents=True)
    shutil.copyfile(SOURCE, package / "__init__.py")
    for name in ("pyproject.toml", "LICENSE"):
        shutil.copyfile(HERE / name, folder / name)
    (folder / "README.md").write_text(absolute_links((HERE / "README.md").read_text()))
    for path in source_value("PACKAGED_FILES"):
        target = package / "data" / path
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPOSITORY / path, target)


def main(argv: list[str]) -> int:
    if argv[:1] == ["version"] and len(argv) == 1:
        print(source_value("__version__"))
        return 0
    if argv[:1] == ["stage"] and len(argv) == 2:
        stage(Path(argv[1]))
        return 0
    print("usage: package.py stage DIR | version", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
