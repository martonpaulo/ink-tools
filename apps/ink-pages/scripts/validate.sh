#!/usr/bin/env bash
# Invariants of the core that need no compiler: the instruction symlink, the modules the rules may
# import, and no font size written beside the registry's.
set -euo pipefail
cd "$(dirname "$0")/.."

failures=0
fail() { echo "error: $1" >&2; failures=$((failures + 1)); }

[[ -L CLAUDE.md && $(readlink CLAUDE.md) == AGENTS.md ]] || fail "CLAUDE.md must be a symlink to AGENTS.md"

# The rules build and are tested on Linux and as WebAssembly only (#905, #969), so no file may import
# CoreGraphics, which CI never builds (#980). PortableFoundation is Foundation there, and what stands
# for it in WebAssembly, which has no whole Foundation (#969).
for file in Sources/InkPagesKit/*.swift; do
  [[ $file != *+Apple.swift ]] || fail "$file: InkPagesKit has no Apple-only file, which no CI job builds (#980)"
  while IFS= read -r module; do
    case $module in
      PortableFoundation) ;;
      *) fail "$file imports $module; InkPagesKit may import only PortableFoundation" ;;
    esac
  done < <(sed -n 's/^import \([A-Za-z]*\).*/\1/p' "$file")
done

# A text box's font sizes come from the registry (notefile.text-box-font-sizes, #509): no list or
# range of font sizes is written in the sources.
font_list='[Ff]ont[A-Za-z]*[[:space:]]*(:[^=]*)?=[[:space:]]*(\[[[:space:]]*[0-9]|[0-9]+[[:space:]]*\.\.[.<])'
if grep -nE "$font_list" Sources/*/*.swift; then
  fail "a font size list is written in Sources/; read it from Registry.NotefileTextBoxFontSizes"
fi

# SwiftLint's file_length, for a computer without SwiftLint, such as a cloud session: `strict` makes its warning
# limit an error, and it counts lines that are neither blank nor only a `//` comment. CI's lint caught an
# OpenNote.swift of 802 lines only after it landed (929c972).
length_limit=$(sed -n '/^file_length:/,/^[a-z]/s/^  warning: \([0-9]*\)$/\1/p' .swiftlint.yml)
[[ -n $length_limit ]] || fail ".swiftlint.yml names no file_length warning"
while IFS= read -r -d '' file; do
  lines=$(grep -cvE '^[[:space:]]*(//.*)?$' "$file" || true)
  (( lines <= length_limit )) || fail "$file: $lines lines of code, over SwiftLint's file_length of $length_limit"
done < <(find Sources NoteFormat/Sources NoteFormat/Tests Tests -name '*.swift' -print0 2>/dev/null)

if (( failures > 0 )); then
  echo "validate: $failures failure(s)" >&2
  exit 1
fi
echo "validate: ok" >&2
