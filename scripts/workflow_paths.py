#!/usr/bin/env python3
"""Keep each validate workflow's `paths` equal to the `gates.json` rules of its gate (#301).

    workflow_paths.py [--root DIR]

CI runs path-filtered workflows, one `validate-<gate>.yml` per subproject, while the selector
(`scripts/gates.py`) reads `gates.json`. Both are written by hand, so they drift: a folder one names
and the other misses runs a gate locally that CI never runs, or the reverse. For each workflow whose
gate is in `gates.json`, two things must hold:

- `missing`: every rule path that selects the gate is covered by one of the workflow's push `paths`;
- `extra`: every workflow path reaches a rule that selects the gate.

Rule paths follow `gates.py` (`dir/` a folder, a `*` glob, else one file); workflow paths follow
GitHub's filter globs (`dir/**` a folder, `*` within one folder). A rule `dir/` is covered by
`dir/**` or by a wider `parent/**`; a glob or file rule by the same text, by a `parent/**` it lies
under, or, for a file, by any workflow glob that matches it. A gate with no `validate-*.yml` (such as
`dry` or `case`) is skipped and listed on one `skip` line; a workflow with no gate fails. Each
shared package a plugin's `tsconfig.json` names must select that plugin's gate, and each workspace of
`packages/package.json` the `packages` gate (`unmapped`, #500, #796).
A workflow with a concurrency group groups a push to `main` by its SHA, so a newer push never cancels
it, in progress or queued, and every commit gets a run of its own (`cancels-main`, #577).
A dispatchable workflow with a concurrency group declares the dispatch input `proof` and ends its
group with `${{ inputs.proof }}`, so N proof runs of one ref never cancel each other (`no-proof`,
#836, workbench#2747).
A workflow runs only for what its gate reads (#724): no `validate-<gate>.yml` lists another
plugin's folder (`foreign`; one file named in full, such as a fixture two tools' tests share, is what
the gate reads, #905; a check that reads every plugin, such as the screens type check, runs in
a shared workflow, `validate-renders.yml`), and none lists the whole `registry/**` (`whole-registry`; each consumer lists the
registry files it reads, and `scan.yml` checks the generated copies).
In every workflow, a line that runs `apt-get install` runs `apt-get update` before it on the same
line, since the runner image's package lists go stale and the install then finds no candidate
(`stale-apt`, #837).

Prints one `kind<TAB>workflow<TAB>path` line per problem. Exit 0 with none, 1 with problems, 2 on a
bad root. Python's standard library only.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import pathlib
import re
import sys

WORKFLOWS = ".github/workflows"
PREFIX = "validate-"
WILDCARDS = "*?["


def push_paths(text: str) -> list[str] | None:
    """The `paths` list of the workflow's `on: push:` block, or None when it has none."""
    match = re.search(r"^  push:\n(?:    .*\n)*?    paths: \[(.*)\]\s*$", text, re.MULTILINE)
    if not match:
        return None
    return [item.strip().strip("'\"") for item in match.group(1).split(",") if item.strip()]


MAIN_GROUP = "github.ref == 'refs/heads/main' && github.sha"


def cancels_main(text: str) -> bool:
    """Whether the workflow's own concurrency group lets a newer push to `main` cancel a run: with
    `cancel-in-progress: false` too, GitHub cancels a run still queued when a newer one joins."""
    match = re.search(r"^concurrency:\n(?:  #.*\n)*  group: (.*)$", text, re.MULTILINE)
    return bool(match) and MAIN_GROUP not in match.group(1)


PROOF = "${{ inputs.proof }}"


