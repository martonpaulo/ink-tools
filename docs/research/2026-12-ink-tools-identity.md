# How Ink Tools screens can look distinct from the tablet's own Settings

Status: research for [#859](https://github.com/martonpaulo/ink-tools/issues/859), 2026-12-15. A design study and
a decision request: no `packages/ui-kit` component changes before the owner chooses. Read from `main` at
`db7dafc`: `packages/ui-kit/README.md`, `packages/ui-kit/native-catalog.md`, `packages/ui-kit/src/TitleBar.tsx`,
every `plugins/*/App.tsx`, `apps/handwriting-language/src/`, `docs/decisions.md` and
[`2026-12-supernote-native-ui.md`](2026-12-supernote-native-ui.md). No tablet round was run for this note:
every judgment of how a mockup reads on e-ink is **[inference]** until the owner looks at it on the tablet.
Method: Workbench's interface design method, steps 1 to 9.

## Contents

- [The question](#the-question)
- [1. Inputs](#1-inputs)
- [2. Personas](#2-personas)
- [3. Journeys and the moments of confusion](#3-journeys-and-the-moments-of-confusion)
- [4. Pains to decisions](#4-pains-to-decisions)
- [5. Alternatives](#5-alternatives)
- [6. Disagreement with the current decision](#6-disagreement-with-the-current-decision)
- [7. Adversarial critique](#7-adversarial-critique)
- [8. Heuristic evaluation of the recommendation](#8-heuristic-evaluation-of-the-recommendation)
- [9. Sources and open questions](#9-sources-and-open-questions)
- [Recommendation](#recommendation)

## The question

The owner noticed that every Ink Tools plugin and app looks like the tablet's own Settings, and asked
whether this confuses people and needs another form. The Clarify of [#859](https://github.com/martonpaulo/ink-tools/issues/859) assumes the confusion is
about identity («where am I?»), not about the controls being hard to use. Step 3 checks that: every
moment of confusion found below is a «where am I» or «whose setting is this» moment; none is a control
that is hard to operate. The assumption holds.

## 1. Inputs

- The decision that every surface follows the tablet's native controls (2026-11-25,
  [#273](https://github.com/martonpaulo/ink-tools/issues/273)) and the one Settings standard (2026-12-09,
  [#772](https://github.com/martonpaulo/ink-tools/issues/772)): two panes, a section list with icons, native rows,
  native toasts.
- `TitleBar`: the native black band, the × at the leading edge and the title centered in the native size and
  regular weight. With `paneTitle` it reads «× Settings ‹ Page», the exact shape of the tablet's own
  Settings. Nothing on the band names Ink Tools.
- The measured native look: black on white, one sans family, 116 px bars, 147 px navigation rows with dotted
  rules and a 9 px selection bar, 164 px content rows with 2 px rules, switches with ON or OFF written.
- The complete set, read from the code: the Settings of Account Sync, Device Link, Lasso Actions (with Image
  Editing's editor and Choose Image, moved there by [#717](https://github.com/martonpaulo/ink-tools/issues/717)),
  Puzzles and Smart Pen; the Puzzles game view; the Handwriting Language app; ui-kit's loading, error and
  needs states (`ProblemView`, `WorkingStrip`, `StatusLine`). Left out: the Ink Tools Probe (a developer
  probe) and Note Editor (a Mac app with the Mac's look).

## 2. Personas

| Persona | Goal | Context | Comfort | Fear |
| :--- | :--- | :--- | :--- | :--- |
| The owner | Change one plugin option fast, between notes | Uses the tablet daily and builds the plugins | High | Changing the wrong thing, in the wrong place |
| A new user from the landing page | Set up Smart Pen after installing it | Knows the tablet's own Settings, not Ink Tools | Medium | Breaking the tablet; not knowing what is official |
| A returning user after a firmware update | Find why a feature stopped | Opens Settings by habit to fix it | Medium | Losing notes; not knowing whom to ask |
| A user who asks for help | Report a problem in a forum | Takes a screen capture and posts it | Low to medium | Being sent to the wrong support |

## 3. Journeys and the moments of confusion

Each pain is tagged with the rule it breaks.

1. **Opening a plugin's Settings from the sidebar.** The screen that opens has the band, two panes and rows of
   the tablet's own Settings. A person who opened it from a hurried tap cannot tell at a glance which one is
   open. Pain P1: no sign of the system the screen belongs to (Nielsen 1, visibility of system status; Krug,
   «where am I?»).
2. **Looking for a tablet setting.** The returning user wants the tablet's Wi-Fi or handwriting language and
   opens a plugin by mistake, or the other way round: looks for Smart Pen's Gestures in the tablet's Settings.
   Pain P2: weak information scent between two lookalike hierarchies (information scent; Nielsen 4,
   consistency, here working against the user).
3. **Reading a toast.** A passing result is a native toast. «Saved» from a plugin and from the tablet are the
   same. Pain P3: the source of a message is unknown (Nielsen 9, help users recognize and recover; error-message
   guidelines: name who speaks).
4. **A needs or error state.** ui-kit's `ProblemView` explains a firmware problem in the native look. The new
   user reads it as a tablet error and fears for the tablet. Pain P4: a third-party problem reads as a system
   fault (error-message guidelines: say whose problem it is and what still works).
5. **A screen capture in a forum.** The helper cannot see that the capture is from Ink Tools and answers with
   tablet advice. Pain P5: the screen does not identify its maker (Nielsen 10, help and documentation).
6. **The Puzzles view and Lasso Actions' editor.** Full-screen views with the native band and a plain title
   («Sudoku»). Pain P6, weaker: a person may think the game is the vendor's own (P1 again, low severity).
7. **The Handwriting Language app.** It is a separate Android app with the same native band; the same pain as
   P1 when it is opened from the app list.

No moment of confusion comes from a control that is hard to use: the native rows, switches and pagers are the
part people already know. This supports keeping the controls and adding identity.

## 4. Pains to decisions

| Pain | Who | Decision that removes it |
| :--- | :--- | :--- |
| P1 no sign of the system | all | Name Ink Tools on every screen, where the eye lands first: the band |
| P2 lookalike hierarchies | returning user, owner | The same identity in the section list and the band, so the two trees read apart |
| P3 unknown toast source | all | A toast from Ink Tools carries the mark or the name |
| P4 plugin problem read as tablet fault | new user | `ProblemView` names Ink Tools and the plugin as the speaker |
| P5 captures without a maker | user who asks for help | The identity is inside the captured screen, not only in a launcher icon |
| P6 full views read as the vendor's | all, low | The full-screen band carries the same identity |

## 5. Alternatives

Each alternative has mockups of one Settings screen (Smart Pen) and one full-screen view (a puzzle) at the
Manta (1920 x 2560 px) and Nomad (1404 x 1872 px) sizes, in [`../design/ink-tools-identity/`](../design/ink-tools-identity/).
The mark in them is a placeholder: a nib drawn in black, not a finished logo. Scores: 0 worst to 3 best.

| Alternative | Reference | P1 | P2 | P3 | P4 | P5 | Familiar | E-ink legibility | No new learning | Total |
| :--- | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| A. Native, unchanged | today's screens | 0 | 0 | 0 | 0 | 0 | 3 | 3 | 3 | 9 |
| B. Identity header: mark and «Ink Tools» on the band's leading edge | the tablet's Sticker plugin title; Android apps that keep system controls and show their own name | 3 | 2 | 1 | 2 | 3 | 3 | 3 | 3 | 20 |
| C. Persistent mark in a fixed corner | KOReader's own chrome on e-ink readers | 2 | 1 | 2 | 1 | 2 | 3 | 2 | 3 | 16 |
| D. Own visual language: white band with a thick rule, bold left title, grouped rounded cards | Kindle and Kobo apps beside their device Settings | 3 | 3 | 2 | 2 | 3 | 1 | 2 | 1 | 17 |
| E. Name prefix: «Ink Tools › Smart Pen» as the title | Settings panes of third-party apps in macOS System Settings | 2 | 2 | 0 | 1 | 2 | 3 | 3 | 3 | 16 |

Mockups, Settings at Manta and Nomad, then the puzzle at Manta and Nomad:

- A: [settings Manta](../design/ink-tools-identity/a-native-settings-manta.svg), [settings Nomad](../design/ink-tools-identity/a-native-settings-nomad.svg), [puzzle Manta](../design/ink-tools-identity/a-native-puzzle-manta.svg), [puzzle Nomad](../design/ink-tools-identity/a-native-puzzle-nomad.svg)
- B: [settings Manta](../design/ink-tools-identity/b-identity-header-settings-manta.svg), [settings Nomad](../design/ink-tools-identity/b-identity-header-settings-nomad.svg), [puzzle Manta](../design/ink-tools-identity/b-identity-header-puzzle-manta.svg), [puzzle Nomad](../design/ink-tools-identity/b-identity-header-puzzle-nomad.svg)
- C: [settings Manta](../design/ink-tools-identity/c-persistent-mark-settings-manta.svg), [settings Nomad](../design/ink-tools-identity/c-persistent-mark-settings-nomad.svg), [puzzle Manta](../design/ink-tools-identity/c-persistent-mark-puzzle-manta.svg), [puzzle Nomad](../design/ink-tools-identity/c-persistent-mark-puzzle-nomad.svg)
- D: [settings Manta](../design/ink-tools-identity/d-own-language-settings-manta.svg), [settings Nomad](../design/ink-tools-identity/d-own-language-settings-nomad.svg), [puzzle Manta](../design/ink-tools-identity/d-own-language-puzzle-manta.svg), [puzzle Nomad](../design/ink-tools-identity/d-own-language-puzzle-nomad.svg)
- E: [settings Manta](../design/ink-tools-identity/e-name-prefix-settings-manta.svg), [settings Nomad](../design/ink-tools-identity/e-name-prefix-settings-nomad.svg), [puzzle Manta](../design/ink-tools-identity/e-name-prefix-puzzle-manta.svg), [puzzle Nomad](../design/ink-tools-identity/e-name-prefix-puzzle-nomad.svg)

Why the losers lose:

- **A** removes none of the pains; it wins only on what B keeps too.
- **C** puts the mark where the eye lands last (bottom corner), and on the Nomad the corner competes with the
  `Pager`; a small mark in a corner also falls under the touch-target and minimum-size rules if anyone taps it.
- **D** is the most distinct, but it throws away the familiarity the owner chose on 2026-11-25, makes people
  learn a second look, and its gray inner rules and rounded groups need a new set of ui-kit components and
  render rules: a large cost for a gain B gets mostly for free.
- **E** is cheap, but the prefix takes the band's width: on the Nomad «Ink Tools › Lasso Actions» crowds the
  centered title and the trailing action («Sync Now»), and it does nothing for toasts.

## 6. Disagreement with the current decision

The 2026-11-25 decision says every surface follows the native controls. The study does not disagree with the
controls; it disagrees with the band being an exact copy. The native band carries the vendor's identity by
position alone, so copying it also copies the identity. The recommendation keeps every native control and
changes only what the band and the messages say.

## 7. Adversarial critique

Weaknesses of the first draft of B, and what each changed:

1. **The wordmark crowds the Nomad band** (Fitts, Tesler): at 1404 px the mark, «Ink Tools» and a centered long
   title can meet. Change: the wordmark is the `caption` size (41 px), the title stays centered on the full width
   as `TitleBar` does today, and below a measured width the wordmark drops and only the mark stays.
2. **The mark near the × could read as a second button** (Norman, signifiers): change: the mark takes no tap and
   sits after the × with a gap wider than the × itself.
3. **A white mark on black may smear on e-ink** (WCAG 1.4.11 contrast is met, but e-ink ghosting is not
   measured): change: the mark is a solid shape with one thick cut, no thin line, no gray.
4. **Toasts stay unnamed** (P3): the band alone does not cover them. Change: B also prefixes a toast that does not
   already name its plugin with the plugin's name, which `toast.ts` can do in one place.
5. **`ProblemView` stays ambiguous** (P4): change: its first line names the plugin and Ink Tools as the speaker.
6. **Hick's law on the section list**: adding a mark to each section row would slow the scan; change: the list
   stays as it is.
7. **Goal-gradient**: none of this delays a task; no step is added. WCAG 4.1.3 (status messages): the named toast
   still reaches assistive technology as one status.

## 8. Heuristic evaluation of the recommendation

Severity 0 (none) to 4 (catastrophe), for B with the critique's changes:

| Nielsen heuristic | Finding | Severity |
| :--- | :--- | :-: |
| 1 Visibility of system status | Every screen and toast says Ink Tools | 0 |
| 2 Match with the real world | The name people install is the name they see | 0 |
| 3 User control and freedom | The × stays where it was | 0 |
| 4 Consistency and standards | Controls stay native; only the band differs | 1 |
| 5 Error prevention | Fewer wrong-place visits; not measured | 1 |
| 6 Recognition over recall | The mark is learned once and seen everywhere | 0 |
| 7 Flexibility and efficiency | No change | 0 |
| 8 Aesthetic and minimalist design | One mark and one word added to the band | 1 |
| 9 Recognize and recover from errors | Problems name who speaks | 0 |
| 10 Help and documentation | Captures in forums identify Ink Tools | 0 |

No item reaches severity 2, so no issue follows from this evaluation.

## 9. Sources and open questions

Sources: Jakob Nielsen, «10 Usability Heuristics for User Interface Design» (Nielsen Norman Group, 1994, updated
2020); Steve Krug, «Don't Make Me Think» (3rd edition, 2014), the «where am I?» trunk test; Peter Pirolli and
Stuart Card, «Information Foraging» (1999); Don Norman, «The Design of Everyday Things» (2013); WCAG 2.2 success
criteria 1.4.11 and 4.1.3; the measured native look in [`2026-12-supernote-native-ui.md`](2026-12-supernote-native-ui.md).

Open questions:

- The mark itself: the mockups use a placeholder nib; a final mark is its own design work.
- How each alternative reads on e-ink, ghosting included: judged by the owner on the tablet ([#859](https://github.com/martonpaulo/ink-tools/issues/859)'s human check).
- Whether the Handwriting Language app, an Android app with its own launcher icon, needs the wordmark or only the
  mark.

## Recommendation

**B, the identity header, with the critique's changes.** Keep every native control; add the Ink Tools mark and,
where the width allows, the word «Ink Tools» at the band's leading edge after the ×; name the plugin in a toast
that does not name it; let `ProblemView` name its speaker.

What it would change in `packages/ui-kit`: `TitleBar.tsx` (the mark and wordmark, the narrow-width rule),
`toast.ts` (the plugin name), `ProblemView.tsx` (the speaker line), one new mark drawing in `src/` with its render
test, and `README.md` › Layout. It refines, and does not replace, the decision of 2026-11-25
([#273](https://github.com/martonpaulo/ink-tools/issues/273)): its row would gain «the band names Ink Tools».
The 2026-12-09 Settings standard ([#772](https://github.com/martonpaulo/ink-tools/issues/772)) stays as it is.
