/**
 * The word games' pack port (#506): the words, scores, clues and avoided words of one language,
 * read from its installed language pack through `@ink-tools/pack-store`, which checks the pack and
 * reads its format (#503, #1050). A pack that cannot be read is a failure with its reason, never an
 * empty list.
 *
 * Not exported from `index.ts`: only a caller that binds a pack host imports this file, as
 * `words-data.ts` is imported apart.
 */
import { readPack, type PackContent, type PackHost } from '@ink-tools/pack-store';
import type { CrosswordClueBank } from './crossword';
import type { WordList } from './words';

/**
 * Why a language's pack cannot feed a word game: none installed, a pack with no letter grid, or a
 * pack that could not be read or failed its check (the message says which).
 */
export type WordPackProblem = 'not-installed' | 'no-grid' | 'unreadable';

export type WordPackRead = { ok: true; value: PackContent } | { ok: false; problem: WordPackProblem; message: string };

/**
 * The installed pack of `language`. A pack with no letter grid is read but answered as `no-grid`,
 * as every word game here draws a letter grid.
 */
export async function readWordPack(host: PackHost, language: string): Promise<WordPackRead> {
  const pack = await readPack(host, language);
  if (!pack.ok) return { ok: false, problem: pack.code === 'NOT_INSTALLED' ? 'not-installed' : 'unreadable', message: pack.message };
  if (!pack.value.grid) return { ok: false, problem: 'no-grid', message: `the ${language} pack has no letter grid` };
  return pack;
}

/**
 * The pack as a word list. A pack names no word-search themes yet, so its list has none and a word
 * search reads its words by frequency.
 * shortcut: no themes; give the pack themes when `scripts/build_pack.py` writes them.
 */
export function packWordList(pack: PackContent): WordList {
  return { language: pack.language, version: pack.version, alphabet: pack.alphabet, sources: [], words: pack.words, scores: pack.scores, themes: [] };
}

/** The pack's clued words as a crossword clue bank, most frequent first, in the pack's grid letters. */
export function packClueBank(pack: PackContent): CrosswordClueBank {
  const entries = pack.words.flatMap(answer => (pack.clues[answer] === undefined ? [] : [{ answer, clue: pack.clues[answer] }]));
  return { language: pack.language, version: pack.version, alphabet: pack.alphabet, entries };
}
