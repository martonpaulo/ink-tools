/**
 * «Restyle…»'s pure parts (#877): what the panel offers, what the lassoed selection already has,
 * the pen change a choice makes, and the side of the screen the panel takes so the lasso stays in
 * view. The pen tones and widths are the registry item `pen.pen-tones-and-sizes`, the ones Ink
 * Pages' Style panel offers (#510): one list for both tools.
 */
import type {Rect, Size} from '@ink-tools/ink-core';
import {elementPen, type ElementPen, type PenChange} from '@ink-tools/sn-adapter/official';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';

/** The tablet's four pen tones, darkest first. */
export const RESTYLE_TONES: readonly number[] = REGISTRY.penPenTonesAndSizes.tones;
/** The pen widths, in hundredths of a page pixel as a stroke stores them, thinnest first. */
export const RESTYLE_WIDTHS: readonly number[] = REGISTRY.penPenTonesAndSizes.widths;

/** Each tone's name, in the order of `RESTYLE_TONES`: the tablet's black, dark gray, light gray and white. */
export const TONE_NAMES = ['black', 'darkGray', 'lightGray', 'white'] as const;
export type ToneName = (typeof TONE_NAMES)[number];

/** A tone's name, or null for a value that is not one of the four. */
export function toneName(tone: number): ToneName | null {
  const index = RESTYLE_TONES.indexOf(tone);
  return index < 0 ? null : (TONE_NAMES[index] ?? null);
}

/** The one value every pen shares, or null when they differ («Mixed»). */
export function sharedValue(values: readonly number[]): number | null {
  const [first] = values;
  return values.length > 0 && values.every(each => each === first) ? first : null;
}

/** What the panel shows of a lasso: how many elements, how many have a pen, and what they share. */
export type RestyleSelection = {
  /** Every lassoed element, those with no pen too: several are merged into one picture. */
  count: number;
  /** The strokes and shapes, the only elements a pen change reaches. */
  pens: number;
  /** The tone or width every stroke and shape shares, null when they differ. */
  tone: number | null;
  width: number | null;
};

/** The selection of `elements`, or null when none is a stroke or a shape, so nothing could change. */
export function readSelection(elements: readonly object[]): RestyleSelection | null {
  const pens = elements.map(elementPen).filter((pen): pen is ElementPen => pen !== null);
  if (pens.length === 0) {
    return null;
  }
  return {
    count: elements.length,
    pens: pens.length,
    tone: sharedValue(pens.map(pen => pen.penColor)),
    width: sharedValue(pens.map(pen => pen.thickness)),
  };
}

/** The panel's choice: a tone and a width, each null while the person has not picked one. */
export type RestyleChoice = {tone: number | null; width: number | null};

/** The choice the panel opens on: what the selection already shares. */
export const startChoice = (selection: RestyleSelection): RestyleChoice => ({
  tone: selection.tone,
  width: selection.width,
});

/**
 * The pen change `choice` makes on `selection`: a picked tone or width that every pen does not
 * already have; null when the choice changes nothing, which keeps «Restyle» off.
 */
export function restyleChange(selection: RestyleSelection, choice: RestyleChoice): PenChange | null {
  const change: PenChange = {
    ...(choice.tone !== null && choice.tone !== selection.tone ? {penColor: choice.tone} : {}),
    ...(choice.width !== null && choice.width !== selection.width ? {thickness: choice.width} : {}),
  };
  return Object.keys(change).length > 0 ? change : null;
}

/**
 * Where the panel goes: on the side of the page with more room past the lasso, so the lassoed
 * drawing stays in view while the person chooses (#877). A lasso taller than the other half is
 * covered in part; the panel never covers its side's half.
 */
export function panelSide(lasso: Rect, page: Size): 'top' | 'bottom' {
  const above = lasso.top;
  const below = page.height - lasso.bottom;
  return below >= above ? 'bottom' : 'top';
}
