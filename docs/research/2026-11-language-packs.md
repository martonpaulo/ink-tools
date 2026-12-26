# Language packs from public data: CLDR, Tatoeba and wiktextract

Status: research for [#484](https://github.com/martonpaulo/ink-tools/issues/484), 2026-11-28. It
compares the three sources the Clarify names, for a pack per language that no code per language
builds. The generic pipeline is `packages/puzzle-core/scripts/build_pack.py`. The Italian pack and
today's five languages were built on the Mac on 2026-12-10
([Built on the Mac](#built-on-the-mac-2026-12-10)), since the cloud session's proxy refuses
`downloads.tatoeba.org` and `kaikki.org`.

Marks: **[measured]** read or run in this session, on the Mac on 2026-12-10 or in the Clarify's
measurement of 2026-11-27; **[inference]** reasoned, not run.

## Contents

- [Recommendation](#recommendation)
- [Built on the Mac, 2026-12-10](#built-on-the-mac-2026-12-10)
- [Answer in short](#answer-in-short)
- [The sources side by side](#the-sources-side-by-side)
- [What each feature needs](#what-each-feature-needs)
- [Unicode CLDR](#unicode-cldr)
- [Tatoeba](#tatoeba)
- [wiktextract on kaikki.org](#wiktextract-on-kaikkiorg)
- [Limits found](#limits-found)
- [Sources](#sources)

## Recommendation

1. Build each pack with this one pipeline from CLDR, Tatoeba and wiktextract. It needs no code per
   language: Italian came out with no change that names it [measured].
2. Read the dictionary from the puzzle language's own Wiktionary edition where kaikki publishes one
   (`https://kaikki.org/dictionary/downloads/<code>/<code>-extract.jsonl.gz`), else from the English
   extraction. The clue language is the owner's choice, asked in the Inbox.
3. Publish the packs as GitHub Releases assets, about 1 MB each, with their manifests
   ([#802](https://github.com/martonpaulo/ink-tools/issues/802)).

It unblocks [#802](https://github.com/martonpaulo/ink-tools/issues/802), then the tablet's store
([#503](https://github.com/martonpaulo/ink-tools/issues/503)) and the Puzzles switch to the
installed pack ([#506](https://github.com/martonpaulo/ink-tools/issues/506)).

## Built on the Mac, 2026-12-10

All [measured], pack version `2026.12.10`, from the kaikki extraction of 2026-10-30 (English
edition) and the Tatoeba export of 2026-12-05.

| Language | Downloads (gz, bz2) | Pack | Words | Offensive words | Build time |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Italian | 77 + 10 MB | 0.98 MB | 18,000 | 349 | under 2 minutes each |
| German | 99 + 12 MB | 1.01 MB | 18,000 | 262 | |
| French | 59 + 10 MB | 0.95 MB | 18,000 | 175 | |
| Spanish | 103 + 6 MB | 0.98 MB | 18,000 | 386 | |
| Portuguese | 60 + 6 MB | 1.04 MB | 18,000 | 184 | |
| English | 534 + 25 MB | 1.33 MB | 18,000 | 2,318 | |

- The build streams each file, so no source is unpacked to disk; peak memory stayed under 500 MB.
- A word is offensive when at least half of its senses are tagged `vulgar` or `offensive`. The
  first rule, any tagged sense, dropped everyday English words such as `IT`, `CAN`, `CAT` and `GOOD`.
- An Italian word search is generated from the Italian pack by
  `PUZZLE_PACK=<pack> npx jest puzzle-core/__tests__/pack-word-search` in `packages/`.
- The Italian edition (44 MB) also builds with no change: 18,000 words, 17,979 clues, 16,411 words
  shared with the English-edition pack. Some of its glosses repeat the answer (`CASA`: «casa
  (approfondimento)»), which a clue must not do.

The five languages' packs were put in place of the bundled lists once, with their themes kept, and
the `puzzle-core` tests run: 1,856 passed and 13 failed. The repository's lists did not change. The
13 are what replacing the lists must update ([#506](https://github.com/martonpaulo/ink-tools/issues/506)):

- 10 pin the puzzle or page a seed gives, which any new word list changes. A puzzle code therefore
  needs the pack version to draw the same puzzle again.
- 2 check the hand-written German and Spanish arrowword banks, which pack clues replace.
- 1 expects no `TOM`: Wiktionary has «tom» as a common noun, and only its tags decide.

## Answer in short

- CLDR gives every language's grid letters and its folding with no code per language: its `index`
  set is the alphabet a grid shows, and its `Latin-ASCII` transform, with a language's own
  `<code>-ASCII` transform where one exists, folds every other letter. On today's five languages
  this gives the same letters as the four hand-written rules of `build_word_lists.py` (a check of
  15 words in this session, among them «coração», «Straße», «GROẞ», «niño» and «cœur») [measured].
- Tatoeba gives the word frequencies through one URL pattern for every language, keyed by an
  ISO 639-3 code (`.../per_language/ita/ita_sentences.tsv.bz2`) [measured, `words/sources.json`].
- wiktextract gives the dictionary, the clues and the tags the owner chose as the only filters:
  a proper noun is the part of speech `name`, an offensive word a sense tagged `vulgar` or
  `offensive` [inference, from the wiktextract JSON format].
- The sources are large and a pack is about 1 MB, so a pack is built off the tablet and the tablet
  downloads only the pack.

## The sources side by side

| | Unicode CLDR | Tatoeba | wiktextract (kaikki.org) |
| :--- | :--- | :--- | :--- |
| Gives | letters, folding, names, plurals | word frequencies | words, parts of speech, tags, glosses |
| Coverage | 657 locales with `characters.json`, 597 of them with an `index` set; 2 `-ASCII` transforms (`Latin-ASCII`, `de-ASCII`) among 375 [measured, CLDR 49] | every language with sentences on Tatoeba; the size varies widely [measured: English 23.8 MB, Italian 9.2 MB, Portuguese 6.1 MB compressed] | every language the English Wiktionary describes [measured: Italian 743 MB, Portuguese 582 MB JSONL] |
| Size | `cldr-misc-full` 8.5 MB, `cldr-transforms` 1.7 MB, `cldr-core` 3.5 MB unpacked [measured, npm 49.0.0]; CLDR common 32.6 MB [measured, Clarify] | per language, above | per language, above |
| Update cadence | two releases a year, version 49.0.0 on npm [measured] | a weekly export (`build_word_lists.py --refresh`) | rebuilt from Wiktionary dumps [inference]; pin each file by SHA-256 as `words/sources.json` does |
| License | Unicode License v3 (`Unicode-3.0`) | CC BY 2.0 FR | CC BY-SA 4.0 (Wiktionary's text) |
| Reached from the cloud | yes, npm registry [measured] | no, the proxy refuses it [measured, Clarify] | no, the proxy refuses it [measured, Clarify] |

## What each feature needs

| Feature | Needs | From |
| :--- | :--- | :--- |
| Word search | grid letters, folding, a word list by frequency, the words its filler avoids | CLDR `index` and transforms; Tatoeba counts; wiktextract `vulgar` and `offensive` tags |
| Crossword, arrowword | the same, and one short clue per word | the first gloss of the word's first sense that is not a proper noun |
| Dictionary in Lookup | common words offline, the rest online (Clarify, 2026-11-27) | the pack's words and glosses; online for the rest |
| Language registry | names, codes, letters, folding | CLDR, owned by [#500](https://github.com/martonpaulo/ink-tools/issues/500) |

## Unicode CLDR

- `main/<code>/characters.json` holds `exemplarCharacters` (the letters the language writes, such
  as `[aà b c … z]`), `auxiliary` (letters of loanwords) and `index` (the letters a list is sorted
  under, upper case, such as `[A B C … N Ñ O … Z]` for Spanish). The `index` set is the grid's
  alphabet: it keeps Ñ for Spanish and A to Z for Portuguese, French, German, English and
  Italian, as the current lists do [measured, CLDR 49].
- `transforms/Latin-ASCII.txt` maps each Latin letter to ASCII (`Æ → AE`, `ß → ss`, `œ → oe`) and
  removes combining marks after NFD; `de-ASCII.txt` first writes `ä` as `ae`. Folding upper-cases
  the word, keeps each letter of the `index` set, takes the language's own transform, then
  `Latin-ASCII`, then strips the marks. The title-case context rules (`{$AE} [:Lowercase:] → Ae`)
  give the same letters once the word is upper case, so the pipeline reads only the plain rules.
- The registry of [#500](https://github.com/martonpaulo/ink-tools/issues/500) should own this
  table, so the pipeline, Puzzles and picture search fold the same way; the pipeline reads the
  CLDR files directly until that registry lands.

## Tatoeba

- One export per language: `id`, language code, sentence text, tab-separated, bzip2 [measured,
  `build_word_lists.py`]. Only the count of sentences each word stands in is kept, never a
  sentence, as today.
- The export is keyed by ISO 639-3 (`ita`, `por`), not BCP 47: the code conversion is a boundary
  of the language registry ([#500](https://github.com/martonpaulo/ink-tools/issues/500)).
- A word with an apostrophe counts whole when Wiktionary has it, else each part does, which covers
  an elision such as «l'acqua» with no rule per language [inference; checked over a synthetic
  extract in `test_build_pack.py`].

## wiktextract on kaikki.org

- One JSON object per line: `word`, `pos`, `lang_code`, `senses` (each with `glosses` and `tags`)
  and `tags` [inference, from the wiktextract documentation].
- A word stays only when Wiktionary has an entry for it that is not a proper noun; this replaces
  SCOWL for English and the capitalization guess of `proper_nouns` for every language (the
  Clarify, from [#479](https://github.com/martonpaulo/ink-tools/issues/479)).
- kaikki marks its per-language files of the English extraction, which this build read, as
  deprecated [measured, 2026-12-10]. Its raw data, one file of every language (3.1 GB gz), replaces
  them, and the pipeline reads it too, keeping the entries of the language by `lang_code`. kaikki
  says it updates the raw data at least weekly; the files read here were dated 2026-10-30.
- The kaikki extraction of the English Wiktionary glosses every language in English. A clue in the
  puzzle's own language needs that language's Wiktionary edition, which wiktextract also reads;
  which edition a pack takes is the owner's choice; the build of 2026-12-10 used the English one.

## Limits found

- CLDR's `index` set is an alphabet only for alphabetic scripts: Japanese lists the kana rows
  (`[あ か さ た な は ま や ら わ]`) [measured, CLDR 49]. Chinese, Japanese and Thai need ICU word
  splitting and another grid model, as the Clarify says; the pipeline today serves languages whose
  `index` set is their letters.
- Each source keeps its license: the pack's manifest lists each file with its SHA-256 and license,
  apart from the Ink Tools code license (Clarify, 2026-11-27). CC BY-SA 4.0 applies to the pack,
  which is a release asset, never a file of the repository.
- A build needs the compressed downloads on disk: under 600 MB for English, about 100 MB for
  another language [measured].

## Sources

- Unicode CLDR 49.0.0, npm packages `cldr-misc-full`, `cldr-transforms` and `cldr-core`,
  <https://github.com/unicode-org/cldr-json>, Unicode License v3.
- Tatoeba per-language exports, <https://downloads.tatoeba.org/exports/per_language/>, CC BY 2.0 FR.
- wiktextract, <https://github.com/tatuylonen/wiktextract>; its extractions on
  <https://kaikki.org>, CC BY-SA 4.0.
