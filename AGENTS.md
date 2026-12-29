# Project Working Agreements

Every change follows [`docs/architecture.md` › Layer rules](docs/architecture.md#layer-rules); a change that cannot is stopped and reported, never worked around (owner, 2026-11-26).

## Project identity and policy

- Display name: `Ink Tools` (renamed from Supernote Tools on 2026-11-16, [#177](https://github.com/martonpaulo/ink-tools/issues/177))
- Code name: `InkTools`
- Slug: `ink-tools`
- Identifier name: `inktools`
- Benefit-first description: Plugins and computer tools for your Supernote: write, sync and play on your tablet, and edit your notes in your browser. (owner, 2026-12-23, [#981](https://github.com/martonpaulo/ink-tools/issues/981)) «Supernote» names the device only, as compatibility.
- Repository: `martonpaulo/ink-tools` (public; GitHub redirects the old `martonpaulo/supernote-tools`)
- Public identifiers: GitHub repository and the `inkctl` CLI, published on PyPI as `inkctl` ([#982](https://github.com/martonpaulo/ink-tools/issues/982)); the Bridge plugin.
- Display names ([#176](https://github.com/martonpaulo/ink-tools/issues/176), [#194](https://github.com/martonpaulo/ink-tools/issues/194)): a feature name in Supernote's wording per tool, never in an identifier; [`docs/product.md` › Display names](docs/product.md#display-names) lists them.
- Landing page: `https://inktools.martonpaulo.com/`, privacy policy at `/privacy/`; how it is built and deployed: [`docs/product.md` › Landing page](docs/product.md#landing-page).
- Asset folders: `design/social-card/social-card.jpg`, `site/social-card.jpg`: the picture a shared link shows, drawn by `scripts/social-card.sh`; `site/media`: the tool pictures and videos `scripts/site_capture.py` takes.
- Icon: `site/favicon.svg`
- License: `GPL-3.0-or-later`; the words and pictures of `site/` `CC BY-NC-SA 4.0` ([#913](https://github.com/martonpaulo/ink-tools/issues/913))
- Copyright: 2026 Marton Paulo
- Development language: English.
- Product copy: English only; developer-facing; each subproject follows its own policy.
- Branch policy: Work on `main` only, no branch protection; branch only when the owner asks.
- Published branch: download-record
- Commit policy: Commit each coherent task once it is complete and its subproject's validation passes; only the change's files, one concern per commit; issue commits end with `(#<issue number>)`.
- Push policy: Push each validated commit to `origin/main` automatically; a cloud session pushes `main` for a `runs: cloud` issue whose gates ran there. Cloud setup command: `bash scripts/cloud-setup.sh`.
- Cloud hand-off: on (owner, 2026-11-28).
- Rule questions: on
- Quick check: `python3 scripts/quick_check.py` (`tsc --noEmit` in the subprojects `gates.json` maps the changed paths to; `make lint` where a Makefile has one).
- Gates on CI: `ink-pages-core` by `.github/workflows/validate-ink-pages-core.yml` ([#905](https://github.com/martonpaulo/ink-tools/issues/905)), `ink-pages-wasm` by `.github/workflows/validate-ink-pages-wasm.yml` ([#969](https://github.com/martonpaulo/ink-tools/issues/969)), `renders` by `.github/workflows/validate-renders.yml` ([#604](https://github.com/martonpaulo/ink-tools/issues/604)), `handwriting-language` by `.github/workflows/validate-handwriting-language.yml`, `ink-tools-helper` by `.github/workflows/validate-ink-tools-helper.yml`: a cloud session cannot download their Android toolchain ([#628](https://github.com/martonpaulo/ink-tools/issues/628)).
- Interface paths: `plugins/*/App.tsx` by `RENDER_EVIDENCE=<dir> npm -C plugins/account-sync run renders` (light), `plugins/*/src/*.tsx` by `RENDER_EVIDENCE=<dir> npm -C plugins/account-sync run renders` (light), `packages/ui-kit/src/*.tsx` by `RENDER_EVIDENCE=<dir> npm -C plugins/account-sync run renders` (light), `apps/handwriting-language/src/*[!y].java` by `RENDER_EVIDENCE=<dir> node apps/handwriting-language/scripts/renders.cjs` (light), `apps/handwriting-language/src/*[!r]y.java` by `RENDER_EVIDENCE=<dir> node apps/handwriting-language/scripts/renders.cjs` (light), `apps/ink-pages/extension/page.*` by `RENDER_EVIDENCE=<dir> INK_PAGES_EXTENSION=<build> node apps/ink-pages/extension/test/renders.mjs`
- Product versioning: plugins and the Lingo app use SemVer with a numbered beta; the rule, tags and examples: [`docs/product.md`](docs/product.md#product-versioning) ([#155](https://github.com/martonpaulo/ink-tools/issues/155), [#157](https://github.com/martonpaulo/ink-tools/issues/157)). inkctl has versions of its own, tagged `inkctl-v<version>` ([#982](https://github.com/martonpaulo/ink-tools/issues/982)); the monorepo is unversioned.
- Merge policy: merge commits, so every branch commit reaches `main`.
- Commit subject: a commit made for an issue ends with `(#<issue number>)`, never the pull request's.
- Delete branches after merge: disabled
- Release, signing, and secret-storage policy: Per subproject, no monorepo-wide release; the owner publishes every stable version: [`docs/product.md` › Release channels](docs/product.md#release-channels).
- Skill packs: core, apple, design, release, supernote, web
- Skills baseline revision: `ebffaf1b7aa0d0fea4971c9656b4585625485af1`
- Skills baseline applied: `2026-12-16`
- Skills baseline divergence `ci-pipelines` at `a8860162fcbfea13bef7d090447a9ae08aa83ccb`: this is a monorepo of independent subprojects; CI lives at the root, one path-filtered workflow per subproject plus the shared ones that [`docs/architecture.md` › CI workflows](docs/architecture.md#ci-workflows) lists.
- Skills baseline divergence `single-project-layout` at `a8860162fcbfea13bef7d090447a9ae08aa83ccb`: the repository holds several independent subprojects, each with its own gate, listed in [`docs/architecture.md` › Repository layout](docs/architecture.md#repository-layout); the root file carries shared policy and a route map.
- Skills baseline divergence `gate-selector` at `ebffaf1b7aa0d0fea4971c9656b4585625485af1`: `scripts/gates.py` also names the device checks that wait for a build ([#310](https://github.com/martonpaulo/ink-tools/issues/310)).
- Skills baseline divergence `canonical-scripts:scripts/social-card.sh` at `ebffaf1b7aa0d0fea4971c9656b4585625485af1`: the script also keeps the master card in `design/social-card/` ([#462](https://github.com/martonpaulo/ink-tools/issues/462)) and runs outside a Mac.

Change an identifier or policy recorded above only through an explicit task describing the migration and its effects.

## Route map

Before editing under a path, read the file its row names. A module with rules of its own keeps them in its own `AGENTS.md` of at most 150 lines, beside a `CLAUDE.md` symlink, and has a row here; this file stays at most 200 lines and 24,000 bytes.

| Path | Read first |
| :--- | :--- |
| `plugins/account-sync/`, `plugins/device-link/`, `plugins/ink-tools-probe/`, `plugins/smart-pen/`, `plugins/lasso-actions/`, `plugins/puzzles/` | that plugin's own `AGENTS.md` (device plugins on sn-plugin-lib) and `docs/supernote.md` (device facts; add each new one there) |
| `cli/<name>/`: `cli/inkctl/` | that tool's own `AGENTS.md` (host-side tools) |
| `apps/<name>/`: `apps/handwriting-language/`, `apps/ink-tools-helper/`, `apps/ink-pages/`, `apps/ink-pages/extension/` | that app's own `AGENTS.md` (the sideloaded Android apps, Ink Pages' core, its browser extension) and `docs/supernote.md` (device facts) |
| `packages/` | `packages/README.md` and `docs/architecture.md` (shared packages) |
| `templates/` | `docs/product.md` (note templates, once one lands) |
| `docs/` | `docs/product.md` |

## Instruction hierarchy and sources of truth

- Follow the direct task, the most specific scoped instructions, this file, then general agreements. Read applicable instructions before editing.
- Code is evidence of current behavior, `AGENTS.md` is normative for process, and an approved specification for desired behavior. Expose divergence among them; never resolve it silently.
- When two sources disagree (issues, comments, this file, the agent's memory, the owner's current instruction), a newer trusted statement is the recommended side, never the decided one. Ask the owner before acting on either side and record the answer in the newer issue; `bench-agent-context` owns the precedence.
- Keep one canonical source per rule, as `bench-project-standards`'s `references/documentation-standard.md` defines; issues, code and tests cite a rule's ID, never its text.
- Do not turn analysis, research, or a read-only audit into implementation without authorization.
- The owner calls `bench-<verb>` and `bench-issue-*` by name; every other skill is internal: offer one in plain words, never by name.
- Be direct and evidence-based: state assumptions, risks, tradeoffs, blockers. Ask only about a material decision you cannot discover safely; otherwise make explicit, reversible assumptions.
- Give concise progress updates.

## Long-running operations

Long-running work follows `bench-project-standards`'s `references/long-running-operations.md`. A delegation brief states its concurrency budget; without one, the delegated agent spawns no sub-agents. Delegate only bounded, independent work that cannot race on shared writes; the parent keeps scope, verification and every mutation.

## Before editing

1. Check Git status and the current branch.
2. Search for the behavior, callers, tests, contracts, and nearby patterns; read only the chunks the change needs.
3. Distinguish verified facts, reasonable inferences, and unknowns, and define the source of truth before changing data or state.
4. When the project records an upstream or reference project, consult it before planning. When this project solves the problem differently, document the divergence and its reason.
5. Make a short plan only for complex, risky, ambiguous, or multi-file work.

## Scope, reuse, and implementation

- Ink Tools features use only public services and the user's own accounts, never one of the owner's private apps (Panoram, for one); every account connection is off until the person connects it in Settings, its row showing «Connect» ([`docs/plugin-scope.md`](docs/plugin-scope.md#rules-for-every-feature), owner, 2026-11-26).
- **Research before building**: search for existing tools first (device plugins, Supernote apps, GitHub, CLIs, services), study how the device and third-party software behave, and build new only for a named gap, as `bench-code-reuse` and `bench-code-third-party` define.
- **Public wording**: write device facts as [`docs/supernote.md` › Public wording](docs/supernote.md#public-wording) says; `scripts/public_wording.py` fails on the forbidden terms ([#408](https://github.com/martonpaulo/ink-tools/issues/408)).
- Preserve behavior outside the task and unrelated or uncommitted user changes.
- Follow the patterns this project already repeats. When a change would break a recorded pattern or establish a new one, stop and ask first, naming the existing pattern, the proposed one, and why the existing one does not fit.
- When a change sets or fixes a pattern, the same delivery adds the cheapest automatic check that guards it: a lint or type rule, a test over the repository, a gate script. A larger check becomes its own issue ([martonpaulo/skill-deck#732](https://github.com/martonpaulo/skill-deck/issues/732)).
- Prefer the smallest correct, readable, reversible solution that is cheap to operate.
- Disk, memory and downloads follow [`docs/product.md` › Constraints](docs/product.md#constraints) ([#485](https://github.com/martonpaulo/ink-tools/issues/485)).
- Keep one owner and one source of truth for each business rule, state, default, and copy value, outside presentation and adapter layers. Derive values instead of storing synchronized copies; model invalid states explicitly.
- Deliver large changes in reviewable, executable increments. Implement errors, states, accessibility, and tests with the behavior.
- Never return a success-shaped default (zero, an empty list, `ok`) for a value that failed or is missing; show or raise the failure. A result that is really empty stays empty ([#758](https://github.com/martonpaulo/skill-deck/issues/758)).

## Data, security, and destructive operations

- Distinguish canonical data, reconstructible cache, transient state, and preferences. Persist or synchronize only data that must survive or cross devices; a cache never becomes a source of truth.
- Use stable application-owned identifiers, and validate data at input and persistence boundaries.
- Change a relational schema only through an explicit, tested, versioned migration, never manually in production. Use transactions or atomic writes when partial failure could leave inconsistent state.
- Request only necessary permissions and scopes. Keep credentials, keys, signing material, personal data, and sensitive payloads out of the repository and logs.
- Use structured subprocess arguments and validate destinations, redirects, and untrusted inputs.
- Apply `bench-project-standards`'s `references/security-standard.md` to every change, plan and audit that touches a surface it covers; `docs/security.md` records each item's answer.
- Resolve an exact target before deletion, overwrite, interruption, or another hard-to-recover action. A clear request authorizes its exact resolved operation; ask again when the target is ambiguous, loss is difficult to recover, or effects exceed the named scope.
- Prefer recoverable deletion. Never perform broad cleanup without explicit authorization. Never force-push, except to purge sensitive data from a remote branch's history, on the owner's approval of that exact push, as `bench-github-publishing`'s section 2 defines.

## Product interface and accessibility

- Prefer native platform components and established patterns; custom UI must provide clear product value.
- Before changing an interface, a style, or a visual asset, name what the product should communicate and how it should feel, from the product definition and brand decisions, and judge visual and copy choices by that intent. When none is recorded, state the one you infer and ask before a consequential visual change.
- Define the layout and the loading, empty, error, disabled, and destructive states that apply. Include keyboard navigation, focus, screen-reader labels, scalable text, contrast, reduced motion, and non-color status cues in the same change.
- Build every interface to `bench-project-standards`'s `references/interface-standard.md`; an explicit owner request to do otherwise wins and is recorded where this project records decisions.
- Before showing an interface change to the owner, compare it side by side with its reference and take its sizes and colors from that reference, measured, as `bench-project-standards`'s `references/reference-comparison.md` defines. Interface reference: a reference app: the native platform for an app that runs on it, the web for a web app or page.
- Accessibility evidence: the view code, reviewed in each change; `docs/product.md` records the accepted gap under `## Accepted evidence gaps`. Manual screen-reader passes are not run and never block completion, as `bench-capture` defines ([martonpaulo/skill-deck#266](https://github.com/martonpaulo/skill-deck/issues/266)).
- Keep visible copy centralized and localized. Keep expensive work out of render paths and hot loops. Measure before claiming a performance problem.

## Code, comments, and documentation

- Write code, comments, commits, filenames, tests, configuration, and developer documentation in English; product copy follows the localization strategy. Write human-facing English in plain international English that non-native readers understand: precise verbs, no idioms, short sentences. Spell it American, in every text, document and new code name: color, gray, center, recognize (owner, 2026-12-15); a name the tablet or a public API fixes stays, an existing identifier changes only in a file edited anyway, and `scripts/american_english.py` fails on a British form in visible copy ([#932](https://github.com/martonpaulo/ink-tools/issues/932)).
- Prefer clear types and simple control flow.
- Comment non-obvious constraints, linking official documentation when a workaround must stay visible.
- Update the smallest canonical documentation section when a durable contract changes; never create empty documentation.
- Record a decision as the header of [`docs/decisions.md`](docs/decisions.md) says.
- Each limit the owner sets is one row of the product definition's `## Limits the owner set`, in the same commit; a relaxed limit keeps its row as «replaced» ([martonpaulo/skill-deck#738](https://github.com/martonpaulo/skill-deck/issues/738)).
- README: the recorded `Display name` is the H1. Links to the live project are allowed. The rest follows `bench-project-standards`'s `references/public-surface-style.md`.
- README Status values: `Stable`, `Beta`, `Coming soon`.
  How the README shows them, how the landing page's Download button carries them with no pill ([#787](https://github.com/martonpaulo/ink-tools/issues/787)), and when a tool is Broken: [`docs/product.md` › README tables](docs/product.md#readme-tables).
- Every fenced code block you create or materially edit has an explicit language identifier.
- Never mark an API, a flag or a behavior `implemented` without running it. Fix or drop a broken script; never ship it documented as working.
- Every issue or pull request reference in Markdown prose is a link to the issue's URL; code,
  quoted lines and quoted commit subjects stay as written. The `bench-setup` skill's `assets/issue_links.py` checks it in the gate.
- Preserve third-party licenses and notices in `NOTICE.md`. Maintain `CHANGELOG.md` when the project has public releases.

## Durable project learning

At wrap-up, propose recording a learning only when it is verified, specific to this project, likely
to recur, and not already recorded, as `bench-project-standards`'s `references/durable-learning.md`
defines. A command that failed twice for the same cause qualifies: record the cause and working form.
End each finding, here or in `martonpaulo/skill-deck` for one about Skill Deck itself, as
`bench-github-publishing` section 15 defines.

## Output shape and asking the owner

Shape every message and ask the owner as Skill Deck's global rules define (`global/AGENTS.md`, which `skd sync` links into every agent); the four kinds of request are in `bench-owner-questions`'s `references/attention-cards.md`. Do every action your tools allow instead of handing it to the owner; hand over only what the owner alone can do, as those rules list.

Project process rules (owner, 2026-11-16, [`docs/decisions.md`](docs/decisions.md#decision-index)):

- Every Ink Tools decision is asked and answered on the vision artifact (<https://claude.ai/artifact/KtFTFK5Wu46RZ2K7y8rDty>, store `choices`); the Inbox carries only actions.
- Tablet test rounds are batched: the agent drives every step over `inkctl`, and the owner does only the pen steps.
- Every test note and test file an agent puts on the tablet lives only under `Note/Tests/` (the Mac mirror's `Supernote/Note/Tests`); nothing is created, edited or left anywhere else on the tablet (owner, 2026-12-13).
- An issue whose code landed and whose only open lines need the tablet stays open with `status: needs-device-check` ([rule](docs/architecture.md#device-checks-and-layouts)).

## Configuration and repository hygiene

- Ignore secrets, local environments, logs, caches, and build output. Keep `.env.example` with every variable and a safe placeholder, and secrets only in the platform's secure store. Nothing new in `~` (`project-layout.md`).
- Add CI, dependency updates, release workflows, and signing only when distribution or risk requires them.
- The Validate workflow has no `pull_request_target` trigger and reads no stored secret, so it runs on a fork; the `validate-trust` check of `check_repository_conventions.py` fails either ([martonpaulo/skill-deck#801](https://github.com/martonpaulo/skill-deck/issues/801)).
- Workflows: one per subproject at the root, path-filtered, per the divergence `ci-pipelines`, plus `lab.yml` and `scan.yml`. A workflow outside `bench-setup`'s `references/ci-pipelines.md` is a recorded exception. A Node repository's `validate` script runs exactly what CI runs. Do not add an image-optimization bot.
- The agent rules live in `AGENTS.md`, the one real file; `CLAUDE.md` is a symlink to it. Do not create `GEMINI.md`, `.gemini/rules/agents.md`, or any other alias, and never commit `.claude/settings.local.json`.
- Change the repository `homepage` only as `bench-setup`'s `references/github-settings.md` describes.

## Tests and validation

- Add or update focused tests for changed behavior, regressions, persistence, migrations, security, and critical accessibility, at stable seams.
- Every test, fixture, example and demo or default data holds synthetic data only: no real person's name, address, email, username or account, least of all the owner's. Person-shaped data comes from one shared list in the project, in its order; add a person there, never at the call site.
- Gate selection, repository-wide checkers, the shared `bench-setup` copies (`text_check.py`, `run_suites.sh`, `dry_check.py`) and the shell rules: [`docs/architecture.md` › Gates and checks](docs/architecture.md#gates-and-checks); read it before changing a gate or a check.
- Run the smallest check while iterating; before a commit, run what [`docs/architecture.md` › Gates and checks](docs/architecture.md#gates-and-checks) says, and require zero failures and zero warnings.
- When a change alters behavior, run the real application with its native diagnostics and observe the changed behavior. Green tests are not seeing it run.
- Before investigating or reporting a suspected defect, read `docs/answered-suspicions.md`; after measuring one that is not a defect, add its row there, as `bench-setup`'s `references/product-definition.md` defines.
- Report skips, blockers, residual risk, what was verified manually, and what remains unverified.
- A piped check reports the last command's status: `npm run lint | tail -3` exits 0 when lint fails. Run a gating check unpiped or with `set -o pipefail`. A check whose exit code you did not observe has not run.
- Local browser tests follow `bench-setup`'s `references/browser-test-harness.md`.

## Artifacts and processes

- Temporary is the default; retention is an explicit exception. Remove only temporary files the current task created, keeping deliverables and failure evidence, never pre-existing artifacts, fixtures, baselines, or logs, and never version caches, logs, coverage, or build output.
- Stop only processes the session started, never the user's pre-existing ones.

## Git and releases

- Follow the recorded branch, commit, push, and version policies; leave unrelated changes untouched.
- Use English Conventional Commits, one per concern: `feat: add the export button (#54)`.
- Before a commit, push, published text or release upload, apply `bench-github-publishing` section 2.
- If commit or push fails, report the exact failure.
- Under direct push to the default branch, a red default branch is fixed at once by a new commit, never left for later.
- Close a `completed` issue with the closing comment `bench-github-publishing` defines.
- Release or change a version only when the task and recorded policy authorize it, through `bench-release`.

## Completion report

Lead with the outcome, in the output shape, and include:

- what changed and why, and the files touched;
- validation commands and results, with warnings, skips, and remaining risks;
- what running the application verified, and what remains unverified;
- each change to the owner's real state, and its restore with the diff result;
- each issue closed, with the resolving commit its closing comment names;
- each issue opened in the run;
- temporary artifacts kept or removed, commit, branch, push, and worktree status.
