// The search over every kept note (#971, #519): the words of each page, folded once when loaded, then
// scanned. The rule is NoteSearch's (Sources/InkPagesKit/NoteSearch.swift): case, diacritics and width
// folded; one word matches inside a word; several match a run on one line, the first ending its word,
// the middle ones whole, the last starting its word. On words split by one space that is a substring.

/** The most lines one search gives; it says when there are more. */
export const MOST_PLACES = 1000

/** The text as Find compares it: compatibility forms, no marks, lower case (`IndexedWord.fold`). */
export const fold = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

/** One line's words, folded, split by one space. */
const foldLine = (line) => fold(line).split(/\s+/u).filter(Boolean).join(' ')

export class Index {
  #notes = []
  #notSearched = []
  #unread = []

  /**
   * `kept` is `[{ id, name, pages }]`, each page its recognized lines, or null when they could not be read;
   * `pages` is null for a note whose words were never read.
   */
  constructor(kept) {
    this.#notes = kept.map(({ id, name, pages }) => {
      const folded = (pages ?? []).map((lines) => (lines ?? []).map(foldLine))
      return { id, name, pages: pages ?? [], folded, all: folded.flat().join('\n'), unread: !pages || pages.includes(null) }
    })
    // A note with a page that could not be read is named once, as unread, never as one with no words.
    this.#unread = this.#notes.filter(({ unread }) => unread).map(({ id }) => id)
    this.#notSearched = this.#notes.filter(({ folded, unread }) => !unread && folded.every((lines) => lines.length === 0)).map(({ id }) => id)
  }

  /**
   * The lines that hold `query`, in the order of the notes given, then by page and line, each with its
   * number of matches: at most `most`, `complete` false when there are more. Also the notes that have no
   * recognized words, which were not searched, and those whose words, or some of them, could not be read.
   */
  find(query, most = MOST_PLACES) {
    const wanted = fold(query).split(/\s+/u).filter(Boolean).join(' ')
    const places = []
    let complete = true
    const [notSearched, unread] = [this.#notSearched, this.#unread]
    if (!wanted) return { places, complete, notSearched, unread }
    search: for (const note of this.#notes) {
      // Most notes hold no match: one scan of all their text says so.
      if (!note.all.includes(wanted)) continue
      for (const [page, lines] of note.folded.entries()) {
        for (const [at, line] of lines.entries()) {
          const matches = occurrences(line, wanted)
          if (matches === 0) continue
          if (places.length === most) {
            complete = false
            break search
          }
          places.push({ note: note.id, name: note.name, page, line: note.pages[page][at], matches })
        }
      }
    }
    return { places, complete, notSearched, unread }
  }
}

/** The matches in one line: one for each word a match starts in, as NoteSearch counts them. */
function occurrences(line, wanted) {
  let count = 0
  let word = -1
  for (let at = line.indexOf(wanted); at >= 0; at = line.indexOf(wanted, at + 1)) {
    const starts = countSpaces(line, at)
    if (starts !== word) count += 1
    word = starts
  }
  return count
}

function countSpaces(line, end) {
  let spaces = 0
  for (let at = line.indexOf(' '); at >= 0 && at < end; at = line.indexOf(' ', at + 1)) spaces += 1
  return spaces
}
