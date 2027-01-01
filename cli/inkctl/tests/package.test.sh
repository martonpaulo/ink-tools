#!/bin/bash
#
# The PyPI package of inkctl (#982): scripts/package.py stages it, pip builds the wheel, and the
# wheel installs into an empty virtual environment outside the repository, where the command runs.
# The build fetches setuptools from PyPI, as `pip wheel` and `python -m build` do.

set -u

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

check() {
    if [ "$2" = "$3" ]; then
        printf 'ok - %s\n' "$1"
    else
        printf 'not ok - %s: expected [%s], got [%s]\n' "$1" "$3" "$2"
        failures=$((failures + 1))
    fi
}

version=$(python3 "$repo_root/scripts/package.py" version)
python3 "$repo_root/scripts/package.py" stage "$work/stage"
check "stage writes the package" "$?" "0"
python3 "$repo_root/scripts/package.py" stage "$work/stage" 2>"$work/err"
check "stage refuses a folder that is not empty" "$?" "1"

# A missing data file stops the command at its start, so a package without it cannot pass.
cp -R "$work/stage" "$work/broken"
rm "$work/broken/inkctl/data/packages/sync-core/src/services.json"
(cd "$work" && PYTHONPATH="$work/broken" python3 -c 'import inkctl' 2>/dev/null)
check "a package without services.json does not start" "$?" "1"

check "the README for PyPI has no relative link" "$(grep -cE '\]\((\.|[a-z][a-z/._-]*\.md|[a-z-]+/)' "$work/stage/README.md")" "0"
check "the README for PyPI says the project is not affiliated with Ratta" "$(grep -c 'not affiliated with or endorsed by Ratta' "$work/stage/README.md")" "1"

# The pip of a fresh environment: some systems, such as Fedora, have a python3 with no pip of its own.
python3 -m venv "$work/build"
"$work/build/bin/python" -m pip wheel --quiet --no-deps --wheel-dir "$work/dist" "$work/stage" >"$work/build.log" 2>&1
check "pip builds the wheel" "$?" "0"
wheel="$work/dist/inkctl-$version-py3-none-any.whl"
check "the wheel carries the version of src/inkctl" "$([ -f "$wheel" ] && echo present || echo missing)" "present"

# The wheel holds the command, its data files and the metadata only: nothing else of the repository.
cat > "$work/contents.py" <<'PY'
import sys, zipfile
names = sorted(name for name in zipfile.ZipFile(sys.argv[1]).namelist() if not name.startswith("inkctl-"))
print(" ".join(names))
PY
check "the wheel holds only the command and its data files" "$(python3 "$work/contents.py" "$wheel")" \
    "inkctl/__init__.py inkctl/data/design/icon.svg inkctl/data/packages/sync-core/src/services.json inkctl/data/site/CNAME inkctl/data/site/styles/accent.css inkctl/data/site/styles/look.css inkctl/data/site/styles/main.css inkctl/data/site/styles/site.css"

python3 -m venv "$work/env"
"$work/env/bin/python" -m pip install --quiet --no-deps "$wheel" >"$work/install.log" 2>&1
check "the wheel installs into an empty environment" "$?" "0"

mkdir "$work/elsewhere"
cd "$work/elsewhere" || exit 1
"$work/env/bin/inkctl" --help >"$work/help" 2>&1
check "the installed inkctl --help runs outside the repository" "$?" "0"
check "the installed inkctl --version prints the package version" "$("$work/env/bin/inkctl" --version)" "inkctl $version"

cat > "$work/page.py" <<'PY'
import inkctl
page = inkctl.login_page(None).decode()
styles = inkctl.SITE_STYLES[-1].read_text()[-200:].strip()
print("<svg" in page, styles in page, "Privacy policy" in page, inkctl.INSTALLED)
print(inkctl.LOCALSEND_FOLDER)
PY
check "the installed sign-in page has its icon, styles and privacy link" "$(HOME="$work/home" "$work/env/bin/python" "$work/page.py" | head -1)" "True True True True"
check "the installed package receives files in Downloads" "$(HOME="$work/home" "$work/env/bin/python" "$work/page.py" | tail -1)" "$work/home/Downloads/inkctl"

[ "$failures" -eq 0 ]
