/**
 * «Translate Español → Português» and its siblings (#174, moved here from the Lingo plugin by #158): one lasso
 * button per direction switched on in Settings, with no automatic direction (owner, 2026-11-16). A
 * press translates the lassoed word in its own direction only, through ink-core's shared flow (a
 * ZH input read through the pinyin index, #129), and the text box below the word has the one line.
 * A word with no translation, or dictionaries that cannot be reached, inserts a sentence that says
 * so; never a guess. The language pack answers first, offline (#1050); when nothing answered and the
 * word's language has no pack, the press shows ui-kit's Needs state with the download step instead.
 *
 * Each step is logged as `Lookup: translate: …`, read with `inkctl logs --plugin Lookup`.
 */
import {
  Direction,
  directionName,
  DirectionOutcome,
  LassoQuery,
  LanguageCode,
  LookupResult,
  Outcome,
  PackOpener,
  PinyinIndex,
  translateAll,
  translateFirst,
  translationText,
  TranslationQuery,
} from '@ink-tools/ink-core';
import {cedictPinyinIndex} from '@ink-tools/ink-core/pinyin-data';
import {
  CallFailure,
  insertText,
  Result,
  TextBoxInput,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {noPackProblem} from './definition';
import {SOURCE_NAMES, translators} from './dictionaries';
import {packOpener} from './packHost';
import {checkedRead, insertBox, readLasso} from './textBox';
import {working} from './working';

/** The chain's answer, and the word's language when it has no pack installed (#1050). */
export type PackedLookup = LookupResult & {noPack: readonly LanguageCode[]};

export type TranslateDeps = {
  read: () => Promise<Outcome<LassoQuery, CallFailure>>;
  translate: (query: TranslationQuery) => Promise<PackedLookup>;
  pinyin: () => PinyinIndex;
  insert: (box: TextBoxInput) => Promise<Result<boolean>>;
  log: (line: string) => void;
  /** Holds a failure on ui-kit's Error state (#428). */
  fail: (problem: Problem) => void;
  /** Holds what is missing on ui-kit's Needs state (#1050). */
  needs: (problem: Problem) => void;
};

/**
 * The translation chain of one press over the installed packs `open` reads, then the online sources.
 * A ZH input asks for several words, so each pack is checked and read once and kept for the press only.
 */
export function packedTranslate(open: PackOpener, fetcher: typeof fetch = globalThis.fetch): TranslateDeps['translate'] {
  const packs = new Map<LanguageCode, ReturnType<PackOpener>>();
  const once: PackOpener = language => {
    const pack = packs.get(language) ?? open(language);
    packs.set(language, pack);
    return pack;
  };
  return async query => {
    const noPack: LanguageCode[] = [];
    const result = await translateFirst(translators(once, language => noPack.push(language), fetcher), query);
    return {...result, noPack};
  };
}

/** The tablet's own calls, made new for each press. */
const device = (): TranslateDeps => ({
  read: readLasso,
  translate: packedTranslate(packOpener()),
  pinyin: cedictPinyinIndex,
  insert: insertText,
  fail: problem => working.hold(problem),
  needs: problem => working.hold(problem, 'needs'),
  log: line => console.log(`Lookup: ${line}`),
});

/** `ES→PT palavra → word (Wiktionary)`, one line per direction that found a translation. */
export function translationLines(
  outcomes: readonly DirectionOutcome[],
): string[] {
  return outcomes.flatMap(outcome =>
    'word' in outcome
      ? [
          `${directionName(outcome.direction)} ${translationText(
            outcome.word,
            outcome.result,
            SOURCE_NAMES,
          )}`,
        ]
      : [],
  );
}

/** The box's text for `query` in `direction`, whether a translation was found, and each language asked with no pack. */
async function textFor(
  query: string,
  direction: Direction,
  deps: TranslateDeps,
): Promise<{found: boolean; text: string; noPack: readonly LanguageCode[]}> {
  const noPack = new Set<LanguageCode>();
  const outcomes = await translateAll(
    query,
    [direction],
    async asked => {
      const result = await deps.translate(asked);
      result.noPack.forEach(language => noPack.add(language));
      return result;
    },
    deps.pinyin,
  );
  for (const outcome of outcomes) {
    const name = directionName(outcome.direction);
    const errors = 'word' in outcome ? outcome.result.errors : outcome.errors;
    errors.forEach(error => deps.log(`translate: ${name}: ${error}`));
  }
  const lines = translationLines(outcomes);
  if (lines.length > 0) {
    return {found: true, text: lines.join('\n'), noPack: []};
  }
  // A lookup that failed may have held the word, so «none» is said only when none failed.
  const failed = outcomes.some(
    outcome => !('word' in outcome) && outcome.errors.length > 0,
  );
  return {
    found: false,
    text: failed
      ? copy['translation.failed'](query)
      : copy['translation.none'](query),
    noPack: [...noPack],
  };
}

export type Translated = {ok: boolean; text: string};

/** One press of a «Translate Español → Português» button; the value says what was inserted, or why nothing was. */
export async function translateLasso(
  direction: Direction,
  deps: TranslateDeps = device(),
): Promise<Translated> {
  const read = await checkedRead(await deps.read(), deps, 'translate');
  if (!read.ok) {
    return read;
  }
  const {query, place} = read.value;
  if (!place) {
    deps.log(`translate: no lasso rect for "${query}"`);
    return {ok: false, text: copy['error.place']};
  }
  const {found, text, noPack} = await textFor(query, direction, deps);
  if (!found && noPack.length > 0) {
    deps.log(`translate: none for "${query}", no pack of ${noPack.join(', ')}`);
    const problem = noPackProblem(
      copy['translation.noPack.what'](query),
      noPack,
      copy['button.translate'](direction),
    );
    deps.needs(problem);
    return {ok: false, text: problem.what};
  }
  const placed = await insertBox(
    text,
    place,
    deps.insert,
    deps.log,
    'translate',
  );
  if (!placed.ok) {
    return {
      ok: false,
      text:
        placed.why === 'place'
          ? copy['error.place']
          : copy['translation.insert'],
    };
  }
  deps.log(`translate: inserted "${text}" at ${JSON.stringify(placed.rect)}`);
  return {ok: found, text};
}
