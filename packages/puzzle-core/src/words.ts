/**
 * The Puzzles word lists (#381): one per language, in the language's grid letters, most frequent
 * first, with a fill score per word and the word-search themes. `scripts/build_word_lists.py`
 * writes them from the sources in `words/sources.json`; this module only reads and checks them.
 *
 * The lists are large (about 270 kB each), so `index.ts` does not export them: a caller imports
 * `words-data.ts`, which bundles all five, or one `words/<lang>.json` itself.
 */
import { fontLacks } from './page/font';

export const WORD_LANGUAGES = ['en', 'pt', 'es', 'de', 'fr'] as const;
export type WordLanguage = (typeof WORD_LANGUAGES)[number];

/** Each language's name in a word game's language choice (#398). */
export const WORD_LANGUAGE_NAMES: Readonly<Record<WordLanguage, string>> = {
  en: 'English',
  pt: 'Portuguese',
  es: 'Spanish',
  de: 'German',
  fr: 'French',
};

/** One language a word game offers, and why it cannot be played when it cannot (#398). */
export interface WordLanguageOffer {
  language: WordLanguage;
  name: string;
  /** Why the language cannot be played: no word list, or letters the page font lacks. */
  unavailable?: string;
  /**
   * What `unavailable` stands for: `no-list`, no word list or pack is installed, which a download
   * fixes; `font`, letters the page font lacks, which nothing on the tablet fixes (#506).
   */
  reason?: WordLanguageProblem;
}

export type WordLanguageProblem = 'no-list' | 'font';

/**
 * Every word language, each with the reason it cannot be played, if any: no list in `lists`, or
 * grid letters the page font cannot draw (#398, #484).
 * shortcut: the languages are WORD_LANGUAGES and the lists the bundled ones; My languages (#502)
 * and the installed language packs (#503) replace both once they land.
 */
export function wordLanguageOffers(lists: Partial<Record<WordLanguage, Pick<WordList, 'alphabet'>>>): WordLanguageOffer[] {
  return WORD_LANGUAGES.map(language => {
    const name = WORD_LANGUAGE_NAMES[language];
    const list = lists[language];
    if (!list) return { language, name, unavailable: 'No word list is installed', reason: 'no-list' };
    const lacks = fontLacks(list.alphabet);
    return lacks.length > 0 ? { language, name, unavailable: `The page font lacks ${lacks.join(' ')}`, reason: 'font' } : { language, name };
  });
}

/** The language a word game's size token names, `EN` or `13PT`, or null when it names none. */
export function languageOfToken(size: string): WordLanguage | null {
  const found = size.match(/[A-Z]+$/i)?.[0].toLowerCase();
  return WORD_LANGUAGES.find(language => language === found) ?? null;
}

export type ThemeTier = 'easy' | 'medium' | 'hard';

export interface WordTheme {
  tier: ThemeTier;
  name: string;
  words: string[];
}

export interface WordList {
  /** A bundled list's language, or an installed pack's BCP 47 tag (#506). */
  language: string;
  /** Every letter a word of this language may hold in a grid. */
  alphabet: string;
  /** The ids in `words/sources.json` this list was built from. */
  sources: string[];
  words: string[];
  /** Fill score per word, 1 to 100, highest for the most frequent. */
  scores: number[];
  themes: WordTheme[];
}

/** The pattern every word of a language matches: A to Z, and Ñ for Spanish. */
export function gridPattern(language: string): RegExp {
  return language === 'es' ? /^[A-ZÑ]+$/ : /^[A-Z]+$/;
}

/** The pattern of a word written only in `alphabet`'s letters: a language pack's grid letters (#506). */
export function alphabetPattern(alphabet: string): RegExp {
  const letters = [...new Set(alphabet)].map(letter => letter.replace(/[\\\]^-]/g, '\\$&')).join('');
  return new RegExp(`^[${letters}]+$`, 'u');
}

export interface SourceEntry {
  name: string;
  licence: string;
  attribution: string;
  url?: string;
  path?: string;
}

export interface SourceManifest {
  allowedLicences: string[];
  sources: Record<string, SourceEntry>;
}

/**
 * What keeps a bundled list from shipping: a list naming no source, a source the manifest does not
 * record, a source with no licence or attribution, a licence outside the allowed set, or a source
 * NOTICE.md does not name. An empty answer means every list is accounted for.
 */
export function licenceProblems(manifest: SourceManifest, lists: readonly Pick<WordList, 'language' | 'sources'>[], notice: string): string[] {
  const problems: string[] = [];
  for (const list of lists) {
    if (list.sources.length === 0) problems.push(`${list.language}: names no source`);
    for (const id of list.sources) {
      const source = manifest.sources[id];
      if (!source) {
        problems.push(`${list.language}: source «${id}» is not in words/sources.json`);
        continue;
      }
      if (!source.licence || !source.attribution) problems.push(`${id}: no licence or attribution`);
      else if (!manifest.allowedLicences.includes(source.licence)) problems.push(`${id}: licence «${source.licence}» is not allowed`);
      if (!notice.includes(source.name)) problems.push(`${id}: NOTICE.md does not name «${source.name}»`);
    }
  }
  return problems;
}
