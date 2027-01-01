/**
 * The word games' pack port (#506): the words, scores, clues and avoided words of one language,
 * read from its installed language pack through `@ink-tools/pack-store` (#503), in the format
 * `scripts/build_pack.py` writes (#484). The pack is checked by its size and SHA-256 before each
 * read (`openPack`), then parsed here at the boundary; a pack that cannot be read is a failure with
 * its reason, never an empty list.
 *
 * Not exported from `index.ts`: only a caller that binds a pack host imports this file, as
 * `words-data.ts` is imported apart.
 */
import { openPack, type PackHost } from '@ink-tools/pack-store';
import type { CrosswordClueBank } from './crossword';
import type { WordList } from './words';

/** The pack format this reader knows (`FORMAT` in `scripts/build_pack.py`). */
export const WORD_PACK_FORMAT = 1;

/** One language's pack, as `scripts/build_pack.py` writes it. */
export interface WordPack {
  /** The pack's BCP 47 tag. */
  language: string;
  /** False for a script with no letter grid (Japanese, Chinese, Korean): the letter-grid games cannot use it. */
  grid: boolean;
  /** The letters a grid shows; empty when `grid` is false. */
  alphabet: string;
  /** Most frequent first. */
  words: string[];
  /** Fill score per word, 1 to 100, highest for the most frequent. */
  scores: number[];
  /** The clue of a word, from its language's own Wiktionary edition; not every word has one. */
  clues: Record<string, string>;
  /** Words a grid's filler never spells. */
  avoid: string[];
  /**
   * The version the installed catalog names for it, which a page made from it carries in its code
   * (#1053); absent when only the text was parsed.
   */
  version?: string;
}

/**
 * Why a language's pack cannot feed a word game: none installed, a pack with no letter grid, or a
 * pack that could not be read or failed its check (the message says which).
 */
export type WordPackProblem = 'not-installed' | 'no-grid' | 'unreadable';

export type WordPackRead = { ok: true; value: WordPack } | { ok: false; problem: WordPackProblem; message: string };

const unreadable = (message: string): WordPackRead => ({ ok: false, problem: 'unreadable', message });

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

/** The pack in `text`, checked field by field; `language` is the language it was opened for. */
export function parseWordPack(text: string, language: string): WordPackRead {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as Record<string, unknown>;
  } catch (error) {
    return unreadable(`the ${language} pack is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (raw === null || typeof raw !== 'object') return unreadable(`the ${language} pack is not an object`);
  if (raw.format !== WORD_PACK_FORMAT) return unreadable(`the ${language} pack has format ${String(raw.format)}, not ${WORD_PACK_FORMAT}`);
  if (raw.language !== language) return unreadable(`the ${language} pack names the language ${String(raw.language)}`);
  if (typeof raw.grid !== 'boolean' || typeof raw.alphabet !== 'string') return unreadable(`the ${language} pack has no grid flag or alphabet`);
  if (!isStrings(raw.words) || raw.words.length === 0) return unreadable(`the ${language} pack has no words`);
  const scores = raw.scores;
  if (!Array.isArray(scores) || scores.length !== raw.words.length || !scores.every(score => typeof score === 'number')) {
    return unreadable(`the ${language} pack has no score for each word`);
  }
  const clues = raw.clues;
  if (clues === null || typeof clues !== 'object' || Array.isArray(clues) || !Object.values(clues).every(clue => typeof clue === 'string')) {
    return unreadable(`the ${language} pack's clues are not text`);
  }
  if (!isStrings(raw.avoid)) return unreadable(`the ${language} pack's avoided words are not text`);
  return {
    ok: true,
    value: { language, grid: raw.grid, alphabet: raw.alphabet, words: raw.words, scores: scores as number[], clues: clues as Record<string, string>, avoid: raw.avoid },
  };
}

/**
 * The installed pack of `language`, checked by its hash, then read and parsed. A pack with no
 * letter grid is read but answered as `no-grid`, as every word game here draws a letter grid.
 */
export async function readWordPack(host: PackHost, language: string): Promise<WordPackRead> {
  const opened = await openPack(host, language);
  if (!opened.ok) return { ok: false, problem: opened.code === 'NOT_INSTALLED' ? 'not-installed' : 'unreadable', message: opened.message };
  const text = await host.readText(opened.value.path);
  if (!text.ok) return unreadable(`read ${opened.value.path}: ${text.message}`);
  if (text.value === null) return { ok: false, problem: 'not-installed', message: `${opened.value.path} is gone` };
  const pack = parseWordPack(text.value, language);
  if (pack.ok && !pack.value.grid) return { ok: false, problem: 'no-grid', message: `the ${language} pack has no letter grid` };
  return pack.ok ? { ok: true, value: { ...pack.value, version: opened.value.version } } : pack;
}

/**
 * The pack as a word list. A pack names no word-search themes yet, so its list has none and a word
 * search reads its words by frequency.
 * shortcut: no themes; give the pack themes when `scripts/build_pack.py` writes them.
 */
export function packWordList(pack: WordPack): WordList {
  return { language: pack.language, version: pack.version, alphabet: pack.alphabet, sources: [], words: pack.words, scores: pack.scores, themes: [] };
}

/** The pack's clued words as a crossword clue bank, most frequent first, in the pack's grid letters. */
export function packClueBank(pack: WordPack): CrosswordClueBank {
  const entries = pack.words.flatMap(answer => (pack.clues[answer] === undefined ? [] : [{ answer, clue: pack.clues[answer] }]));
  return { language: pack.language, version: pack.version, alphabet: pack.alphabet, entries };
}
