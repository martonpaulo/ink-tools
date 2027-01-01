# Handwriting recognition for Esperanto, Moon type and later scripts

Status: research for [#873](https://github.com/martonpaulo/ink-tools/issues/873), 2026-12-26.
The study itself touched no tablet; § 6 row 1, Esperanto with no pen, ran on the tablet on
2026-12-30 ([results](#results-of-row-1-2026-12-30)); row 2, the Moon letters, ran on 2026-12-31
([results](#results-of-row-2-2026-12-31)), and row 3 did not run. It builds on [`2026-11-handwriting-language.md`](2026-11-handwriting-language.md) and
[`2026-11-handwriting-language-route.md`](2026-11-handwriting-language-route.md).

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** run or read in this study or in
an earlier note it names; **[official]** the vendor's or the author's own documents; **[inference]**
reasoned, not run.

## Contents

- [Answer in short](#answer-in-short)
- [1. How the tablet recognizes handwriting today](#1-how-the-tablet-recognizes-handwriting-today)
- [2. Esperanto](#2-esperanto)
- [3. Moon type](#3-moon-type)
- [4. Engines side by side](#4-engines-side-by-side)
- [5. One path for a later language or script](#5-one-path-for-a-later-language-or-script)
- [6. Measurements left for a tablet round](#6-measurements-left-for-a-tablet-round)
- [Recommendation](#recommendation)
- [Outcomes](#outcomes)
- [Sources](#sources)

## Answer in short

- The tablet has one engine, MyScript iink, with 66 languages, one at a time, chosen by one global
  file. Esperanto is not one of them, and no plugin call takes a language [measured, official].
- **Esperanto:** the tablet's engine cannot learn a new language from us. Its language resources
  belong to the vendor, and a custom word list needs MyScript's own SDK and license. The cheap path
  is to write Esperanto in a Latin language the tablet has and fix the result in Ink Tools: the
  x-system («cx» for «ĉ») maps by rule, and lost accents («cu» for «ĉu») are fixed against an
  Esperanto word list that the existing language pack pipeline can build. Google ML Kit Digital Ink
  reads Esperanto (`eo`) itself, but it is a closed Google library of about 14 MB plus about
  20 MB per language, and it sends usage data to Google. On the tablet (2026-12-30), `pt_BR`,
  `es_ES` and `en_US` returned none of the six letters; each came back as a near Latin letter or
  pair, close enough for the correction to work from [measured, § 6].
- **Moon type:** Moon is not in Unicode, has 26 letters of lines, curves and angles, and its letters
  differ by orientation. Smart Shapes' recognizer knows only five shapes, so it cannot read Moon as
  it is. A small template recognizer of the $-family ($P or $Q, New BSD license, no model file)
  reads one Moon letter per group of strokes from the stroke points a plugin already reads, and
  gives the Latin letter, which the Moon Uniform font shows as Moon again. On 26 letters written
  with the pen, the tablet's engine read 4 and our $Q recognizer 22 [measured, § 6].
- **Later scripts:** one shared rule per script: the tablet's engine when the language is one of
  the 66; the closest Latin language plus a correction for a Latin language outside them; a
  template recognizer for a small alphabet of shapes; a second engine only for a large or cursive
  script, and only on the owner's yes.
- **Recommendation:** measure first (one round, no pen for Esperanto, one pen step for Moon), then
  build the Esperanto correction and the Moon template recognizer. Do not add ML Kit now.

## 1. How the tablet recognizes handwriting today

| Question | Answer | Mark |
| :--- | :--- | :--- |
| The engine | MyScript iink, inside the firmware's Note app and keyboard | [measured, [`2026-11-handwriting-language.md` § 1](2026-11-handwriting-language.md#1-where-the-language-lives)] |
| The languages | 66, the same list as MyScript Notes: no Esperanto. The owner's tablet holds six packs (`en_US`, `es_ES`, `pt_BR`, `zh_CN`, `zh_TW`, `ja_JP`), 15 to 18 MB for each Latin one | [official] MyScript Notes list, read 2026-12-26; [measured, § 7 of that note] |
| Where the packs come from | The Settings app downloads them into `/sdcard/.data/dictionary/resources/`; the vendor ships them, and no public format or tool makes a new one | [measured]; [inference] for the format |
| The active language | One empty file named by its code in `/sdcard/.data/dictionary/default/`; Handwriting Language (`apps/handwriting-language`) and `inkctl lang set` switch it among the installed packs | [measured, [`2026-11-handwriting-language-route.md`](2026-11-handwriting-language-route.md)] |
| What Ink Tools calls | `recognizeElements` (sn-adapter's `official/lasso.ts`), used by Lookup's lasso query (`ink-core`'s `lasso.ts`), Headings, and the Puzzles «Check» (`puzzle-core`'s `check/read.ts`). It has no language parameter | [measured] code on `main`; [official] SDK |
| Lassoed text into a text box | The tablet's own «Recognize as Text»: Lasso Actions' «Convert to Text» was removed for it ([#609](https://github.com/martonpaulo/ink-tools/issues/609)) and Real-Time Text was replaced by a one-tap text box ([#930](https://github.com/martonpaulo/ink-tools/issues/930), [#934](https://github.com/martonpaulo/ink-tools/issues/934)) | [measured] `plugins/lasso-actions/AGENTS.md`, `plugins/smart-pen/AGENTS.md` |
| Stroke points | A plugin reads a stroke's points in page pixels (`strokePoints`, sn-adapter); Smart Shapes recognizes its shapes from them in pure TypeScript | [measured] `plugins/smart-pen/src/modules/shapes/` |
| Synthetic ink | `inkctl ink write` draws text as strokes, and the tablet's recognition reads them: «maçã» read as «maçã» in `pt_BR` | [measured, [`../supernote.md`](../supernote.md)] |

So Ink Tools can add recognition in two places only: after the tablet's engine, on the text it
returns, or beside it, on the stroke points.

## 2. Esperanto

Esperanto writes 28 letters: 22 Latin letters (no q, w, x or y) and six of its own, «ĉ ĝ ĥ ĵ ŝ ŭ».
CLDR's `eo` exemplar set lists exactly these; its `index` set has no «Ŭ», so a word search grid
built from it would fold «ŭ» to «U» [measured, CLDR `cldr-json` `main/eo/characters.json`,
2026-12-26]. The spelling is regular. Two ASCII forms are in common use: the x-system
(«cx gx hx jx sx ux») and the h-system («ch gh hh jh sh u») [inference].

| Route | Can it work? | Cost | Mark |
| :--- | :--- | :--- | :--- |
| A new pack for the tablet's engine | **No.** MyScript lists no Esperanto. The packs and the engine are licensed to the vendor; a new resource needs MyScript's SDK and a license of our own, and the Settings app lists only its own codes | — | [official] MyScript Notes list; [inference] license and Settings |
| A custom word list in the tablet's engine | **No, in practice.** MyScript compiles a «Text Lexicon» with its SDK's `RecognitionAssetsBuilder` and a `.conf` line, inside an engine that holds a MyScript certificate. A forum report says words with letters outside the language's alphabet (Croatian in `en_US`) were not recognized. Writing into `/sdcard/.data/dictionary/conf/` would also change vendor files that every app reads | — | [official] MyScript custom recognition guide and forum; [inference] the rest |
| A close language plus corrections in Ink Tools | **Yes.** The person writes in `pt_BR`, `es_ES` or `en_US`. A pure function turns the x-system into the six letters by rule. A word list turns a word that lost its accent («cu», «gis») into the listed word («ĉu», «ĝis») | One small `ink-core` function and an Esperanto pack (CLDR `eo`, Tatoeba `epo`, wiktextract), which `packages/puzzle-core/scripts/build_pack.py` builds with no code per language | [measured] the pipeline built six languages that way ([`2026-11-language-packs.md`](2026-11-language-packs.md)); [inference] for Esperanto |
| Ink Tools' own engine: Google ML Kit Digital Ink | **Yes**, it lists Esperanto (`eo`). An Android library, so it lives in Handwriting Language or a plugin's native module | The library file is 13.9 MB; each language model about 20 MB, downloaded from Google; Android API 23 or later. It depends on Play services client libraries, and whether the download works on the tablet is not measured | [official] ML Kit guide and base models list, read 2026-12-26; [measured] the `.aar` size, 13,912,147 bytes, `dl.google.com`, 2026-12-26 |

Two facts were open. The first is measured (§ 6, 2026-12-30): no installed language returns any
of the six letters, though each pack's `.conf` turns on MyScript's `EnableAlienCharacters`
[measured, earlier note]; each letter comes back as a near Latin letter or pair. The second, how
many Esperanto words come back right after the correction, is the test set of
[#1043](https://github.com/martonpaulo/ink-tools/issues/1043).

ML Kit has two more costs. Its terms forbid taking the library apart and let Google collect usage
metrics, which `docs/security.md` and the privacy policy would have to say [official ML Kit
terms]. And Ink Tools is under `GPL-3.0-or-later`: a GPL app that ships a closed library needs an
added permission from the code's copyright holders [inference; not legal advice].

## 3. Moon type

Moon is a raised alphabet for blind readers. Its letters are lines, curves and angles, and more
than half of them look like the print letter. Grade 1 has one sign per Latin letter (26); Grade 2
adds contractions. It is written left to right today. It is not in Unicode: a preliminary proposal
exists only [official Wikipedia summary and Duxbury's Moon manual, read 2026-12-26].

So recognized Moon is Latin text. The Note app already shows Latin text as Moon signs: a text box
in the `MoonUniform` font did so on the owner's tablet [measured, [`../supernote.md`](../supernote.md),
2026-11-25].

| Route | Can it work? | Cost | Mark |
| :--- | :--- | :--- | :--- |
| The tablet's engine reads Moon as Latin letters | **In part.** The letters that look like print may come back right; the others will not, since the engine knows only the 66 languages' letters | None to try | [inference]; measured by § 6 |
| Smart Shapes' recognizer | **No, as it is.** It classifies one stroke as a rectangle, square, circle, triangle or arrow, and keeps it as ink otherwise. Moon needs about 26 classes that differ by orientation. Its resampling and corner count are reusable | — | [measured] `plugins/smart-pen/src/modules/shapes/recognize.ts` |
| A $-family template recognizer ($P or $Q) | **Yes.** $P compares a group of strokes as a cloud of points with each stored template and returns the nearest. It does not turn shapes to one angle, so Moon's rotated letters stay apart. $Q is the same method made faster for small devices. Both are a few hundred lines with no model file, under the New BSD license | One shared TypeScript module; templates as point lists, drawn once in code like `inkctl ink write`'s letters, a few kilobytes | [official] the $P and $Q pages, read 2026-12-26; [inference] size |
| Zinnia (SVM) | Possible, but too heavy here: a C++ library (New BSD) with a model to train, and the plugin toolchain has no C++ cross-compiler | A native build | [official] Zinnia page; [measured] toolchain, earlier note § 3 |

The person writes one Moon letter per group of strokes; a gap between groups ends a letter, and a
wider gap ends a word, as Smart Pen's word grouping already measures gaps [inference]. The owner's
own handwriting stays a local measurement and is never a committed fixture: the templates and the
tests use synthetic strokes, as `puzzle-core`'s ink check does with `inkctl ink write`'s glyphs.

## 4. Engines side by side

| Engine | License | Size | Reads | Runs |
| :--- | :--- | :--- | :--- | :--- |
| MyScript iink (the tablet's) | Proprietary, licensed to the vendor | 15 to 18 MB per Latin pack [measured] | The 66 languages, one at a time | In the firmware; `recognizeElements` |
| Google ML Kit Digital Ink | Proprietary: ML Kit terms and the Google APIs terms | 13.9 MB library [measured] + about 20 MB per language [official] | Over 300 languages and scripts, Esperanto among them | Android API 23 or later; models downloaded from Google |
| $P / $Q | New BSD | Code only; templates of a few KB [inference] | Any small set of shapes we draw templates for | Pure TypeScript in a plugin |
| Zinnia | New BSD | Library plus a trained model; not measured | Any character set it is trained on | C++, needs a native build |

## 5. One path for a later language or script

Each language or script takes the first row that fits:

| Kind | Path | Cost of one more |
| :--- | :--- | :--- |
| One of the tablet's 66 languages | Install its pack in Settings; switch with Handwriting Language | None |
| A Latin-script language outside the 66 | Write in the closest installed language; correct with its pack's word list and, when it has one, its ASCII transliteration rule | One pack build and one rule table, if any |
| A small alphabet of shapes (Moon, a shorthand, a constructed script) | Templates in the shared recognizer; the result as Latin text or as the script's Unicode letters, and a font that shows them | One template table and its tests |
| A large or cursive script outside the 66 | A second engine (ML Kit) in Handwriting Language, only on the owner's yes to its terms, size and data | The engine once, about 20 MB per language |

The language registry ([#500](https://github.com/martonpaulo/ink-tools/issues/500)) and the pack
store ([#503](https://github.com/martonpaulo/ink-tools/issues/503)) already own the language list
and the downloads; each row above adds only what it lacks [inference].

## 6. Measurements left for a tablet round

All on a note under `Note/Tests/`, then the language set back to the one found.

1. Esperanto with no pen, in each installed Latin language:

   ```sh
   inkctl lang get
   inkctl note new "Note/Tests/Esperanto 873.note"
   inkctl lang set pt_BR
   inkctl ink write "ĉu vi ŝatas ĵaŭdon" --at 200 400
   inkctl lasso rect X Y W H
   inkctl lasso press "Recognize as Text"
   inkctl tap 58 213
   inkctl note element "Note/Tests/Esperanto 873.note" --page 1 --num K
   ```

   Repeat with `es_ES` and `en_US`, and with the x-system («cxu vi sxatas jxauxdon»). `X Y W H` is
   the written ink's rect: `lasso last-insert` takes only the last letter. The new text box stays
   in edit mode, so it has no element number until a tap on the toolbar's pen tool ends it. `K` is
   the box's number, one to four past the last stroke's, so read a few. It settles what each
   language returns for the six letters, and so whether the rule and the word list are enough.
   `ink write` draws the breve of «ŭ» since this study.
2. Moon type, one pen step: the owner writes the 26 Moon letters once in a test note, one per
   group. Then, with no pen, `inkctl lasso rect X Y W H` around each letter, `inkctl lasso press
   "Recognize as Text"` and `inkctl note element` read what the tablet's engine returns, and
   `inkctl ink save FILE` keeps each letter's strokes on the computer only, to measure the
   template recognizer's rate. It settles how many Moon letters the tablet's engine already reads.
3. ML Kit, only if row 1 fails: a throwaway build of Handwriting Language that downloads the `eo`
   model, with `inkctl wait log` on its download line. It settles whether the model downloads on a
   tablet without Google Play.

### Results of row 1, 2026-12-30

[measured] on the owner's Manta, firmware `Chauvet.E103.2612031001.2605_release`, in
`Note/Tests/Esperanto 873 2026-12-30.note`, as row 1 lists. The ink is `inkctl ink write`'s
synthetic letters at an x-height of 60 px (45 px for the x-system rows, which were too wide at 60),
not a hand; a person's writing may read better or worse. The language was `pt_BR` before and
after the round.

| Language | Written | The tablet's text |
| :--- | :--- | :--- |
| `pt_BR` | ĉu vi ŝatas ĵaŭdon | Eu vi satas jaúdon |
| `pt_BR` | ĉu ĝi ŝatas eĥon ĵaŭde | Eu gisatas etion jaúde |
| `pt_BR` | cxu gxi sxatas ehxon jxauxde | exu gxisxatas etixon jxaux de |
| `es_ES` | ĉu ĝi ŝatas eĥon ĵaŭde | En ji satas etion jaúde |
| `es_ES` | cxu gxi sxatas ehxon jxauxde | exugxi sxatas ehxon jxaux de |
| `en_US` | ĉu vi ŝatas ĵaŭdon | Eu visatas jaudon |
| `en_US` | ĉu ĝi ŝatas eĥon ĵaŭde | cugisatasetionjau.de |
| `en_US` | cxu gxi sxatas ehxon jxauxde | exu gxi sxatas etixon jxauxde |
| `pt_BR`, control | cada coisa tem hora | cada coisa tem hora |

- No language returned any of the six letters. «ŭ» came back as «ú» in `pt_BR` and `es_ES` and as
  «u» in `en_US`; «ĉ» as «E» or «e», once «c»; «ĝ» as «g», as «j» in `es_ES`; «ĥ» as «t» or «ti»;
  «ĵ» as «j»; «ŝ» as «s».
- In the x-system the «x» survives in every language, but «cx» came back as «ex» in all three, and
  «hx» as «tix» in `pt_BR` and `en_US`. Esperanto puts an «x» only after «c g h j s u», so an «x»
  after any other letter marks a misread pair, and «ú» is never Esperanto [inference]: both map by
  rule. A lost hat («s» for «ŝ», «E» for «ĉ») needs the word list.
- Spaces drift: words join («gisatas», all of the second `en_US` row) or split («jaux de»), so the
  correction must also split and join words against the word list.
- The control row reads right, so `ink write`'s plain «c» is readable, and «cx» read as «ex» is the
  engine's choice [inference].
- Row 3 did not run: row 1 does not fail outright, since every word came back within about two
  letter edits and a space of its Esperanto form [inference]. ML Kit stays the fallback if
  [#1043](https://github.com/martonpaulo/ink-tools/issues/1043)'s test set shows the correction
  falls short.

### Results of row 2, 2026-12-31

[measured] on the same Manta and firmware. The owner wrote the 26 Moon letters once with the pen, each
under its printed Moon Uniform model. The tablet read a copy of that note, in `pt_BR`: a lasso around
each letter, then «Recognize as Text». `recognizeMoonLetter` of ink-core read the same strokes on the
computer. The strokes stay on the computer and are in no file here.

| Reader | Right of 26 | Wrong | Nothing |
| :--- | :--- | :--- | :--- |
| The tablet's engine | 4: C, N, V, Z | 5: A as «^», G as «1», H as «①», I as «l», M as «7» | 17 |
| Our $Q recognizer | 22 | 4: B as L, E as F, F as E, J as Y | 0 |

- For the 17 letters, a second try gave the same: the engine's own log says `recoResult:null`. O and L,
  which look like print letters, are among them. A letter counts as right in either case.
- So the tablet's engine cannot read Moon letter by letter, and the template recognizer of
  [#1041](https://github.com/martonpaulo/ink-tools/issues/1041) is the way.
- The four mistakes of $Q are pairs that differ by a round or a sharp corner. Half circles in the
  hooks of B, F, G and J, as the font draws them, gave 21 alone and 22 beside today's templates.
- One person wrote each letter once, so the rates are a first reading, not a mean.
- `es_ES` and `en_US` were not tried.

## Recommendation

Build Esperanto as «write in a Latin language, correct in Ink Tools», and Moon type as a small
template recognizer, after one measurement round. Do not add a second engine now. This keeps every
new part in pure TypeScript with no new dependency, no new download from a third party and no
change to the tablet's own files. The best reason against: the correction can only fix what the
engine returns; if `pt_BR` turns «ĉ» into a random letter, the word list carries all the weight,
and ML Kit may then be the only good Esperanto reader. The round in § 6 settles that before any
build. Accepting this also changes the line «Esperanto is out of scope» in
[`../plugin-scope.md`](../plugin-scope.md#lingo-app) (owner,
[#151](https://github.com/martonpaulo/ink-tools/issues/151)), which the owner's 2026-12-14 request
reopens.

## Outcomes

- `inkctl ink write` could not draw «ŭ», so no round could measure Esperanto with no pen: fixed
  here. It now draws the breve, tested in `cli/inkctl/tests/inkctl.test.sh`.
- [#1039](https://github.com/martonpaulo/ink-tools/issues/1039): measure how the tablet reads
  Esperanto and Moon type. One round over `inkctl` as § 6 lists, the Moon letters the only pen
  step; it gates the next three.
- [#1040](https://github.com/martonpaulo/ink-tools/issues/1040): build an Esperanto language pack.
  `build_pack.py --language eo` from CLDR, Tatoeba `epo` and wiktextract, published as the other
  packs are.
- [#1043](https://github.com/martonpaulo/ink-tools/issues/1043): turn the x-system and lost accents
  into Esperanto letters. A pure `ink-core` function over recognized text with the Esperanto pack's
  words; the owner picks where it shows.
- [#1041](https://github.com/martonpaulo/ink-tools/issues/1041): read Moon type with a template
  recognizer. A shared $Q module with Moon's 26 letters drawn as synthetic templates; returns Latin
  letters for a Moon Uniform text box.
- The owner accepted the recommendation on 2026-12-29 (INKT-33 A), and
  [`docs/plugin-scope.md` › Lingo app](../plugin-scope.md#lingo-app) now has Esperanto in scope as
  a correction. § 6 row 1 ran on 2026-12-30 and row 2, the Moon letters, on 2026-12-31,
  under [#1039](https://github.com/martonpaulo/ink-tools/issues/1039).
- nothing to adopt: a new pack or word list inside the tablet's engine, since its resources and SDK
  are MyScript's and licensed to the vendor; Zinnia, since it needs a native C++ build; ML Kit for
  now, since its terms, size and data cost are not needed until the round shows the correction fails.

## Sources

All read on 2026-12-26.

- Unicode CLDR, [`main/eo/characters.json`](https://github.com/unicode-org/cldr-json/blob/main/cldr-json/cldr-misc-full/main/eo/characters.json): Esperanto's exemplar and index letters.
- MyScript, [Available languages in MyScript Notes](https://help.myscript.com/notes/overview/available-languages/): the 66 recognition languages, no Esperanto.
- MyScript, [Custom recognition](https://developer.myscript.com/doc/interactive-ink/4.5/android/advanced/custom-recognition/) and [Build custom resources](https://developer.myscript.com/doc/interactive-ink/3.0/android/advanced/build-custom-resources): the «Text Lexicon» built with the SDK (pages render in the browser; their titles and the forum below were read).
- MyScript developer forum, [How to reference custom lexicon directory](https://developer-support.myscript.com/support/discussions/topics/16000032370): a lexicon is one word per line, added by `AddResource` in a `.conf`.
- MyScript, [Multilingual text recognition arrives in iink SDK 4.3](https://myscript.com/blog/multilingual-text-recognition-arrives-in-iink-sdk-4-3): a newer engine reads seven Latin languages at once, not Esperanto.
- Google, [Recognizing digital ink with ML Kit on Android](https://developers.google.com/ml-kit/vision/digital-ink-recognition/android): `com.google.mlkit:digital-ink-recognition:19.0.0`, API 23, about 20 MB per language.
- Google, [Digital ink base models](https://developers.google.com/ml-kit/vision/digital-ink-recognition/base-models): Esperanto, Latin script, `eo`.
- Google, [ML Kit terms](https://developers.google.com/ml-kit/terms): the Google APIs terms, on-device processing, usage metrics sent to Google, no taking the library apart.
- Google Maven, `digital-ink-recognition-19.0.0.aar` and its `.pom` on `dl.google.com`: 13,912,147 bytes; depends on `play-services-base` and Firebase components.
- University of Washington, [$P Point-Cloud Recognizer](https://depts.washington.edu/acelab/proj/dollar/pdollar.html) and [$Q](https://depts.washington.edu/acelab/proj/dollar/qdollar.html): New BSD license.
- [Zinnia](https://taku910.github.io/zinnia/): online handwriting recognition with SVMs, trainable, New BSD license, no model included.
- Wikipedia, [Moon type](https://en.wikipedia.org/wiki/Moon_type), and Duxbury Systems, [What Is Moon?](https://duxburysystems.com/documentation/dbt12.5/miscellaneous/Moon/what_is_moon.htm): 26 letters, Grade 1 and 2, lines, curves and angles, a preliminary Unicode proposal only.
