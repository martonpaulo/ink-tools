# Task entry points of the core of Ink Pages and its browser extension, with the names of the owner's
# Swift standard (bench-project-standards swift-apps.md, Make targets).

.DEFAULT_GOAL := help

# Every target builds with the Swift release of CI: this computer's own, or the one of CI's image (#1046).
# SwiftLint alone keeps the first PATH: it loads a library that lies beside this computer's own compiler.
OWN_PATH := $(PATH)
export PATH := $(CURDIR)/scripts/bin:$(PATH)

.PHONY: help core-test wasm-check extension screens package lint format validate check clean

# NoteFormat/, the reader package, is linted with the rules; its nested .swiftlint.yml adds its own.
SWIFT_SOURCES ?= Sources Tests NoteFormat
# Spotlight skips a *.noindex folder (workbench#1517); every SwiftPM call and script uses one.
CORE_SCRATCH ?= .build-core.noindex
# wasm-check and extension keep their builds and their downloaded tools in a second.
WASM_SCRATCH ?= .build-wasm.noindex
# screens keeps the pictures it drew there, to look at, or for CI to keep when they differ.
SCREENS_EVIDENCE ?= build/screens

help: ## List the targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-z-]+:.*## / {printf "  make %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

core-test: ## The reader's tests and the rules', with no window; fail when either runs none (#905)
	@scripts/core-test.sh $(CORE_SCRATCH)

wasm-check: ## The reader and the rules as WebAssembly: same results as the native build, at most 10 MB; Linux only (#969)
	@scripts/wasm-check.sh $(WASM_SCRATCH)

extension: ## build/extension, the folder of the browser extension that Brave loads; Linux only (#970)
	@scripts/extension.sh $(WASM_SCRATCH) build/extension

screens: extension ## The extension's screens: measured at every width, the main ones against approved pictures; SINCE=<rev> draws what changed (#885)
	@mkdir -p $(SCREENS_EVIDENCE)
	@RENDER_EVIDENCE=$(SCREENS_EVIDENCE) INK_PAGES_EXTENSION=$(CURDIR)/build/extension node extension/test/renders.mjs --check $(if $(SINCE),--since $(SINCE))
	@INK_PAGES_EXTENSION=$(CURDIR)/build/extension node --test extension/test/screens.test.mjs

package: extension ## The checked ZIP that the owner uploads to the store, in build/package; needs Node 22 (#974)
	@node extension/store/package.mjs build/extension build/package

lint: ## SwiftLint, then swift-format lint; read-only, fails on any finding
	@PATH="$(OWN_PATH)" swiftlint lint --strict --quiet $(SWIFT_SOURCES)
	@swift format lint --strict --recursive $(SWIFT_SOURCES)

format: ## Rewrite the sources with swift-format (the only target that edits sources)
	@swift format format --in-place --recursive $(SWIFT_SOURCES)

validate: ## Invariants that need no compiler (scripts/validate.sh), core-test.sh over a fake and tool-skips.sh over small reports; seconds
	@scripts/validate.sh
	@scripts/test-core-test.sh
	@scripts/test-tool-skips.sh
	@node --test scripts/lib/wasm-size.test.mjs

check: lint validate core-test ## The core's checks, stopping at the first failure

clean: ## Remove the build output
	@rm -rf $(CORE_SCRATCH) $(WASM_SCRATCH) .build build
