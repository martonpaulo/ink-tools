#!/usr/bin/env bash
# Invariants of the core that need no compiler: the instruction symlink, the modules the rules may
# import, and no font size written beside the registry's.
set -euo pipefail
cd "$(dirname "$0")/.."

failures=0
fail() { echo "error: $1" >&2; failures=$((failures + 1)); }

[[ -L CLAUDE.md && $(readlink CLAUDE.md) == AGENTS.md ]] || fail "CLAUDE.md must be a symlink to AGENTS.md"

# The rules build and are tested on Linux, which has no CoreGraphics (#905): only a `+Apple` file may
# import it. PortableFoundation is Foundation there, and what stands for it in WebAssembly, which has
# no whole Foundation (#969).
for file in Sources/InkPagesKit/*.swift; do
  while IFS= read -r module; do
    case $file:$module in
      *:PortableFoundation | *+Apple.swift:CoreGraphics) ;;
      *) fail "$file imports $module; InkPagesKit may import only PortableFoundation, and CoreGraphics in a file named +Apple.swift" ;;
    esac
  done < <(sed -n 's/^import \([A-Za-z]*\).*/\1/p' "$file")
done

# A text box's font sizes come from the registry (notefile.text-box-font-sizes, #509): no list or
# range of font sizes is written in the sources.
font_list='[Ff]ont[A-Za-z]*[[:space:]]*(:[^=]*)?=[[:space:]]*(\[[[:space:]]*[0-9]|[0-9]+[[:space:]]*\.\.[.<])'
if grep -nE "$font_list" Sources/*/*.swift; then
  fail "a font size list is written in Sources/; read it from Registry.NotefileTextBoxFontSizes"
fi

if (( failures > 0 )); then
  echo "validate: $failures failure(s)" >&2
  exit 1
fi
echo "validate: ok" >&2
