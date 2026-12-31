/**
 * The language pack as a `DictionaryProvider` (#830): the offline source that goes before the online
 * ones. A pack belongs to its language, not to Puzzles (decision row of 2026-12-10). Its `clues`
 * table maps each word, folded to the language's grid letters, to the first gloss of the language's
 * own Wiktionary edition, and its `translations` table to the first translation that edition gives in
 * each other pack language.
 *
 * The opener is the plugin's binding of `@ink-tools/pack-store`'s `readPack`, which checks the
 * pack's hash before each use and owns the pack's format; this file reads only the tables it is
 * given, so it names no format and runs in tests with no device.
 */
import type {
  Definition,
  DefinitionQuery,
  DictionaryProvider,
  LanguageCode,
  Translation,
  TranslationQuery,
} from './dictionary';
import {foldToGrid} from './languages';

/** The provider's id, for the log and the credit line: its glosses are Wiktionary's (CC BY-SA). */
export const PACK_PROVIDER_ID = 'pack';

/** What Lookup reads of a pack: whether its words are folded to a grid, each word's gloss and its translations. */
export type PackTables = {
  grid: boolean;
  clues: Readonly<Record<string, string>>;
  /** Per word key, `{language code: word}`; `null` in a pack built before the table. */
  translations: Readonly<Record<string, Readonly<Record<string, string>>>> | null;
};

/**
 * The checked tables of the installed pack of `language`, or `null` when no pack of that language
 * is installed; a pack that cannot be read or fails its check throws.
 */
export type PackOpener = (language: LanguageCode) => Promise<PackTables | null>;

/** The pack's key of a written word: folded to the grid letters, or upper case for a pack with no grid. */
export function packKey(word: string, language: string, grid: boolean): string | null {
  return grid ? foldToGrid(word, language) : word.normalize('NFC').toUpperCase();
}

/** The entry of `word` in a table, by its own name only: a word such as «constructor» is no entry. */
function entryOf<T>(table: Readonly<Record<string, T>> | undefined, word: string, language: string, grid: boolean): T | undefined {
  const key = packKey(word.trim(), language, grid);
  return table !== undefined && key !== null && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/**
 * The pack provider. `noPack` hears each language asked with no pack installed, so the feature can
 * show the download step when nothing else answered; that word is then an empty list, never a failure.
 */
export function packProvider(open: PackOpener, noPack: (language: LanguageCode) => void = () => {}): DictionaryProvider {
  const opened = async (language: LanguageCode): Promise<PackTables | null> => {
    const pack = await open(language);
    if (pack === null) {
      noPack(language);
    }
    return pack;
  };
  return {
    id: PACK_PROVIDER_ID,
    translate: async ({word, from, to}: TranslationQuery): Promise<Translation[]> => {
      const pack = await opened(from);
      if (pack === null) {
        return [];
      }
      if (pack.translations === null) {
        throw new Error(`the installed ${from} pack holds no translations; a newer one does`);
      }
      const text = entryOf(pack.translations, word, from, pack.grid)?.[to];
      return text ? [{text}] : [];
    },
    define: async ({word, language}: DefinitionQuery): Promise<Definition[]> => {
      const pack = await opened(language);
      const gloss = pack === null ? undefined : entryOf(pack.clues, word, language, pack.grid);
      return gloss ? [{text: gloss}] : [];
    },
  };
}
