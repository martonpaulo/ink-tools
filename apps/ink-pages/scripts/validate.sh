#!/usr/bin/env bash
# Invariants of the app that need no compiler: the version and build number agree, the property
# lists are valid, the logic target imports only what swift-apps.md allows, and the String Catalog
# gives every entry its English value and has an entry for every String(localized:) key.
set -euo pipefail
cd "$(dirname "$0")/.."

PLIST_BUDDY=${PLIST_BUDDY:-/usr/libexec/PlistBuddy}
failures=0
fail() { echo "error: $1" >&2; failures=$((failures + 1)); }

version=$("$PLIST_BUDDY" -c "Print :CFBundleShortVersionString" Support/Info.plist)
build=$("$PLIST_BUDDY" -c "Print :CFBundleVersion" Support/Info.plist)
# SemVer with a numbered beta, as docs/product.md › Product versioning says (#445); a beta's build
# number derives from its X.Y.Z, so the beta and the release it leads to share it.
if [[ $version =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)(-beta\.[0-9]+)?$ ]]; then
  derived=$((10#${BASH_REMATCH[1]} * 10000 + 10#${BASH_REMATCH[2]} * 100 + 10#${BASH_REMATCH[3]}))
  [[ $build == "$derived" ]] || fail "CFBundleVersion ($build) is not $derived for version $version"
else
  fail "CFBundleShortVersionString ($version) is not X.Y.Z or X.Y.Z-beta.N"
fi

plutil -lint -s Support/Info.plist Support/PrivacyInfo.xcprivacy || fail "a property list in Support/ is invalid"

[[ -L CLAUDE.md && $(readlink CLAUDE.md) == AGENTS.md ]] || fail "CLAUDE.md must be a symlink to AGENTS.md"

# The .note type is claimed at rank Default (#841): Ratta owns the format, so not Owner, and
# Alternate never made Ink Pages the app that opens a .note file. The type of the builds named Note
# Editor stays listed and declared, so a file that carries it still opens (#931).
python3 -B - <<'PY' || fail "the .note document type in Support/Info.plist must have LSHandlerRank Default and keep the earlier type"
import plistlib, sys
with open("Support/Info.plist", "rb") as handle:
    info = plistlib.load(handle)
wanted = {"com.martonpaulo.inktools.inkpages.note", "com.martonpaulo.inktools.noteeditor.note"}
ranks = [entry.get("LSHandlerRank") for entry in info.get("CFBundleDocumentTypes", [])
         if wanted <= set(entry.get("LSItemContentTypes", []))]
declared = {entry["UTTypeIdentifier"] for entry in info.get("UTImportedTypeDeclarations", [])}
sys.exit(0 if ranks == ["Default"] and wanted <= declared else 1)
PY

# The rules build and are tested on Linux, which has no CoreGraphics (#905): only a `+Apple` file may
# import it. PortableFoundation is Foundation there, and what stands for it in WebAssembly (#969); a
# file with the whole Foundation is one Package.swift leaves out of that build.
for file in Sources/InkPagesKit/*.swift; do
  while IFS= read -r module; do
    case $file:$module in
      *:Foundation | *:PortableFoundation | *+Apple.swift:CoreGraphics) ;;
      *) fail "$file imports $module; InkPagesKit may import only PortableFoundation or Foundation, and CoreGraphics in a file named +Apple.swift" ;;
    esac
  done < <(sed -n 's/^import \([A-Za-z]*\).*/\1/p' "$file")
done

python3 - Support/Localizable.xcstrings <<'PY' || fail "Support/Localizable.xcstrings has an entry without its English value, or a stale one"
import json, sys
catalog = json.load(open(sys.argv[1], encoding="utf-8"))
language = catalog["sourceLanguage"]
missing = [key for key, entry in catalog["strings"].items()
           if entry.get("shouldTranslate") is not False
           and "value" not in entry.get("localizations", {}).get(language, {}).get("stringUnit", {})]
stale = [key for key, entry in catalog["strings"].items() if entry.get("extractionState") == "stale"]
for key in missing:
    print(f"no {language} value: {key}", file=sys.stderr)
for key in stale:
    print(f"stale, run make strings: {key}", file=sys.stderr)
sys.exit(1 if missing or stale else 0)
PY

# Every String(localized:) key has its catalog entry, read from the sources with no compiler, so
# a key `make strings` was not run for fails here, not in a build of the app.
python3 -B scripts/catalog_keys.py Sources || fail "a String(localized:) key has no entry in Support/Localizable.xcstrings; run make strings"
python3 -B -m unittest scripts/test_catalog_keys.py || fail "scripts/test_catalog_keys.py failed"
python3 -B scripts/retired_words.py || fail "a visible sentence uses a retired word; see scripts/retired_words.py"
python3 -B -m unittest scripts/test_retired_words.py || fail "scripts/test_retired_words.py failed"

# A text box's font sizes come from the registry (notefile.text-box-font-sizes, #509): no list or
# range of font sizes is written in the app's sources.
font_list='[Ff]ont[A-Za-z]*[[:space:]]*(:[^=]*)?=[[:space:]]*(\[[[:space:]]*[0-9]|[0-9]+[[:space:]]*\.\.[.<])'
if grep -nE "$font_list" Sources/*/*.swift; then
  fail "a font size list is written in Sources/; read it from Registry.NotefileTextBoxFontSizes"
fi

# `make renders` runs each render test in its own `swift test`, so no run of one group outlasts a
# loaded Mac's bound (1369 s in full, 2026-11-29, #134); none may be left out.
tests=$(sed -n 's/.*@Test func \([A-Za-z]*\).*/\1/p' Tests/InkPagesTests/RenderTests*.swift | sort)
groups=$(make -s -n renders RENDER_EVIDENCE=/dev/null | sed -n 's/.*for test in \([A-Za-z ]*\); do.*/\1/p' | tr ' ' '\n' | sed '/^$/d' | sort)
[[ -n $tests && $tests == "$groups" ]] || fail "make renders does not run each test of RenderTests*.swift in its own group"
# CI draws them in one job per RENDER_PART of its workflow: together the parts run each group once.
parts=$(sed -n 's/^ *part: \[\(.*\)\]$/\1/p' ../../.github/workflows/validate-ink-pages.yml | tr -d "' " | tr ',' '\n')
drawn=$(for part in $parts; do
  make -s -n renders RENDER_EVIDENCE=/dev/null RENDER_PART="$part" | sed -n 's/.*for test in \([A-Za-z ]*\); do.*/\1/p' | tr ' ' '\n'
done | sed '/^$/d' | sort)
[[ -n $parts && $drawn == "$tests" ]] || fail "the render parts of validate-ink-pages.yml do not run each render group once"

# `make test` runs SERIAL_TESTS alone after the rest (#654): a renamed suite would match nothing and
# run nowhere, so each one must still be declared.
serial=$(make -s -n test | sed -n "s/.*--filter '\([A-Za-z|]*\)'.*/\1/p" | tr '|' '\n' | sed '/^$/d')
[[ -n $serial ]] || fail "make test runs no SERIAL_TESTS suite alone"
for suite in $serial; do
  grep -qE "(struct|class) $suite\b" Tests/InkPagesTests/*.swift || fail "make test's SERIAL_TESTS names $suite, which no test file declares"
done
# A suite that waits with ScrollFitTests.untilLaidOut never lays out in the loaded parallel suite on
# CI's runner (#654), so it must run alone too.
for file in $(grep -lE 'untilLaidOut\(' Tests/InkPagesTests/*.swift); do
  for suite in $(grep -oE '^@Suite[^{]*(struct|class) [A-Za-z]+' "$file" | awk '{print $NF}'); do
    grep -qx "$suite" <<<"$serial" || fail "$suite waits with untilLaidOut but is not in make test's SERIAL_TESTS"
  done
done

if (( failures > 0 )); then
  echo "validate: $failures failure(s)" >&2
  exit 1
fi
echo "validate: ok" >&2
