/**
 * «Recognize as Esperanto» (#1043, owner 2026-12-30): the tablet has no Esperanto, so a person writes it in a Latin
 * language. A press reads the lasso as every text button does, corrects what was recognized with ink-core's
 * `esperantoCorrector` (the x-system by rule, a lost accent by the words of the installed Esperanto pack) and inserts
 * the result in the text box below the ink, which stays. With no Esperanto pack the press shows ui-kit's Needs state
 * with the download step, and writes nothing: half a correction would look like a whole one.
 *
 * Each step is logged as `Lookup: esperanto: …`, read with `inkctl logs --plugin Lookup`.
 */
import {esperantoCorrector, LassoQuery, Outcome} from '@ink-tools/ink-core';
import {ESPERANTO} from '@ink-tools/ink-core/languages';
import {CallFailure, insertText, Result, TextBoxInput} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {FIRST_BUTTON_ID} from './modes';
import {packWords} from './packHost';
import {checkedRead, insertBox, lookupLog, readLasso} from './textBox';
import {working} from './working';

/** After «Insert Summary»'s id, in the block no translation button ever reaches (src/summary.ts). */
export const ESPERANTO_BUTTON_ID = FIRST_BUTTON_ID + 101;

export type EsperantoDeps = {
  read: () => Promise<Outcome<LassoQuery, CallFailure>>;
  /** The pack's words, `null` with no pack installed; a pack that fails its check throws. */
  words: () => Promise<readonly string[] | null>;
  insert: (box: TextBoxInput) => Promise<Result<boolean>>;
  log: (line: string) => void;
  /** Holds a failure on ui-kit's Error state (#428). */
  fail: (problem: Problem) => void;
  /** Holds the missing pack on ui-kit's Needs state (#830). */
  needs: (problem: Problem) => void;
};

const DEVICE: EsperantoDeps = {
  read: readLasso,
  words: () => packWords(ESPERANTO),
  insert: insertText,
  fail: problem => working.hold(problem),
  needs: problem => working.hold(problem, 'needs'),
  log: lookupLog,
};

/** The Needs state of a tablet with no Esperanto pack. */
export function noEsperantoPack(): Problem {
  return {
    what: copy['esperanto.noPack.what'],
    reason: copy['esperanto.noPack.reason'],
    fix: {
      steps: [
        copy['definition.noPack.open'],
        copy['definition.noPack.download'](copy['esperanto.name']),
        copy['esperanto.noPack.again'],
      ],
    },
  };
}

export type Corrected = {ok: boolean; text: string};

/** One press of «Recognize as Esperanto»; the value says what was inserted, or why nothing was. */
export async function esperantoLasso(deps: EsperantoDeps = DEVICE): Promise<Corrected> {
  const read = await checkedRead(await deps.read(), deps, 'esperanto');
  if (!read.ok) {
    return read;
  }
  const {query, place} = read.value;
  if (!place) {
    deps.log(`esperanto: no lasso rect for "${query}"`);
    return {ok: false, text: copy['error.place']};
  }
  let words: readonly string[] | null;
  try {
    words = await deps.words();
  } catch (error) {
    deps.log(`esperanto: pack: ${error instanceof Error ? error.message : String(error)}`);
    const problem = {what: copy['esperanto.noPack.what'], reason: copy['esperanto.packFailed']};
    deps.fail(problem);
    return {ok: false, text: problem.what};
  }
  if (words === null) {
    deps.log('esperanto: no pack installed');
    const problem = noEsperantoPack();
    deps.needs(problem);
    return {ok: false, text: problem.what};
  }
  // A pack keeps its words in the grid's upper case, its letters with their accents (#1040).
  const text = esperantoCorrector(words.map(word => word.toLowerCase()))(query);
  const placed = await insertBox(text, place, deps.insert, deps.log, 'esperanto');
  if (!placed.ok) {
    return {ok: false, text: placed.why === 'place' ? copy['error.place'] : copy['error.insert']};
  }
  deps.log(`esperanto: "${query}" inserted as "${text}" at ${JSON.stringify(placed.rect)}`);
  return {ok: true, text};
}
