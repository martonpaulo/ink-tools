/**
 * The Puzzles word lists (#381): one per language, in the language's grid letters, most frequent
 * first, with a fill score per word and the word-search themes. `scripts/build_word_lists.py`
 * writes them from the sources in `words/sources.json`; this module only reads and checks them.
 *
 * The lists are large (about 270 kB each), so `index.ts` does not export them: a caller imports
 * `words-data.ts`, which bundles all five, or one `words/<lang>.json` itself.
 */
import { packVersionToken, parsePuzzleCode, type Game, type PuzzleId } from './code';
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

/**
 * A language as a code's size token holds it: the pack's language subtag, two or three letters, as
 * `@ink-tools/pack-store`'s catalog accepts it, so a page can name any pack language, not only the
 * bundled five (#1053).
 * shortcut: a tag with a script or region subtag (`pt-BR`) cannot be named, as a code part holds no
 * dash; `packs.json` lists none. Give the token a subtag form when a pack of one is added.
 */
const LANGUAGE_TOKEN = '[A-Z]{2,3}';

/** Where each word game's size token holds its language (#1053): `EN`, `13PT`, `PT7X7`. */
const LANGUAGE_IN_SIZE: Partial<Record<Game, RegExp>> = {
  'fill-in': new RegExp(`^(${LANGUAGE_TOKEN})$`),
  codeword: new RegExp(`^\\d+(${LANGUAGE_TOKEN})$`),
  crossword: new RegExp(`^\\d+(${LANGUAGE_TOKEN})$`),
  'word-search': new RegExp(`^\\d+(${LANGUAGE_TOKEN})$`),
  arrowword: new RegExp(`^(${LANGUAGE_TOKEN})\\d+X\\d+$`),
};

/**
 * The language, lower case, that a `game`'s size token names, any pack language as well as a
 * bundled one (#1053); null for a token of another shape, or a game with no words.
 */
export function languageInSize(game: Game, size: string): string | null {
  return LANGUAGE_IN_SIZE[game]?.exec(size.toUpperCase())?.[1].toLowerCase() ?? null;
}

const LANGUAGE_AFTER_SIDE = new RegExp(`^\\d*(${LANGUAGE_TOKEN})$`);

/** The language a word game's size token names, `EN` or `13PT`, or null when it names none. */
export function languageOfToken(size: string): string | null {
  return LANGUAGE_AFTER_SIDE.exec(size.toUpperCase())?.[1].toLowerCase() ?? null;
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
  /** The version of the installed pack it was read from; absent for a bundled list (#1053). */
  version?: string;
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

/**
 * A word page whose code names another word pack than the source it would be made from now
 * (#1053): the same seed makes another puzzle from other words, so it is never checked or solved.
 */
export class WordPackMismatchError extends RangeError {
  constructor(message: string) {
    super(message);
    this.name = 'WordPackMismatchError';
  }
}

/** The pack part of a code made from `source`: its pack version's token, none for a bundled list (#1053). */
export function packOf(source: { version?: string }): string | undefined {
  return source.version === undefined ? undefined : packVersionToken(source.version);
}

/** `id` with the pack part of a puzzle made from `source`; a bundled list adds none, so its codes stay as before (#1053). */
export function withPackOf(id: PuzzleId, source: { version?: string }): PuzzleId {
  const pack = packOf(source);
  return pack === undefined ? id : { ...id, pack };
}

/**
 * Whether the page `id` names was made from `source`: the same pack version, or both the bundled
 * list (#1053). A code with no pack part was made from the bundled list.
 */
export function madeFrom(id: PuzzleId, source: { version?: string }): boolean {
  return id.pack === packOf(source);
}

/** `source`, when the page `code` names was made from it; else a `WordPackMismatchError` naming both (#1053). */
export function sourceOfCode<T extends { version?: string }>(code: string, id: PuzzleId, source: T): T {
  if (madeFrom(id, source)) return source;
  const made = id.pack === undefined ? 'the bundled word list' : `word pack ${id.pack}`;
  const now = source.version === undefined ? 'the bundled word list' : `word pack ${source.version}`;
  throw new WordPackMismatchError(`«${code}» was made from ${made}, not ${now}`);
}

/** The language, lower case, a word game's code names; null for a code of another game. */
export function wordLanguageOfCode(id: PuzzleId): string | null {
  return languageInSize(id.game, id.size);
}

/** The word page a code names: its id, its language and the words it is made from now (#1053). */
export interface WordPageOfCode<T> {
  id: PuzzleId;
  language: string;
  source: T;
}

/**
 * The `game` page `code` names, with its language's source in `sources`: a bundled list or any
 * installed pack (#1053). Throws on a code of another game (`article` starts the game's name in the
 * message, `a fill-in`), on a language `sources` lacks, naming `kind`, and a `WordPackMismatchError`
 * on a code made from another word pack than the source.
 */
export function wordPageOfCode<T extends { language: string; version?: string }>(
  code: string,
  game: Game,
  sources: Readonly<Partial<Record<string, T>>>,
  article: string,
  kind = 'word list',
): WordPageOfCode<T> {
  const id = parsePuzzleCode(code);
  const language = id.game === game ? wordLanguageOfCode(id) : null;
  if (language === null) throw new RangeError(`«${code}» is not ${article} code`);
  const source = sources[language];
  if (!source) throw new RangeError(`«${code}» needs the ${language} ${kind}, which is not installed`);
  return { id, language, source: sourceOfCode(code, id, source) };
}

/**
 * Whether the page `code` names was made from another word pack than the source `sources` holds
 * for its language now (#1053), so its view offers no «Check» and no «Show Solution». A code of
 * another game, or of a language `sources` lacks, is not.
 */
export function olderWordPack(code: string, sources: Readonly<Partial<Record<string, { version?: string }>>>): boolean {
  const id = parsePuzzleCode(code);
  const language = wordLanguageOfCode(id);
  const source = language === null ? undefined : sources[language];
  return source !== undefined && !madeFrom(id, source);
}
