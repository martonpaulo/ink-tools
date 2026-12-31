/**
 * What a language pack holds, read in one place (#1050): Puzzles' word games and Lookup both take
 * their pack from here, so the format `packages/puzzle-core/scripts/build_pack.py` writes has one
 * reader. A pack is checked field by field at this boundary; one that is not in the format is a
 * failure with its reason, never an empty table.
 *
 * Format 2 adds the translation table. A pack of format 1 stays readable: its `translations` are
 * `null`, so a caller says that the pack has none, not that a word has none.
 */
import {PackResult, packFail, packOk} from './catalog';
import {PackHost, openPack} from './store';

/** The formats this reader knows; `FORMAT` of `build_pack.py` is the last one. */
export const PACK_FORMATS: readonly number[] = [1, 2];

/** One translation: the text, and a reading aid when the source has one, such as pinyin. */
export type PackTranslation = {text: string; reading?: string};

/** Per target language, a word's translations by the word's key, best first. */
export type PackTranslations = Readonly<Record<string, Readonly<Record<string, readonly PackTranslation[]>>>>;

/** One language's pack. Words are folded to the grid's letters, upper case, or kept whole with no grid. */
export type PackContent = {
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
  /** The clue of a word, the gloss of its language's own Wiktionary edition; not every word has one. */
  clues: Record<string, string>;
  /** Words a grid's filler never spells. */
  avoid: string[];
  /** The translation table, or `null` in a pack of format 1, which has none. */
  translations: PackTranslations | null;
};

const isTable = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

/** The file's translation table: `{es: {CASA: [["casa"], ["hogar"]]}}`, a reading after the text; `undefined` in another shape. */
function translationsOf(raw: unknown): PackTranslations | undefined {
  if (!isTable(raw)) {
    return undefined;
  }
  const out: Record<string, Record<string, PackTranslation[]>> = {};
  for (const [target, words] of Object.entries(raw)) {
    if (!isTable(words)) {
      return undefined;
    }
    const table: Record<string, PackTranslation[]> = {};
    for (const [key, entries] of Object.entries(words)) {
      if (!Array.isArray(entries) || entries.length === 0 || !entries.every(entry => isStrings(entry) && (entry.length === 1 || entry.length === 2))) {
        return undefined;
      }
      table[key] = (entries as string[][]).map(([text, reading]) => (reading === undefined ? {text} : {text, reading}));
    }
    out[target] = table;
  }
  return out;
}

/** The pack in `text`; `language` is the language it was opened for. */
export function parsePackContent(text: string, language: string): PackResult<PackContent> {
  const bad = (why: string) => packFail('BAD_CONTENT', `the ${language} pack ${why}`);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return bad(`is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isTable(raw)) {
    return bad('is not an object');
  }
  if (typeof raw.format !== 'number' || !PACK_FORMATS.includes(raw.format)) {
    return bad(`has format ${String(raw.format)}, not ${PACK_FORMATS.join(' or ')}`);
  }
  if (raw.language !== language) {
    return bad(`names the language ${String(raw.language)}`);
  }
  const {grid, alphabet, words, scores, clues, avoid} = raw;
  if (typeof grid !== 'boolean' || typeof alphabet !== 'string') {
    return bad('has no grid flag or alphabet');
  }
  if (!isStrings(words) || words.length === 0) {
    return bad('has no words');
  }
  if (!Array.isArray(scores) || scores.length !== words.length || !scores.every(score => typeof score === 'number')) {
    return bad('has no score for each word');
  }
  if (!isTable(clues)) {
    return bad('has no clue table');
  }
  if (!Object.values(clues).every(clue => typeof clue === 'string')) {
    return bad('has a clue that is not text');
  }
  if (!isStrings(avoid)) {
    return bad('has avoided words that are not text');
  }
  const translations = raw.format === 1 ? null : translationsOf(raw.translations);
  if (translations === undefined) {
    return bad('has no translation table');
  }
  return packOk({language, grid, alphabet, words, scores: scores as number[], clues: clues as Record<string, string>, avoid, translations});
}

/** The installed pack of `language`: checked by its size and hash (`openPack`), then read and parsed. */
export async function readPack(host: PackHost, language: string): Promise<PackResult<PackContent>> {
  const opened = await openPack(host, language);
  if (!opened.ok) {
    return opened;
  }
  const text = await host.readText(opened.value.path);
  if (!text.ok) {
    return packFail('HOST', `read ${opened.value.path}: ${text.message}`);
  }
  // `null` is a file that went away after its check: a failed read, as its catalog entry is still there.
  return text.value === null ? packFail('HOST', `${opened.value.path} is gone`) : parsePackContent(text.value, language);
}
