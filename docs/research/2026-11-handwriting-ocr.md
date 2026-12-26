# Handwriting OCR on the Mac: Apple Vision against the tablet's recognition

Status: research for [#321](https://github.com/martonpaulo/ink-tools/issues/321), measured on the
Mac on 2026-11-26. The Ink Notebook Editor reads both sources into one word index; this note
records how far they agree and how long Vision takes.

## Contents

- [Answer in short](#answer-in-short)
- [Method](#method)
- [Results](#results)
- [Against a typed transcript](#against-a-typed-transcript)
- [What is left](#what-is-left)

## Answer in short

- Vision found 70.0 % of the words the tablet recognized on 25 handwriting pages, with the Mac's
  preferred languages (English, Portuguese of Brazil, Spanish, Danish); 77.6 % on Spanish pages,
  78.4 % on Portuguese pages, 36.1 % on Chinese pages, which those languages do not cover.
- Vision returned about twice as many words as the tablet (1880 against 911). Without a typed
  transcript this note cannot say which source is right where they differ, so the editor keeps
  both: every tablet word, and each Vision word the tablet did not already hold at that place.
- Vision took 3.2 s a page with six preferred languages and 0.19 s a page with the note's one
  language, on an Apple silicon Mac. A 60-page note indexes in about three minutes in the
  background, once; the index is kept in the Caches folder by the note's content.

## Method

- Pages: the 25 first pages with five or more recognized words, up to six per note, of the owner's
  five Manta notes with Real-Time Recognition on (Spanish, Portuguese and Chinese). They were read
  on the Mac only and are not committed, as `apps/note-editor/AGENTS.md` says.
- Each page was drawn at 1920 x 2560 in grays and read by Vision's `RecognizeTextRequest` at the
  accurate level with language correction, the setting the editor uses.
- A tablet word counts as found when Vision returned the same word on the page, with case,
  accents and punctuation folded, each Vision word used once.
- Second run: Vision with only the note's own recognition language instead of the Mac's list.

## Results

| Languages given to Vision | Pages | Tablet words | Vision words | Found | Seconds a page |
| :--- | ---: | ---: | ---: | ---: | ---: |
| The Mac's preferred languages | 25 | 911 | 1880 | 70.0 % | 3.21 |
| The note's own language | 25 | 911 | 1877 | 68.7 % | 0.19 |

By the note's language, with the Mac's preferred languages: Spanish 548 words, 77.6 % found;
Portuguese of Brazil 194 words, 78.4 %; Chinese 169 words, 36.1 % (29.0 % with Chinese given
alone).

## Against a typed transcript

One test page, «o rato roeu a roupa» written with the pen in a Real-Time Recognition note
(`es_ES`) in `Note/Tests/`, measured on 2026-12-02:

| Source | Words read right, of 5 | Difference |
| :--- | ---: | :--- |
| The tablet's recognition | 4 | «roeu» read as «roen» |
| Vision, accurate level, `es-ES` alone, `pt-BR` alone, or four preferred languages | 5 | none |

Vision read the page drawn at 1920 x 2560 by `note-render` in 0.20 to 0.26 s, after a first read
of 78 s that loaded its model. One short page is no rate; it shows that the editor's index, which
keeps the tablet's words and adds Vision's where they differ, holds the right word here. The
tablet's block of that page is the committed fixture `recognition-tablet-block.txt` of
`NoteFormat`'s tests: its words and boxes only, not the handwriting.

## What is left

- More handwriting test pages with a typed transcript, written with the pen during a device round,
  for a rate per language; synthetic strokes are never recognized, so each needs the pen.
