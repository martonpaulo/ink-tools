# Project Working Agreements

## Project identity and policy

- Display name: `inkctl`
- Code name: `Inkctl`
- Slug: `inkctl`
- Identifier name: `inkctl`
- Benefit-first description: Let an agent control a Supernote e-ink tablet over Wi-Fi ADB with direct calls, JSON answers and stable exit codes, without root.
- Repository: `martonpaulo/ink-tools` (public), subproject `cli/inkctl/`; `martonpaulo/supernote-adb` is archived
- Public identifiers: GitHub repository, the `inkctl` command and the PyPI package `inkctl` (owner, 2026-12-23, [#982](https://github.com/martonpaulo/ink-tools/issues/982)).
- Landing page: None. The repository README is the canonical project surface.
- License: `GPL-3.0-or-later`
- Copyright: 2026 Marton Paulo
- Development language: English.
- Product copy: Not applicable; a command-line tool with English output and no localized product UI.
- Branch policy: commit and push to `main`, with no branch protection; a branch stays available for exploratory work.
- Commit policy: Commit each coherent task automatically only after it is complete and validated; issue commits end with `(#<issue number>)`.
- Push policy: Push completed, validated commits straight to `origin/main`.
- Product versioning: SemVer in `__version__` of `src/inkctl`, the one source that `pyproject.toml` and `--version` read; the tag `inkctl-v<version>` releases it and must name it, and each version has a `CHANGELOG.md` entry ([#982](https://github.com/martonpaulo/ink-tools/issues/982)).
- Merge policy: merge commits, so every branch commit reaches `main`.
- Commit subject: a commit made for an issue ends with `(#<issue number>)`, never the pull request's.
- Delete branches after merge: enabled
- Release, signing, and secret-storage policy: the owner pushes each tag `inkctl-v<version>`; `.github/workflows/release-inkctl.yml` gates, builds and publishes it on PyPI with trusted publishing, so no token is stored. A clone and one symbolic link stay the development install ([#982](https://github.com/martonpaulo/ink-tools/issues/982)).
- Skills baseline revision: `cbcec4900930f50f4efb35c839866c96a1ede724`
- Skills baseline applied: `2026-11-10`
- Skills baseline divergence `command-name` at `cbcec4900930f50f4efb35c839866c96a1ede724`: replaced on 2026-11-14 ([#72](https://github.com/martonpaulo/supernote-tools/issues/72)); the command now equals the slug, `inkctl`.
- Skills baseline divergence `single-file-source` at `cbcec4900930f50f4efb35c839866c96a1ede724`: the source is one executable, `src/inkctl`, which a clone and one link run as it is, and which `scripts/package.py stage` copies into the PyPI package as `inkctl/__init__.py`, with the repository files of its `PACKAGED_FILES` in `inkctl/data/` ([#982](https://github.com/martonpaulo/ink-tools/issues/982)); `src/snadb` is only a shim for the old name, which prints one deprecation line and runs `src/inkctl` ([#173](https://github.com/martonpaulo/supernote-tools/issues/173)).

Change an identifier or policy recorded above only through an explicit task describing the migration and its effects.

## Route map

Before editing under a path, read the file its row names. A module with rules of its own keeps them in its own `AGENTS.md` of at most 150 lines, beside a `CLAUDE.md` symlink, and has a row here; this file stays at most 200 lines.

| Path | Read first |
| :--- | :--- |
| ``src/`` | ``docs/product.md`` |
| ``tests/`` | ``docs/product.md`` |
| ``docs/research/`` | ``docs/product.md`` |

## Instruction hierarchy and sources of truth

- Follow the direct task, the most specific scoped instructions, this file, then general agreements. Read applicable instructions before editing.
- Code is evidence of current behavior, `AGENTS.md` is normative for process, and an approved specification for desired behavior. Expose divergence among them; never resolve it silently.
- When two sources disagree (issues, comments, this file, the agent's memory, the owner's current instruction), a newer trusted statement is the recommended side, never the decided one. Ask the owner before acting on either side and record the answer in the newer issue; `skd-agent-context-validation` owns the precedence.
- Keep one canonical source per rule, as the `skd-project-standards` skill's `references/documentation-standard.md` defines; issues, code and tests cite a rule's ID, never its text.
- Do not turn analysis, research, or a read-only audit into implementation without authorization.
- The owner calls `issue-*` and `project-*` skills by name; `skd-*` skills are internal: offer one in plain words, never by name.
- Be direct and evidence-based: state assumptions, risks, tradeoffs, blockers. Ask only about a material decision you cannot discover safely; otherwise make explicit, reversible assumptions.
- Give concise progress updates during long-running work.

## Scope, reuse, and implementation

- Preserve behavior outside the task and unrelated or uncommitted user changes.
- Follow the patterns this project already repeats. When a change would break a recorded pattern or establish a new one, stop and ask first, naming the existing pattern, the proposed one, and why the existing one does not fit.
- When a change sets or fixes a pattern, the same delivery adds the cheapest automatic check that guards it: a lint or type rule, a test over the repository, a gate script. A check larger than the fix becomes its own issue, linked from the change ([martonpaulo/skill-deck#732](https://github.com/martonpaulo/skill-deck/issues/732)).
- Prefer the smallest correct, readable, reversible solution that is cheap to operate.
- Keep one owner and one source of truth for each business rule, state, default, and copy value, outside presentation and adapter layers. Derive values instead of storing synchronized copies; model invalid states explicitly.
- Deliver large changes in reviewable, executable increments. Implement errors, states, accessibility, and tests with the behavior.
- Never return a success-shaped default (zero, an empty list, `ok`) for a value that failed or is missing; show or raise the failure. A result that is really empty stays empty ([#758](https://github.com/martonpaulo/skill-deck/issues/758)).

## Data, security, and destructive operations

- Distinguish canonical data, reconstructible cache, transient state, and preferences. Persist or synchronize only data that must survive or cross devices; a cache never becomes a source of truth.
- Use stable application-owned identifiers, and validate data at input and persistence boundaries.
- Change a relational schema only through an explicit, tested, versioned migration, never manually in production. Use transactions or atomic writes when partial failure could leave inconsistent state.
- Request only necessary permissions and scopes. Keep credentials, keys, signing material, personal data, and sensitive payloads out of the repository and logs.
- Use structured subprocess arguments and validate destinations, redirects, and untrusted inputs.
- Apply the `skd-project-standards` skill's `references/security-standard.md` to every change, plan and audit that touches a surface it covers; `docs/security.md` records each item's answer.
- Resolve an exact target before deletion, overwrite, interruption, or another hard-to-recover action. A clear request authorizes its exact resolved operation; ask again when the target is ambiguous, loss is difficult to recover, or effects exceed the named scope.
- Prefer recoverable deletion. Never perform broad cleanup without explicit authorization. Never force-push, except to purge sensitive data from a remote branch's history, on the owner's approval of that exact push, as the `skd-github-publishing-conventions` skill's section 2 defines.

## Product interface and accessibility

- Prefer native platform components and established patterns; custom UI must provide clear product value.
- Before changing an interface, a style, or a visual asset, name what the product should communicate and how it should feel, from the product definition and brand decisions, and judge visual and copy choices by that intent. When none is recorded, state the one you infer and ask before a consequential visual change.
- Define the layout and the loading, empty, error, disabled, and destructive states that apply. Include keyboard navigation, focus, screen-reader labels, scalable text, contrast, reduced motion, and non-color status cues in the same change.
- Build every interface to the `skd-project-standards` skill's `references/interface-standard.md`; an explicit owner request to do otherwise wins and is recorded where this project records decisions.
- Before showing an interface change to the owner, compare it side by side with its reference and take its sizes and colours from that reference, measured, as the `skd-project-standards` skill's `references/reference-comparison.md` defines. Interface reference: a reference app: the native platform for an app that runs on it, the web for a web app or page.
- Accessibility evidence: the view code, reviewed in each change; `docs/product.md` records the accepted gap under `## Accepted evidence gaps`. Manual screen-reader passes are not run and never block completion, as the `issue-capture` skill defines ([martonpaulo/skill-deck#266](https://github.com/martonpaulo/skill-deck/issues/266)).
- Keep visible copy centralized and localized. Keep expensive work out of render paths and hot loops. Measure before claiming a performance problem.

## Code, comments, and documentation

- Write code, comments, commits, filenames, tests, configuration, and developer documentation in English; product copy follows the localization strategy. Write human-facing English in plain international English that non-native readers understand: precise verbs, no idioms, short sentences.
- Prefer clear types and simple control flow.
- Comment non-obvious constraints, linking official documentation when a workaround must stay visible.
- Update the smallest canonical documentation section when a durable contract changes; never create empty documentation.
- Record a decision as the header of [`docs/decisions.md`](../../docs/decisions.md) says.
- Each limit the owner sets is one row of the product definition's `## Limits the owner set`, in the same commit; a relaxed limit keeps its row as «replaced» ([martonpaulo/skill-deck#738](https://github.com/martonpaulo/skill-deck/issues/738)).
- README: the recorded `Display name` is the H1. Links to the live project are allowed. The rest
  follows the `skd-project-standards` skill's `references/public-surface-style.md`.
- Every fenced code block you create or materially edit has an explicit language identifier.
- Never mark an API, a flag or a behaviour `implemented` without running it. Fix or drop a broken script; never ship it documented as working.
- Every issue or pull request reference in Markdown prose is a link to the issue's URL; code,
  quoted lines and quoted commit subjects stay as written. The `project-setup` skill's
  `assets/issue_links.py` checks it in the gate.
- Preserve third-party licenses and notices in `NOTICE.md`. Maintain `CHANGELOG.md` when the project has public releases.

## Configuration and repository hygiene

- Ignore secrets, local environments, logs, caches, and build output. Keep `.env.example` with every variable and a safe placeholder, and secrets only in the platform's secure store. Nothing new in `~` (`project-layout.md`).
- Add CI, dependency updates, release workflows, and signing only when distribution or risk requires them.
- The Validate workflow has no `pull_request_target` trigger and reads no stored secret, so it runs on a fork; the `validate-trust` check of `check_repository_conventions.py` fails either ([martonpaulo/skill-deck#801](https://github.com/martonpaulo/skill-deck/issues/801)).
- Workflows: `Validate inkctl`, in `.github/workflows/validate-inkctl.yml` at the repository root, as the root `AGENTS.md` divergence `ci-pipelines` records, and `Release inkctl`, `release-inkctl.yml`, run only by a tag `inkctl-v*` ([#982](https://github.com/martonpaulo/ink-tools/issues/982)). A workflow added outside the `project-setup` skill's `references/ci-pipelines.md` is a recorded exception. A Node repository's `validate` script runs exactly what CI runs. Do not add an image-optimisation bot.
- The agent rules live in `AGENTS.md`, the one real file; `CLAUDE.md` is a symlink to it. Do not create `GEMINI.md`, `.gemini/rules/agents.md`, or any other alias, and never commit `.claude/settings.local.json`.
- Change the repository `homepage` only as the `project-setup` skill's `references/github-settings.md` describes.

## Tests and validation

- Add or update focused tests for changed behavior, regressions, persistence, migrations, security, and critical accessibility, at stable seams.
- Every test, fixture, example and demo or default data holds synthetic data only: no real person's name, address, email, username or account, least of all the owner's. Person-shaped data comes from one shared list in the project, in its order; add a person there, never at the call site.
- With more than one gate, choose them with the gate selector (the `project-setup` skill's `assets/gates.py`, rules in `gates.json`): it prints the gates the changed paths need, cheapest first, and every gate for a path no rule names; CI uses the same selector.
- Run the smallest check while iterating. Before each commit, run the full suite and repository validation when the full suite takes about 90 seconds or less; otherwise run the suites that cover a change or list its directory, let CI run the full suite, read its result before reporting done with the `skd-github-publishing-conventions` skill's `scripts/ci_result.py <sha>`, and require zero failures and zero warnings. Use a real integration only when local tests cannot prove the contract.
- When a change alters behavior, run the real application with its native diagnostics and observe the changed behavior. Green tests are not seeing it run.
- Before investigating or reporting a suspected defect, read `docs/answered-suspicions.md`; after measuring one that is not a defect, add its row there, as the `project-setup` skill's `references/product-definition.md` defines.
- Report skips, blockers, residual risk, what was verified manually, and what remains unverified.
- A piped check reports the last command's status: `npm run lint | tail -3` exits 0 when lint fails. Run a gating check unpiped or with `set -o pipefail`. A check whose exit code you did not observe has not run.
- Local browser tests follow the `project-setup` skill's `references/browser-test-harness.md`.
- Repository-wide checkers and the shell rules: [`docs/architecture.md` › Gates and checks](../../docs/architecture.md#gates-and-checks).
- The gate runs the repository's root copy `../../scripts/text_check.py` of the `project-setup` skill's `assets/text_check.py` (no invisible character, every relative link and anchor resolves, a long `docs/` file opens with a Contents list) and, with shell suites, `assets/run_suites.sh` (an unknown command fails, GNU grep first, `VERBOSE=0|1` the one output switch); the `text-check` and `suite-runner` rules of `check_repository_conventions.py` check both ([martonpaulo/skill-deck#797](https://github.com/martonpaulo/skill-deck/issues/797)).
- With code, the gate runs the repository's root copy `../../scripts/dry_check.py` of the `project-setup` skill's `assets/dry_check.py`, by its path, over inkctl's `dry-check.json`: no new magic value, repeated block, twin rule without an owner, or rule written in a second document; its counts only go down (`references/dry-checks.md`, the `dry-gate` rule, [martonpaulo/skill-deck#722](https://github.com/martonpaulo/skill-deck/issues/722)). No second copy of either script lives here: the `copies` check of `scripts/dry_cross.py` fails one ([#624](https://github.com/martonpaulo/ink-tools/issues/624)).

## Project patterns

- Prefer a direct call (intent, broadcast, content provider, file), then an element reference from a snapshot, then coordinates, in that order.
- The registry block near the top of `src/inkctl` holds the Supernote internals inkctl reads; `python3 scripts/registry.py --write`, run at the repository root, writes it from `registry/` ([#294](https://github.com/martonpaulo/ink-tools/issues/294)), so never edit the block by hand.
- A command returns `(data, text)` for `--json` and plain output. A failure raises `Failure` with a stable exit code, and `--help` lists every code.
- Exit codes and JSON keys are a public contract: add to them, and never change what one means.
- Every ADB call has a time limit, and a wait polls a condition with a time limit. An ADB call that carries no input gets `/dev/null` as its standard input, or a real `adb shell` reads a secret piped to `inkctl` ([#202](https://github.com/martonpaulo/ink-tools/issues/202)).
- A command goes over the USB cable when one authorized tablet is attached, else over Wi-Fi ADB; `status` names the link ([#171](https://github.com/martonpaulo/ink-tools/issues/171)). A command that would leave no link to the tablet refuses without an explicit flag.
- A swipe on a note screen stays inside a list's own bounds, read in the same step: a swipe elsewhere on a note could draw ([#189](https://github.com/martonpaulo/ink-tools/issues/189)).
- A call that changes the tablet never replaces a file or presses a stale reference without an explicit request.
- Only one session uses the tablet at a time. One standing yes per round covers changes on the tablet within its scope (owner, 2026-11-25, [`docs/decisions.md`](../../docs/decisions.md#decision-index)): test builds of our own tools, notes under `Note/Tests/`, the Mac's LocalSend opened for the round, Todoist and Google objects named «teste ink-tools», and the iCloud calendar «teste ink-tools» of `inkctl sandbox icloud` ([#566](https://github.com/martonpaulo/ink-tools/issues/566)). Anything outside that scope waits for the owner's yes. A write counts as done only after a read-back.
- Tests drive `src/inkctl` through the `adb` stub in `tests/inkctl.test.sh`, with `device-a.test` as the address.
- Never commit an address, serial number, account or note name, or vendor app or firmware code. `docs/research/` holds public sources only.

## Agent skill paths

- Product definition: `docs/product.md`
- Decision log: `docs/decisions.md`
- Routines: `docs/routines.md`
- Research notes: `docs/research/` (public sources only; a status line opens each note, superseded notes move to `docs/research/archive/`)
- Handoffs: `.scratch/handoffs/handoff.md`
- Prototypes: `.scratch/prototypes/`

## Process rules

Long-running work, before editing, durable learning, asking the owner, artifacts, Git and the completion report follow [product › Agent process rules](docs/product.md#agent-process-rules); they bind as if written here ([#150](https://github.com/martonpaulo/supernote-tools/issues/150)).
