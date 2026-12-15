#!/usr/bin/env bash
# Compares, page by page, NoteFormat's elements with snnote-swift's drawn records (#465), so a
# record kind NoteFormat misreads shows up on public samples before a person's note:
#
#     scripts/compare-snnote.sh [FOLDER]
#
# FOLDER holds .note files; the default is NoteFormat's public samples (Fixtures/corpus). Each page
# prints NoteFormat's count over snnote-swift's (strokes, pictures), the text boxes and records
# NoteFormat stepped over, and snnote-swift's drawn records by kind, with DIFF where the counts
# differ; it prints counts and kind names only, never content. Exit 1 on any difference.
#
# snnote-swift (MIT, https://github.com/altessa-s/snnote-swift) is a test oracle only, never a
# dependency of the app or of NoteFormat (docs/research/2026-11-editor-reuse.md): it is cloned at
# its pinned tag into a scratch folder, removed at the end, beside a scratch package that builds
# scripts/snnote-compare/main.swift. Run by hand on the Mac; it needs the network.
set -euo pipefail
cd "$(dirname "$0")/.."

tag=v1.0.0
commit=bfb480c
here=$PWD
folder=$(cd "${1:-NoteFormat/Tests/NoteFormatTests/Fixtures/corpus}" && pwd)

scratch=$(mktemp -d "${TMPDIR:-/tmp}/snnote-compare.XXXXXX")
trap 'rm -rf "$scratch"' EXIT

git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$tag" \
  https://github.com/altessa-s/snnote-swift.git "$scratch/snnote-swift"
head=$(git -C "$scratch/snnote-swift" rev-parse HEAD)
[[ $head == "$commit"* ]] || { echo "error: snnote-swift $tag is $head, not $commit" >&2; exit 2; }

mkdir -p "$scratch/compare/Sources/compare"
cp scripts/snnote-compare/main.swift "$scratch/compare/Sources/compare/main.swift"
cat >"$scratch/compare/Package.swift" <<SWIFT
// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "compare",
    platforms: [.macOS(.v15)],
    dependencies: [.package(path: "$here/NoteFormat"), .package(path: "$scratch/snnote-swift")],
    targets: [
        .executableTarget(
            name: "compare",
            dependencies: [.product(name: "NoteFormat", package: "NoteFormat"), .product(name: "SNNote", package: "snnote-swift")])
    ]
)
SWIFT

swift build --quiet --package-path "$scratch/compare" -c release >&2
"$scratch/compare/.build/release/compare" "$folder"
