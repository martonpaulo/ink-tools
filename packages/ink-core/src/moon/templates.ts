import type {Point, Strokes} from './qcloud';

/**
 * Moon's 26 Grade 1 letters as synthetic strokes in a unit box, y down (#1041). The shapes follow
 * the catalogue of the Moon Uniform font ("Letters A-Z", `docs/catalogue.md` there), where every
 * source agrees on them. They are drawn here in code; nobody's handwriting is stored.
 */

const TURN = Math.PI * 2;
const pt = (x: number, y: number): Point => ({x, y});

/** An arc of an ellipse, from angle `a0` to `a1` in turns (0 right, a quarter down, a half left). */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, steps = 16): Point[] {
  return Array.from({length: steps + 1}, (_, i) => {
    const a = (a0 + ((a1 - a0) * i) / steps) * TURN;
    return pt(cx + r * Math.cos(a), cy + r * Math.sin(a));
  });
}

const line = (...xy: [number, number][]): Point[] => xy.map(([x, y]) => pt(x, y));

export const MOON_TEMPLATES: Readonly<Record<string, Strokes>> = {
  A: [line([0, 1], [0.5, 0], [1, 1])],
  B: [[...line([0, 0], [0, 0.6]), ...arc(0.4, 0.6, 0.4, 0.5, 0.25)]],
  C: [arc(0.5, 0.5, 0.5, -0.25, -0.75)],
  D: [arc(0.5, 0.5, 0.5, -0.25, 0.25)],
  E: [line([1, 0], [0, 0], [0, 1])],
  F: [[...line([0, 1], [0, 0.4]), ...arc(0.4, 0.4, 0.4, 0.5, 0.75)]],
  G: [[...line([1, 1], [1, 0.4]), ...arc(0.6, 0.4, 0.4, 0, -0.25)]],
  // The RNIB sheet's small half-filled ring: scale hides a ring's size, so H is a ring with a
  // stroke through its middle and is told from O by it.
  H: [arc(0.5, 0.5, 0.5, 0, 1, 24), line([0.5, 0], [0.5, 1])],
  I: [line([0.5, 0], [0.5, 1])],
  J: [[...line([1, 0], [1, 0.6]), ...arc(0.6, 0.6, 0.4, 0, 0.25)]],
  K: [line([1, 0], [0, 0.5], [1, 1])],
  L: [line([0, 0], [0, 1], [1, 1])],
  M: [line([0, 0], [1, 0], [1, 1])],
  N: [line([0, 1], [0, 0], [1, 1], [1, 0])],
  O: [arc(0.5, 0.5, 0.5, 0, 1, 24)],
  P: [line([0.1, 0.6], [0, 1], [1, 1])],
  Q: [line([0.9, 0.6], [1, 1], [0, 1])],
  R: [line([0, 0], [1, 1])],
  S: [line([0, 1], [1, 0])],
  T: [line([0, 0.5], [1, 0.5])],
  U: [arc(0.5, 0.5, 0.5, 0.5, 0)],
  V: [line([0, 0], [0.5, 1], [1, 0])],
  W: [arc(0.5, 0.5, 0.5, 0.5, 1)],
  X: [line([0, 0], [1, 0.5], [0, 1])],
  Y: [line([0, 1], [1, 1], [1, 0])],
  Z: [line([0, 0], [1, 0], [0, 1], [1, 1])],
};

/** The letters that have a template, in order. */
export const MOON_LETTERS = Object.keys(MOON_TEMPLATES).join('');
