# Task entry points of the core of Ink Pages and its browser extension, with the names of the owner's
# Swift standard (bench-project-standards swift-apps.md, Make targets).

.DEFAULT_GOAL := help

.PHONY: help core-test wasm-check extension package lint format validate check clean

# NoteFormat/, the reader package, is linted with the rules; its nested .swiftlint.yml adds its own.
SWIFT_SOURCES ?= Sources Tests NoteFormat
# Spotlight skips a *.noindex folder (workbench#1517); every SwiftPM call and script uses one.
CORE_SCRATCH ?= .build-core.noindex
# wasm-check and extension keep their builds and their downloaded tools in a second.
WASM_SCRATCH ?= .build-wasm.noindex

help: ## List the targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-z-]+:.*## / {printf "  make %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

core-test: ## The reader's tests and the rules', with no window; fail when either runs none (#905)
	@scripts/core-test.sh $(CORE_SCRATCH)

wasm-check: ## The reader and the rules as WebAssembly: same results as the native build, at most 10 MB; Linux only (#969)
	@scripts/wasm-check.sh $(WASM_SCRATCH)

extension: ## build/extension, the folder of the browser extension that Brave loads; Linux only (#970)
	@scripts/extension.sh $(WASM_SCRATCH) build/extension

package: extension ## The checked ZIP that the owner uploads to the store, in build/package; needs Node 22 (#974)
	@node extension/store/package.mjs build/extension build/package

lint: ## SwiftLint, then swift-format lint; read-only, fails on any finding
	@swiftlint lint --strict --quiet $(SWIFT_SOURCES)
	@swift format lint --strict --recursive $(SWIFT_SOURCES)

format: ## Rewrite the sources with swift-format (the only target that edits sources)
	@swift format format --in-place --recursive $(SWIFT_SOURCES)

validate: ## Invariants that need no compiler (scripts/validate.sh), and core-test.sh over a fake; seconds
	@scripts/validate.sh
	@scripts/test-core-test.sh

check: lint validate core-test ## The core's checks, stopping at the first failure

clean: ## Remove the build output
	@rm -rf $(CORE_SCRATCH) $(WASM_SCRATCH) .build build
