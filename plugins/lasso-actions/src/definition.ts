/**
 * «Insert definition» (#115), moved here from Ink2Pic, which is being retired: the lassoed word's
 * monolingual definition, from the shared `DictionaryProvider` chain of ink-core, inserted as a text
 * box below the word, with no plugin view. As Lingo's translate press (#128), a word with no
 * definition, or a dictionary that cannot be reached, inserts a sentence that says so; never a guess.
 * The language pack answers first, offline (#830); when nothing answered and a language had no
 * pack, the press shows ui-kit's Needs state with the download step instead of the sentence.
 *
 * Each step is logged with its time as `Lookup: …`, so a device round reads the recognition, the
 * dictionary wait and the insert from `inkctl logs --plugin Lookup`.
 */
import {
  defineFirst,
  DefinitionResult,
  DEFINED_LANGUAGES,
  LANGUAGE_NAMES,
  LanguageCode,
  LassoQuery,
  Outcome,
  PackOpener,
} from '@ink-tools/ink-core';
import {
  CallFailure,
  insertText,
  Result,
  TextBoxInput,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {definers, SOURCE_NAMES} from './dictionaries';
import {FIRST_BUTTON_ID} from './modes';
import {packOpener} from './packHost';
import {checkedRead, insertBox, readLasso} from './textBox';
import {working} from './working';

export {BOX_WIDTH, boxRect, FONT_SIZE} from './textBox';

/** After the picture modes' ids, the retired «Insert Image» one too, so every Lookup button keeps its own (src/modes.ts). */
export const DEFINE_BUTTON_ID = FIRST_BUTTON_ID + 2;

/**
 * The languages a word is defined in, and the picture modes search in, in this order. shortcut:
 * fixed, as Lookup's settings file (#142) holds only its switches; read the person's languages once
 * Lookup's Settings has a languages choice.
 */
export const LANGUAGES: readonly LanguageCode[] = DEFINED_LANGUAGES;

/** The chain's answer, and each language it asked that has no pack installed (#830). */
export type PackedDefinition = DefinitionResult & {noPack: readonly LanguageCode[]};

export type DefineDeps = {
  read: () => Promise<Outcome<LassoQuery, CallFailure>>;
  define: (
    word: string,
    languages: readonly LanguageCode[],
  ) => Promise<PackedDefinition>;
  insert: (box: TextBoxInput) => Promise<Result<boolean>>;
  log: (line: string) => void;
  /** Holds a failure on ui-kit's Error state (#428). */
  fail: (problem: Problem) => void;
  /** Holds what is missing on ui-kit's Needs state (#830). */
  needs: (problem: Problem) => void;
  now: () => number;
};

/** The definition chain over the installed packs `open` reads, then Wiktionary, keeping the languages with no pack. */
export function packedDefine(open: PackOpener, fetcher: typeof fetch = globalThis.fetch): DefineDeps['define'] {
  return async (word, languages) => {
    const noPack: LanguageCode[] = [];
    const result = await defineFirst(definers(open, language => noPack.push(language), fetcher), word, languages);
    return {...result, noPack};
  };
}

const DEVICE: DefineDeps = {
  read: readLasso,
  define: (word, languages) => packedDefine(packOpener())(word, languages),
  insert: insertText,
  fail: problem => working.hold(problem),
  needs: problem => working.hold(problem, 'needs'),
  log: line => console.log(`Lookup: ${line}`),
  now: Date.now,
};

/** The text box's text: the word and its part of speech, the numbered senses, the source. */
export function definitionText(word: string, result: DefinitionResult): string {
  const speech = result.definitions[0]?.partOfSpeech;
  const head = speech ? `${word} (${speech})` : word;
  const senses = result.definitions.map(
    (sense, index) => `${index + 1}. ${sense.text}`,
  );
  const source = result.providerId ? SOURCE_NAMES[result.providerId] : null;
  return [head, ...senses, ...(source ? [`(${source})`] : [])].join('\n');
}

/**
 * The Needs state when no source answered for `word` and `languages` have no pack: what was not
 * found, the reason and the download step. `button` is the one to press again.
 */
export function noPackProblem(
  what: string,
  languages: readonly LanguageCode[],
  button: string,
): Problem {
  const names = languages.map(language => LANGUAGE_NAMES[language]);
  return {
    what,
    reason: copy['definition.noPack.reason'](names.join(', ')),
    fix: {
      steps: [
        copy['definition.noPack.open'],
        ...names.map(name => copy['definition.noPack.download'](name)),
        copy['definition.noPack.again'](button),
      ],
    },
  };
}

export type Defined = {ok: boolean; text: string};

/** One press of «Insert definition»; the value says what was inserted, or why nothing was. */
export async function defineLasso(deps: DefineDeps = DEVICE): Promise<Defined> {
  const started = deps.now();
  const read = await checkedRead(await deps.read(), deps, 'define');
  if (!read.ok) {
    return read;
  }
  const {query, place} = read.value;
  const recognized = deps.now();
  deps.log(
    `define: "${query}", lasso and recognition ${recognized - started} ms`,
  );
  if (!place) {
    deps.log(`define: no lasso rect for "${query}"`);
    return {ok: false, text: copy['error.place']};
  }
  const result = await deps.define(query, LANGUAGES);
  const answered = deps.now();
  result.errors.forEach(error => deps.log(`define: ${error}`));
  const found = result.definitions.length > 0;
  if (!found && result.noPack.length > 0) {
    deps.log(`define: none for "${query}", no pack of ${result.noPack.join(', ')}`);
    const problem = noPackProblem(
      copy['definition.noPack.what'](query),
      result.noPack,
      copy['button.define'],
    );
    deps.needs(problem);
    return {ok: false, text: problem.what};
  }
  deps.log(
    found
      ? `define: ${result.definitions.length} from ${result.providerId} ${
          result.language
        } in ${answered - recognized} ms`
      : `define: none for "${query}" in ${LANGUAGES.join(', ')}, ${
          answered - recognized
        } ms`,
  );
  const text = found
    ? definitionText(query, result)
    : result.errors.length > 0
    ? copy['definition.failed'](query)
    : copy['definition.none'](query);
  const placed = await insertBox(text, place, deps.insert, deps.log, 'define');
  if (!placed.ok) {
    return {
      ok: false,
      text: placed.why === 'place' ? copy['error.place'] : copy['error.insert'],
    };
  }
  deps.log(
    `define: inserted at ${JSON.stringify(placed.rect)}, insert ${
      deps.now() - answered
    } ms, total ${deps.now() - started} ms`,
  );
  return {ok: found, text};
}