def lacks_proof(text: str) -> bool:
    """Whether a dispatchable workflow's concurrency group lets one proof run cancel another: it has no
    `proof` dispatch input, or its group does not end with that input."""
    group = re.search(r"^concurrency:\n(?:  #.*\n)*  group: (.*)$", text, re.MULTILINE)
    if not group or not re.search(r"^  workflow_dispatch:", text, re.MULTILINE):
        return False
    declared = re.search(r"^  workflow_dispatch:\n    inputs:\n(?:      .*\n)*?      proof:\n", text, re.MULTILINE)
    return not declared or not group.group(1).rstrip().endswith(PROOF)


def literal(pattern: str) -> str:
    """The part of a pattern before its first wildcard."""
    cut = min((pattern.index(char) for char in WILDCARDS if char in pattern), default=len(pattern))
    return pattern[:cut]


def github_match(glob: str, path: str) -> bool:
    """GitHub's filter glob: `**` crosses folders, `*` and `?` stay within one."""
    parts = []
    index = 0
    while index < len(glob):
        if glob.startswith("**", index):
            parts.append(".*")
            index += 2
        elif glob[index] == "*":
            parts.append("[^/]*")
            index += 1
        elif glob[index] == "?":
            parts.append("[^/]")
            index += 1
        else:
            parts.append(re.escape(glob[index]))
            index += 1
    return re.fullmatch("".join(parts), path) is not None


def folder_glob(glob: str) -> str | None:
    """`dir/` for a workflow glob `dir/**` (`""` for `**`), else None."""
    if glob == "**":
        return ""
    folder = glob.removesuffix("**")
    if folder != glob and folder.endswith("/") and not any(char in folder for char in WILDCARDS):
        return folder
    return None


def covered(rule: str, globs: list[str]) -> bool:
    """Whether a workflow glob runs on every path the rule names."""
    for glob in globs:
        folder = folder_glob(glob)
        if folder is not None and rule.startswith(folder):
            return True
        if rule.endswith("/") and glob == rule + "**":
            return True
        if glob == rule:
            return True
        if not rule.endswith("/") and not any(char in rule for char in WILDCARDS) and github_match(glob, rule):
            return True
    return False


def reaches(glob: str, rules: list[str]) -> bool:
    """Whether some path the workflow glob names is a path one of the rules names."""
    folder = folder_glob(glob)
    if folder is None and not any(char in glob for char in WILDCARDS):
        return any(rule_match(rule, glob) for rule in rules)
    start = folder if folder is not None else literal(glob)
    for rule in rules:
        if not rule.endswith("/") and not any(char in rule for char in WILDCARDS):
            if github_match(glob, rule):
                return True
            continue
        head = rule if rule.endswith("/") else literal(rule)
        if head.startswith(start) or start.startswith(head):
            return True
    return False


def rule_match(rule: str, path: str) -> bool:
    """`gates.py`'s rule matching: a folder prefix, a glob whose `*` crosses folders, or one file."""
    if rule.endswith("/"):
        return path.startswith(rule)
    if any(char in rule for char in WILDCARDS):
        return fnmatch.fnmatchcase(path, rule) or ("/" not in rule and fnmatch.fnmatchcase(path.rsplit("/", 1)[-1], rule))
    return path == rule


def check(root: pathlib.Path) -> tuple[list[tuple[str, str, str]], list[str]]:
    """The problems, then the gates no workflow runs."""
    data = json.loads((root / "gates.json").read_text(encoding="utf-8"))
    gates = [gate["name"] for gate in data["gates"]]
    problems = []
    seen = set()
    for file in sorted((root / WORKFLOWS).glob(f"{PREFIX}*.yml")):
        gate = file.stem[len(PREFIX):]
        name = file.name
        if gate not in gates:
            problems.append(("no-gate", name, gate))
            continue
        seen.add(gate)
        text = file.read_text(encoding="utf-8")
        if cancels_main(text):
            problems.append(("cancels-main", name, "concurrency.group"))
        if lacks_proof(text):
            problems.append(("no-proof", name, "concurrency.group"))
        globs = push_paths(text)
        if globs is None:
            problems.append(("no-paths", name, "on.push.paths"))
            continue
        rules = [rule["path"] for rule in data["rules"] if gate in rule["gates"]]
        problems += [("missing", name, rule) for rule in rules if not covered(rule, globs)]
        problems += [("extra", name, glob) for glob in globs if not reaches(glob, rules)]
        problems += [("foreign", name, glob) for glob in globs if foreign_plugin(glob, gate)]
        problems += [("whole-registry", name, glob) for glob in globs if glob == WHOLE_REGISTRY]
    problems += unmapped_packages(root, data)
    problems += stale_apt(root)
    return problems, [gate for gate in gates if gate not in seen]


