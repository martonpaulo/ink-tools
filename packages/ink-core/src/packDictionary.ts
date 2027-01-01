/**
 * The language pack as a `DictionaryProvider` (#830): the offline source that goes before
 * Wiktionary. A pack belongs to its language, not to Puzzles (decision row of 2026-12-10), and
 * its `clues` table maps each word, folded to the language's grid letters, to the first gloss of
 * the language's own Wiktionary edition (`packages/puzzle-core/scripts/build_pack.py`, format 1).
 *
 * Its `translations` table maps the same keys to `{language code: word}`, the first translation
 * Wiktionary gives in each other pack language, so the provider translates offline too. The table
 * is additive, so the format stays 1 and Puzzles' reader is untouched: a pack built before it has
 * no table and translates nothing, and the chain asks the next source. The opener is the plugin's
 * binding of the shared pack store (`@ink-tools/pack-store`'s `openPack`, which checks the pack's
 * hash before each use); this file reads only the text it is given, so it runs in tests with no
 * device.
 *
 * shortcut: Lookup reads only `format`, `grid`, `clues` and `translations` here; move this reader
 * into the pack store once Puzzles reads the same pack (#506), so one module owns the pack's
 * content format.
 */
import type {Definition, DefinitionQuery, DictionaryProvider, LanguageCode, Translation, TranslationQuery} from './dictionary';
import {foldToGrid} from './languages';

/** The pack content format this reader knows, `FORMAT` of `build_pack.py`. */
export const PACK_FORMAT = 1;

/** The provider's id, for the log and the credit line: its glosses are Wiktionary's (CC BY-SA). */
export const PACK_PROVIDER_ID = 'pack';

/**
 * The checked text of the installed pack of `language`, or `null` when no pack of that language
 * is installed; a pack that cannot be read or fails its check throws.
 */
export type PackOpener = (language: LanguageCode) => Promise<string | null>;

/** What Lookup reads of a pack: whether its words are folded to a grid, each word's gloss and translations. */
export type PackClues = {
  grid: boolean;
  clues: Readonly<Record<string, string>>;
  /** Per key, `{language code: word}`; empty for a pack built before the table. */
  translations: Readonly<Record<string, Readonly<Record<string, string>>>>;
};

const isTextTable = (value: unknown): value is Record<string, string> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(item => typeof item === 'string');

/** The pack's clue table, checked at this boundary; a pack in another shape throws, never reads as empty. */
export function parsePackClues(text: string, language: string): PackClues {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`the ${language} pack is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const pack = parsed as {format?: unknown; language?: unknown; grid?: unknown; clues?: unknown; translations?: unknown} | null;
  if (pack === null || typeof pack !== 'object' || pack.format !== PACK_FORMAT) {
    throw new Error(`the ${language} pack is not of format ${PACK_FORMAT}`);
  }
  if (pack.language !== language) {
    throw new Error(`the ${language} pack holds the language ${String(pack.language)}`);
  }
  const clues = pack.clues;
  if (typeof pack.grid !== 'boolean' || clues === null || typeof clues !== 'object' || Array.isArray(clues)) {
    throw new Error(`the ${language} pack has no clue table`);
  }
  if (!Object.values(clues).every(clue => typeof clue === 'string')) {
    throw new Error(`the ${language} pack has a clue that is not text`);
  }
  const translations = pack.translations ?? {};
  if (translations === null || typeof translations !== 'object' || Array.isArray(translations) || !Object.values(translations).every(isTextTable)) {
    throw new Error(`the ${language} pack has a translation table of another shape`);
  }
  return {grid: pack.grid, clues: clues as Record<string, string>, translations: translations as Record<string, Record<string, string>>};
}

/** The pack's key of a written word: folded to the grid letters, or upper case for a pack with no grid. */
export function packKey(word: string, language: string, grid: boolean): string | null {
  return grid ? foldToGrid(word, language) : word.normalize('NFC').toUpperCase();
}

/**
 * The pack provider. `noPack` hears each language asked with no pack installed, so the feature can
 * show the download step when nothing else answered; that word is then an empty list, never a failure.
 * A translation is read from the pack of the word's own language, `from`.
 */
export function packDefiner(open: PackOpener, noPack: (language: LanguageCode) => void = () => {}): DictionaryProvider {
  return {
    id: PACK_PROVIDER_ID,
    translate: async ({word, from, to}: TranslationQuery): Promise<Translation[]> => {
      const text = await open(from);
      if (text === null) {
        noPack(from);
        return [];
      }
      const {grid, translations} = parsePackClues(text, from);
      const key = packKey(word.trim(), from, grid);
      const translation = key === null ? undefined : translations[key]?.[to];
      return translation ? [{text: translation}] : [];
    },
    define: async ({word, language}: DefinitionQuery): Promise<Definition[]> => {
      const text = await open(language);
      if (text === null) {
        noPack(language);
        return [];
      }
      const {grid, clues} = parsePackClues(text, language);
      const key = packKey(word.trim(), language, grid);
      const gloss = key === null ? undefined : clues[key];
      return gloss ? [{text: gloss}] : [];
    },
  };
}
