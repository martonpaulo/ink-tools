/**
 * What stays handwriting (#186, research note §3): a drawing, an arrow, an underline or a scribble
 * never becomes text, and neither does an answer that is not a word. Every ratio is to the line's
 * letter height and an [inference] default, tuned in the device round.
 */
import type {Rect} from '../lasso';
import {isAccent, MARK_SHARE, median, type InkStroke, type Point, type Word} from './words';

/** A stroke taller than this many letter heights is a drawing, unless it is an ascender or a descender. */
export const TALL_SHARE = 2.5;
/**
 * An ascender («t», «l») or a descender («p», «g») leaves the line's letter band on one side only, by
 * at most this many letter heights, and is a letter however tall (#821: a «t» of 2.7 letter heights).
 * [inference: handwritten ascenders and descenders reach one to two x-heights.]
 */
export const REACH_SHARE = 2;
/** How far, in letter heights, the other end of an ascender or a descender may leave the band. */
export const BAND_SLACK_SHARE = 0.5;
/** A stroke wider than this many letter heights and flatter than FLAT_SHARE is a line or an arrow. */
export const LONG_SHARE = 6;
export const FLAT_SHARE = 0.5;
/** A stroke that crosses itself this often is a scribble. */
export const SCRIBBLE_CROSSINGS = 8;
/** The points a crossing count reads at most, so a long stroke stays cheap. */
export const CROSSING_POINTS = 200;
/**
 * A line whose letters are taller than this, in page pixels, is a drawing: the owner's x-height
 * is about 35 to 40 px (Ink2Pic brief › 8.11) [inference: a word is never written this large].
 */
export const MAX_LETTER_PX = 240;
/** A one-character answer for ink wider than this many letter heights is a shape («O» for a circle). */
export const ONE_CHAR_SHARE = 2;

export type Kept =
  | 'tall'
  | 'long'
  | 'scribble'
  | 'large'
  | 'empty'
  | 'no letter'
  | 'one character';

const width = (rect: Rect) => rect.right - rect.left;
const height = (rect: Rect) => rect.bottom - rect.top;

function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = side(c, d, a);
  const d2 = side(c, d, b);
  const d3 = side(a, b, c);
  const d4 = side(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** How often the stroke crosses itself, over at most CROSSING_POINTS of its points. */
export function selfCrossings(points: readonly Point[]): number {
  const step = Math.max(1, Math.ceil(points.length / CROSSING_POINTS));
  const sampled = points.filter((_, index) => index % step === 0);
  let count = 0;
  for (let i = 0; i + 1 < sampled.length; i += 1) {
    for (let j = i + 2; j + 1 < sampled.length; j += 1) {
      if (crosses(sampled[i], sampled[i + 1], sampled[j], sampled[j + 1])) {
        count += 1;
      }
    }
  }
  return count;
}

/** The share of the stroke's width, centred, whose points measure a shaft's height. */
export const SHAFT_SHARE = 0.5;

/**
 * The height of the stroke's middle SHAFT_SHARE of its width: a line's or an arrow's shaft, with an
 * arrow head at one end left out (#822). The box's height when fewer than two points lie there.
 */
export function shaftHeight(stroke: InkStroke): number {
  const {rect} = stroke;
  const margin = ((1 - SHAFT_SHARE) / 2) * width(rect);
  const ys = stroke.points
    .filter(p => p.x >= rect.left + margin && p.x <= rect.right - margin)
    .map(p => p.y);
  return ys.length < 2 ? height(rect) : Math.max(...ys) - Math.min(...ys);
}

/** Why one stroke stays handwriting, or null when it may be a letter. */
export function strokeKept(stroke: InkStroke, letterHeight: number): Kept | null {
  const {rect} = stroke;
  if (letterHeight > 0 && height(rect) > TALL_SHARE * letterHeight) {
    return 'tall';
  }
  // A line or an arrow: long, with a flat shaft. The shaft, not the box, is measured, so an arrow
  // whose head is taller than half a letter stays handwriting too (#822).
  if (width(rect) > LONG_SHARE * letterHeight && shaftHeight(stroke) < FLAT_SHARE * letterHeight) {
    return 'long';
  }
  if (selfCrossings(stroke.points) >= SCRIBBLE_CROSSINGS) {
    return 'scribble';
  }
  return null;
}

/**
 * The word's accents (#185, #206): strokes over its letters, measured against the line's letter
 * height and the median top of the word's strokes that are not small. They never count toward the
 * letter height, and an accent joins its letter, so it is never judged tall.
 */
export function accentsOf(word: Word): Set<InkStroke> {
  const letter = word.letterHeight;
  const tops = word.strokes
    .filter(stroke => height(stroke.rect) >= MARK_SHARE * letter)
    .map(stroke => stroke.rect.top);
  if (letter <= 0 || tops.length === 0) {
    return new Set();
  }
  const bandTop = median(tops);
  return new Set(word.strokes.filter(stroke => isAccent(stroke.rect, bandTop, letter)));
}

/** The letter band the other letters of the word draw: their median top and bottom. */
function bandOf(letters: readonly InkStroke[]): {top: number; bottom: number} | null {
  if (letters.length === 0) {
    return null;
  }
  return {top: median(letters.map(s => s.rect.top)), bottom: median(letters.map(s => s.rect.bottom))};
}

/** Whether a stroke leaves the letter band on one side only, within REACH_SHARE letter heights. */
export function ascendsOrDescends(rect: Rect, band: {top: number; bottom: number}, letterHeight: number): boolean {
  const slack = BAND_SLACK_SHARE * letterHeight;
  const reach = REACH_SHARE * letterHeight;
  const ascender = rect.top >= band.top - reach && rect.bottom <= band.bottom + slack;
  const descender = rect.top >= band.top - slack && rect.bottom <= band.bottom + reach;
  return ascender || descender;
}

/** Why the word stays handwriting before recognition, or null when it goes on. */
export function wordKept(word: Word): Kept | null {
  if (word.letterHeight > MAX_LETTER_PX) {
    return 'large';
  }
  const accents = accentsOf(word);
  for (const stroke of word.strokes) {
    // Weighed against the word's other letters, marks left out: a drawing among few letters pulls
    // the line's median up, and an accent or a bar pulls it down.
    const rest = word.strokes.filter(other => other !== stroke && !accents.has(other));
    const all = rest.map(other => height(other.rect));
    const letters = rest.filter(other => height(other.rect) >= MARK_SHARE * median(all));
    const others = letters.map(other => height(other.rect));
    const letterHeight = accents.has(stroke)
      ? 0
      : others.length
        ? median(others)
        : word.letterHeight;
    let kept = strokeKept(stroke, letterHeight);
    const band = bandOf(letters);
    if (kept === 'tall' && band && ascendsOrDescends(stroke.rect, band, letterHeight)) {
      // A letter part, not a drawing: still checked as a line or a scribble.
      kept = strokeKept(stroke, 0);
    }
    if (kept) {
      return kept;
    }
  }
  return null;
}

/** Why a recognition answer keeps the strokes, or null when it is a word to write. */
export function answerKept(text: string, word: Word): Kept | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return 'empty';
  }
  if (!/[\p{L}\p{N}]/u.test(trimmed)) {
    return 'no letter';
  }
  if (
    [...trimmed].length === 1 &&
    width(word.rect) > ONE_CHAR_SHARE * Math.max(1, word.letterHeight)
  ) {
    return 'one character';
  }
  return null;
}