def stale_apt(root: pathlib.Path) -> list[tuple[str, str, str]]:
    """Each workflow line that installs with apt-get before it updates the package lists (#837)."""
    problems = []
    for file in sorted((root / WORKFLOWS).glob("*.yml")):
        for number, line in enumerate(file.read_text(encoding="utf-8").splitlines(), 1):
            install = line.find("apt-get install")
            if install >= 0 and "apt-get update" not in line[:install]:
                problems.append(("stale-apt", file.name, f"line {number}"))
    return problems


WHOLE_REGISTRY = "registry/**"


def foreign_plugin(glob: str, gate: str) -> bool:
    """Whether the glob names paths in one plugin's folder that is not the gate's own (#724); one file
    with no wildcard is a file the gate reads, never a folder (#905)."""
    parts = glob.split("/")
    return (any(char in glob for char in WILDCARDS) and len(parts) > 2 and parts[0] == "plugins" and not any(char in parts[1] for char in WILDCARDS)
            and parts[1] != gate)


def unmapped_packages(root: pathlib.Path, data: dict) -> list[tuple[str, str, str]]:
    """Each shared package a plugin's tsconfig.json type-checks whose folder never selects that
    plugin's gate: a change there passes locally and fails that plugin's CI (#500)."""
    gates = {gate["name"] for gate in data["gates"]}
    problems = []
    for config in sorted((root / "plugins").glob("*/tsconfig.json")):
        gate = config.parent.name
        if gate not in gates:
            continue
        packages = sorted(set(re.findall(r'"\.\./\.\./(packages/[^/"]+)', config.read_text(encoding="utf-8"))))
        rules = [rule["path"] for rule in data["rules"] if gate in rule["gates"]]
        problems += [("unmapped", f"plugins/{gate}/tsconfig.json", f"{package}/") for package in packages
                     if not any(rule_match(rule, f"{package}/x") for rule in rules)]
    return problems + unmapped_workspaces(root, data)


def unmapped_workspaces(root: pathlib.Path, data: dict) -> list[tuple[str, str, str]]:
    """Each workspace of packages/package.json whose folder never selects the `packages` gate, which
    type-checks and tests every workspace: `packages/` alone no longer selects it, so ui-kit's changes
    skip it (#796), and a new workspace needs its own rule."""
    manifest = root / "packages" / "package.json"
    if "packages" not in {gate["name"] for gate in data["gates"]} or not manifest.is_file():
        return []
    rules = [rule["path"] for rule in data["rules"] if "packages" in rule["gates"]]
    return [("unmapped", "packages/package.json", f"packages/{name}/")
            for name in json.loads(manifest.read_text(encoding="utf-8")).get("workspaces", [])
            if not any(rule_match(rule, f"packages/{name}/x") for rule in rules)]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--root", default=".", help="the repository (default: the current folder)")
    args = parser.parse_args(argv)
    root = pathlib.Path(args.root)
    if not (root / "gates.json").is_file() or not (root / WORKFLOWS).is_dir():
        print(f"workflow_paths.py: no gates.json or {WORKFLOWS} in {root}", file=sys.stderr)
        return 2
    problems, skipped = check(root)
    for problem in problems:
        print("\t".join(problem))
    if skipped:
        print("skip\t" + ",".join(skipped))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
