# Task entry points of Ink Pages, the shared targets of the owner's Swift apps
# (bench-project-standards swift-apps.md, Make targets). `make check` is the gate before every commit
# and the Validate workflow's job; the app has no public distribution, so no dmg, keys or appcast.

.DEFAULT_GOAL := help

.PHONY: help build test core-test lint format validate check app icon strings renders clean

CONFIGURATION ?= debug
# NoteFormat/, the reader package, is linted with the app; its nested .swiftlint.yml adds its own rules.
SWIFT_SOURCES ?= Sources Tests NoteFormat
# Spotlight skips a *.noindex folder (workbench#1517); every SwiftPM call and script uses it.
SWIFT_SCRATCH ?= .build.noindex
# core-test leaves the app out of the package, so it keeps its own folder: one folder for both would
# build everything again at each change between them.
CORE_SCRATCH ?= .build-core.noindex
# Icon Composer's renderer, run from its real path: it finds icrtool beside itself.
ICTOOL ?= $(shell xcode-select -p)/../Applications/Icon Composer.app/Contents/Executables/ictool

# A stable signature when this Mac has one (swift-apps.md, Local signing): the untracked .env, else
# the main checkout's, for a worktree. Make keeps a quoted value's quotes, so they are removed.
-include .env
ifeq ($(LOCAL_SIGNING_IDENTITY)$(DEVELOPER_ID_IDENTITY),)
-include $(shell git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)/../apps/ink-pages/.env
endif
export
LOCAL_SIGNING_IDENTITY := $(subst ",,$(LOCAL_SIGNING_IDENTITY))
DEVELOPER_ID_IDENTITY := $(subst ",,$(DEVELOPER_ID_IDENTITY))

FORCE ?=
FORCE_FLAG = $(if $(filter 1,$(FORCE)),--force,)

help: ## List the targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-z-]+:.*## / {printf "  make %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

build: ## Build (CONFIGURATION=debug|release); fails on any warning in a project file
	@scripts/fail-on-warnings.sh -- swift build -c $(CONFIGURATION) --scratch-path $(SWIFT_SCRATCH)

# ScrollFitTests and ScrollTopTests run on their own after the rest (#654): their measure,
# ScrollFitTests.untilLaidOut, waits on turns of the main actor, and in the full parallel suite on CI's
# macOS 27.0 runner each turn took about 14 s, so the page list's layout never reached the viewer.
# Alone they pass there. scripts/validate.sh checks each suite exists and every suite that waits so is here.
SERIAL_TESTS ?= ScrollFitTests|ScrollTopTests

test: ## Swift Testing suites, then SERIAL_TESTS alone; fail on any warning
	@scripts/fail-on-warnings.sh -- swift test --scratch-path $(SWIFT_SCRATCH) --skip '$(SERIAL_TESTS)'
	@scripts/fail-on-warnings.sh -- swift test --scratch-path $(SWIFT_SCRATCH) --filter '$(SERIAL_TESTS)'

core-test: ## The reader's tests and the rules', with neither the app nor a window; fail when either runs none (#905)
	@scripts/core-test.sh $(CORE_SCRATCH)

lint: ## SwiftLint, then swift-format lint; read-only, fails on any finding
	@swiftlint lint --strict --quiet $(SWIFT_SOURCES)
	@swift format lint --strict --recursive $(SWIFT_SOURCES)

format: ## Rewrite the sources with swift-format (the only target that edits sources)
	@swift format format --in-place --recursive $(SWIFT_SOURCES)

validate: ## Repository invariants (scripts/validate.sh), the release cask and core-test.sh over fakes; no compiler, seconds
	@scripts/validate.sh
	@scripts/test-cask.sh
	@scripts/test-core-test.sh

check: build lint test validate ## Everything a commit needs, stopping at the first failure

app: ## build/Ink Pages.app, signed with the identity in .env, else ad-hoc (FORCE=1 replaces)
	@scripts/package-app.sh $(FORCE_FLAG)

icon: ## Render the app icon's four appearances to build/icon to check them by eye
	@mkdir -p build/icon
	@for r in Default Dark ClearLight TintedDark; do \
		"$(ICTOOL)" "$(CURDIR)/Support/AppIcon.icon" --export-image --output-file "$(CURDIR)/build/icon/$$r.png" \
			--platform macOS --rendition $$r --width 512 --height 512 --scale 1 \
			--tint-color 0.25 --tint-strength 0.75 >/dev/null; done
	@echo "Wrote build/icon/{Default,Dark,ClearLight,TintedDark}.png"

strings: ## Refresh Support/Localizable.xcstrings from the String(localized:) calls
	@scripts/strings.sh

# The render tests, read from every RenderTests*.swift so a new one is never left out. `make renders` runs
# each in its own `swift test`, so a caller can bound one group (RENDERS=editStates) and a hung test
# stops only its own group. The whole run took 1369 s on a Mac under load from other lanes
# (2026-11-29), past the 900 s a caller had allowed it: bound a full run at 2400 s, or run groups.
RENDER_TESTS := $(shell sed -n 's/.*@Test func \([A-Za-z]*\).*/\1/p' Tests/InkPagesTests/RenderTests*.swift)
# RENDER_PART=2/3 takes every third group from the second, so CI draws all of them in three jobs at once.
RENDER_PART ?= 1/1
RENDERS ?= $(shell echo $(RENDER_TESTS) | tr ' ' '\n' | awk -v part=$(RENDER_PART) 'BEGIN { split(part, n, "/") } (NR - 1) % n[2] == n[1] - 1')
# The `export` above would hand this list to a make started by a script, which then ignores its RENDER_PART.
unexport RENDERS RENDER_PART

renders: ## Every window state, light and dark, at three sizes, off screen, into $RENDER_EVIDENCE (RENDERS=<test> for one group)
	@test -n "$(RENDER_EVIDENCE)" || { echo "error: set RENDER_EVIDENCE to the folder for the renders" >&2; exit 2; }
	@test -n "$(strip $(RENDERS))" || { echo "error: RENDER_PART=$(RENDER_PART) names no render group" >&2; exit 2; }
	@mkdir -p "$(RENDER_EVIDENCE)"
	@set -e; for test in $(RENDERS); do \
		start=$$(date +%s); \
		swift test --scratch-path $(SWIFT_SCRATCH) --filter "RenderTests/$$test"; \
		echo "renders: $$test in $$(( $$(date +%s) - start )) s"; \
	done

clean: ## Remove the build output
	@rm -rf $(SWIFT_SCRATCH) $(CORE_SCRATCH) .build build artifacts
