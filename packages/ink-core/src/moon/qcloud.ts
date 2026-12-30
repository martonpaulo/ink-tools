/**
 * The $Q point-cloud recognizer (Vatavu, Anthony and Wobbrock, 2018) for a small set of shapes,
 * in pure TypeScript with no model file (#1041). $Q is the $P cloud match made faster: a lookup
 * table of nearest points gives a lower bound that ends a bad match early.
 *
 * $Q is under the New BSD license; its notice is in the repository's `NOTICE.md`.
 *
 * Unlike $1, the cloud is never turned to one angle, so shapes that differ only by orientation
 * (Moon's C and D, U and W) stay apart. Stroke order, stroke count and drawing direction do not
 * matter. shortcut: one fixed point count and scale rule (the paper's defaults), tune them when a
 * measured letter set needs it.
 */

export interface Point {
  x: number;
  y: number;
}

/** A shape drawn as one or more strokes, in any coordinates. */
export type Strokes = readonly (readonly Point[])[];

/** A normalized cloud, ready to compare, with its lookup table. */
export interface Cloud {
  points: Point[];
  /** Integer coordinates of the points, in `[0, GRID)`. */
  ints: {x: number; y: number}[];
  lut: Int16Array;
}

const POINTS = 32;
const GRID = 1024;
const LUT_SIZE = 64;
const CELL = GRID / LUT_SIZE;
const EPSILON = 0.5;

const sqDist = (a: Point, b: Point): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** Resamples all strokes to `n` points along their total length; a gap between strokes costs nothing. */
function resample(strokes: Strokes, n: number): Point[] {
  const flat: Point[] = [];
  const first: boolean[] = [];
  for (const stroke of strokes) {
    stroke.forEach((p, i) => {
      flat.push({x: p.x, y: p.y});
      first.push(i === 0);
    });
  }
  let length = 0;
  for (let i = 1; i < flat.length; i++) {
    if (!first[i]) length += Math.sqrt(sqDist(flat[i - 1], flat[i]));
  }
  if (length === 0) return Array.from({length: n}, () => ({...flat[0]}));
  const step = length / (n - 1);
  const out: Point[] = [{...flat[0]}];
  let carried = 0;
  const work = flat.map(p => ({...p}));
  for (let i = 1; i < work.length; i++) {
    if (first[i]) {
      out.push({...work[i]});
      carried = 0;
      continue;
    }
    let from = work[i - 1];
    let d = Math.sqrt(sqDist(from, work[i]));
    while (carried + d >= step && d > 0) {
      const t = (step - carried) / d;
      const q = {x: from.x + t * (work[i].x - from.x), y: from.y + t * (work[i].y - from.y)};
      out.push(q);
      d = Math.sqrt(sqDist(q, work[i]));
      from = q;
      carried = 0;
    }
    carried += d;
  }
  // Rounding can leave the last point out, or add a duplicate of it.
  while (out.length < n) out.push({...flat[flat.length - 1]});
  return out.slice(0, n);
}

/** Scales to a unit box by the longer side (keeping the aspect) and centers the centroid at 0. */
function normalize(points: Point[]): Point[] {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const size = Math.max(maxX - minX, maxY - minY) || 1;
  const scaled = points.map(p => ({x: (p.x - minX) / size, y: (p.y - minY) / size}));
  const cx = scaled.reduce((s, p) => s + p.x, 0) / scaled.length;
  const cy = scaled.reduce((s, p) => s + p.y, 0) / scaled.length;
  return scaled.map(p => ({x: p.x - cx, y: p.y - cy}));
}

function buildLut(ints: {x: number; y: number}[]): Int16Array {
  const lut = new Int16Array(LUT_SIZE * LUT_SIZE);
  for (let cx = 0; cx < LUT_SIZE; cx++) {
    for (let cy = 0; cy < LUT_SIZE; cy++) {
      let best = Infinity;
      let index = 0;
      ints.forEach((p, i) => {
        const d = (p.x - cx * CELL) ** 2 + (p.y - cy * CELL) ** 2;
        if (d < best) {
          best = d;
          index = i;
        }
      });
      lut[cx * LUT_SIZE + cy] = index;
    }
  }
  return lut;
}

/** Makes the cloud of a drawn shape; `undefined` when it has no point. */
export function makeCloud(strokes: Strokes): Cloud | undefined {
  if (!strokes.some(s => s.length > 0)) return undefined;
  const points = normalize(resample(strokes.filter(s => s.length > 0), POINTS));
  // The normalized points lie within [-1, 1] on each axis.
  const ints = points.map(p => ({
    x: Math.min(GRID - 1, Math.max(0, Math.round(((p.x + 1) / 2) * (GRID - 1)))),
    y: Math.min(GRID - 1, Math.max(0, Math.round(((p.y + 1) / 2) * (GRID - 1)))),
  }));
  return {points, ints, lut: buildLut(ints)};
}

function cloudDistance(a: Point[], b: Point[], start: number, minSoFar: number): number {
  const n = a.length;
  const matched = new Array<boolean>(n).fill(false);
  let sum = 0;
  let i = start;
  do {
    let index = -1;
    let min = Infinity;
    for (let j = 0; j < n; j++) {
      if (matched[j]) continue;
      const d = sqDist(a[i], b[j]);
      if (d < min) {
        min = d;
        index = j;
      }
    }
    matched[index] = true;
    sum += (1 - ((i - start + n) % n) / n) * min;
    if (sum >= minSoFar) return sum;
    i = (i + 1) % n;
  } while (i !== start);
  return sum;
}

function lowerBounds(a: Cloud, b: Cloud, step: number): number[] {
  const n = a.points.length;
  const sat: number[] = [];
  const lb = new Array<number>(Math.floor(n / step) + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const cell = Math.floor(a.ints[i].x / CELL) * LUT_SIZE + Math.floor(a.ints[i].y / CELL);
    const d = sqDist(a.points[i], b.points[b.lut[cell]]);
    sat.push(i === 0 ? d : sat[i - 1] + d);
    lb[0] += (n - i) * d;
  }
  for (let i = step, k = 1; i < n; i += step, k++) {
    lb[k] = lb[0] + i * sat[n - 1] - n * sat[i - 1];
  }
  // The cloud distance weights a point by (n - position) / n, so the sums are divided by n.
  return lb.map(v => v / n);
}

/** The $Q distance between two clouds: smaller is nearer. */
export function cloudMatch(a: Cloud, b: Cloud, minSoFar = Infinity): number {
  const n = a.points.length;
  const step = Math.floor(n ** (1 - EPSILON));
  const lb1 = lowerBounds(a, b, step);
  const lb2 = lowerBounds(b, a, step);
  let best = minSoFar;
  for (let i = 0, k = 0; i < n; i += step, k++) {
    if (lb1[k] < best) best = Math.min(best, cloudDistance(a.points, b.points, i, best));
    if (lb2[k] < best) best = Math.min(best, cloudDistance(b.points, a.points, i, best));
  }
  return best;
}
