/**
 * Shape recognition from the points of one stroke, in page pixels (#253). Pure logic, no SDK.
 *
 * Copied from Snap v0.9.0's src/recognize.ts (MIT, Copyright (c) 2026 Charles Cheval, see
 * ../NOTICE.md) and trimmed to the five shapes Smart Shapes draws: the brace, square root and axes
 * are gone, and the triangle and the square are this repository's own.
 *
 * Pipeline:
 *  1. a figure smaller than the minimum size stays ink, before anything else;
 *  2. resample the stroke at equal spacing;
 *  3. cut the overshoot: keep the path up to where it comes back closest to its start;
 *  4. count sharp corners along the closed loop;
 *  5. fit a circle, a minimum-area rectangle and a triangle, and measure their errors;
 *  6. an open stroke can only be an arrow, or an elbow arrow: two straight legs at a right angle (#868).
 */

export type P = {x: number; y: number};

export type Shape =
  | {kind: 'rect'; corners: [P, P, P, P]}
  | {kind: 'square'; corners: [P, P, P, P]}
  | {kind: 'circle'; cx: number; cy: number; r: number}
  | {kind: 'triangle'; corners: [P, P, P]}
  | {kind: 'arrow'; tail: P; tip: P; bend?: P; headless?: true};

export type ShapeKind = Shape['kind'];

export type RecognizeOptions = {
  /** 1 (strict) to 5 (lenient). */
  tolerance: number;
  /** Each shape's minimum size (px): a figure whose larger side is smaller is not that shape (#850). */
  minSize: Record<ShapeKind, number>;
  /** The shapes that are on. */
  shapes: Record<ShapeKind, boolean>;
  /** Arrows within this angle of horizontal or vertical are snapped to it (0 = never). */
  arrowSnapDegrees: number;
};

export type Metrics = {
  width: number;
  height: number;
  /** Distance between start and closest return point, relative to shape size. */
  gap: number;
  corners: number;
  rectErr: number;
  circErr: number;
  triErr: number;
};

export type Recognition = {
  shape: Shape | null;
  reason: string;
  metrics?: Metrics;
};

/** A rectangle whose sides differ by at most this share of the longer one is a square. */
export const SQUARE_SHARE = 0.12;

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** Resample to `n` points evenly spaced along the path. */
export function resample(points: P[], n: number): P[] {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist(points[i - 1], points[i]);
  }
  if (total === 0) {
    return Array.from({length: n}, () => points[0]);
  }
  const step = total / (n - 1);
  const out: P[] = [points[0]];
  let acc = 0;
  for (let i = 1; i < points.length && out.length < n; i++) {
    let prev = points[i - 1];
    const cur = points[i];
    let d = dist(prev, cur);
    while (d > 0 && acc + d >= step && out.length < n) {
      const t = (step - acc) / d;
      prev = {
        x: prev.x + t * (cur.x - prev.x),
        y: prev.y + t * (cur.y - prev.y),
      };
      out.push(prev);
      d = dist(prev, cur);
      acc = 0;
    }
    acc += d;
  }
  while (out.length < n) {
    out.push(points[points.length - 1]);
  }
  return out;
}

/** Sharp turns (> minTurn degrees) along a closed loop of evenly spaced points. */
export function countCorners(loop: P[], window = 4, minTurn = 50): number {
  const n = loop.length;
  const at = (i: number) => loop[((i % n) + n) % n];
  const turn: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = at(i - window);
    const b = at(i);
    const c = at(i + window);
    const a1 = Math.atan2(b.y - a.y, b.x - a.x);
    const a2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = Math.abs(a2 - a1);
    if (d > Math.PI) {
      d = 2 * Math.PI - d;
    }
    turn.push((d * 180) / Math.PI);
  }
  let corners = 0;
  for (let i = 0; i < n; i++) {
    if (turn[i] < minTurn) {
      continue;
    }
    let isPeak = true;
    for (let k = 1; k <= window && isPeak; k++) {
      const l = turn[(i - k + n) % n];
      const r = turn[(i + k) % n];
      // strict on one side so that a flat plateau counts once
      if (l >= turn[i] || r > turn[i]) {
        isPeak = false;
      }
    }
    if (isPeak) {
      corners++;
    }
  }
  return corners;
}

/** Least-squares circle fit (Kasa). */
export function fitCircle(pts: P[]): {
  cx: number;
  cy: number;
  r: number;
  err: number;
} {
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  let sxz = 0;
  let syz = 0;
  let sz = 0;
  const n = pts.length;
  // center the data for numerical stability
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  for (const p of pts) {
    const x = p.x - mx;
    const y = p.y - my;
    const z = x * x + y * y;
    sx += x;
    sy += y;
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
    sxz += x * z;
    syz += y * z;
    sz += z;
  }
  // Solve [sxx sxy sx; sxy syy sy; sx sy n] [D E F]^T = -[sxz syz sz]^T
  const m = [
    [sxx, sxy, sx, -sxz],
    [sxy, syy, sy, -syz],
    [sx, sy, n, -sz],
  ];
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) {
      if (Math.abs(m[r][c]) > Math.abs(m[piv][c])) {
        piv = r;
      }
    }
    [m[c], m[piv]] = [m[piv], m[c]];
    for (let r = 0; r < 3; r++) {
      if (r !== c && m[c][c] !== 0) {
        const f = m[r][c] / m[c][c];
        for (let k = c; k < 4; k++) {
          m[r][k] -= f * m[c][k];
        }
      }
    }
  }
  const D = m[0][3] / m[0][0];
  const E = m[1][3] / m[1][1];
  const F = m[2][3] / m[2][2];
  const cx = -D / 2;
  const cy = -E / 2;
  const r = Math.sqrt(Math.max(0, cx * cx + cy * cy - F));
  const err =
    r > 0
      ? pts.reduce(
          (s, p) => s + Math.abs(Math.hypot(p.x - mx - cx, p.y - my - cy) - r),
          0,
        ) /
        n /
        r
      : 1;
  return {cx: cx + mx, cy: cy + my, r, err};
}

const rotate = (p: P, a: number): P => ({
  x: p.x * Math.cos(a) - p.y * Math.sin(a),
  y: p.x * Math.sin(a) + p.y * Math.cos(a),
});

/**
 * Minimum-area enclosing rectangle over rotations of ±45°, and the mean distance of points to its
 * edges, measured at the drawn tilt. Its corners are that rectangle turned level about its centre:
 * a held square or rectangle always snaps with its sides parallel to the page's axes (#824).
 */
export function fitRect(pts: P[]) {
  let best = {area: Infinity, deg: 0, l: 0, t: 0, r: 0, b: 0};
  const box = (deg: number) => {
    const a = (-deg * Math.PI) / 180;
    let l = Infinity;
    let t = Infinity;
    let r = -Infinity;
    let b = -Infinity;
    for (const p of pts) {
      const q = rotate(p, a);
      l = Math.min(l, q.x);
      r = Math.max(r, q.x);
      t = Math.min(t, q.y);
      b = Math.max(b, q.y);
    }
    return {area: (r - l) * (b - t), deg, l, t, r, b};
  };
  for (let deg = -45; deg < 45; deg++) {
    const c = box(deg);
    if (c.area < best.area) {
      best = c;
    }
  }
  const a = (-best.deg * Math.PI) / 180;
  const small = Math.max(1, Math.min(best.r - best.l, best.b - best.t));
  const err =
    pts.reduce((s, p) => {
      const q = rotate(p, a);
      return (
        s +
        Math.min(
          Math.abs(q.x - best.l),
          Math.abs(q.x - best.r),
          Math.abs(q.y - best.t),
          Math.abs(q.y - best.b),
        )
      );
    }, 0) /
    pts.length /
    small;
  const centre = rotate({x: (best.l + best.r) / 2, y: (best.t + best.b) / 2}, -a);
  const halfW = (best.r - best.l) / 2;
  const halfH = (best.b - best.t) / 2;
  const corners: [P, P, P, P] = [
    {x: centre.x - halfW, y: centre.y - halfH},
    {x: centre.x + halfW, y: centre.y - halfH},
    {x: centre.x + halfW, y: centre.y + halfH},
    {x: centre.x - halfW, y: centre.y + halfH},
  ];
  return {corners, err, w: best.r - best.l, h: best.b - best.t};
}

/** Distance from `p` to the segment a-b. */
function toSegment(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return dist(p, {x: a.x + t * dx, y: a.y + t * dy});
}

/**
 * The triangle through a loop: its two farthest points, then the point farthest from their line;
 * the error is the mean distance of the loop to the triangle's nearest side, over its shortest
 * height, so a thin sliver is never a triangle.
 */
export function fitTriangle(loop: P[]): {corners: [P, P, P]; err: number} {
  let a = loop[0];
  let b = loop[0];
  let far = -1;
  for (const p of loop) {
    for (const q of loop) {
      const d = dist(p, q);
      if (d > far) {
        far = d;
        a = p;
        b = q;
      }
    }
  }
  let c = loop[0];
  let height = -1;
  for (const p of loop) {
    const h = toSegment(p, a, b);
    if (h > height) {
      height = h;
      c = p;
    }
  }
  const corners: [P, P, P] = [a, b, c];
  const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
  const longest = Math.max(dist(a, b), dist(b, c), dist(c, a), 1);
  const shortestHeight = Math.max(1, area2 / longest);
  const mean =
    loop.reduce(
      (s, p) =>
        s +
        Math.min(toSegment(p, a, b), toSegment(p, b, c), toSegment(p, c, a)),
      0,
    ) / loop.length;
  return {corners, err: mean / shortestHeight};
}

/** An equilateral triangle's height over its side, √3 / 2, and its centre's height over the base. */
const EQUILATERAL_HEIGHT = Math.sqrt(3) / 2;
const CENTRE_ABOVE_BASE = 1 / 3;

/**
 * A drawn triangle's corners turned into an equilateral triangle with a horizontal base (#823): the
 * mean side, the same centre (the corners' mean), pointing up or down, whichever has its corners
 * nearer the drawn ones. Page y grows downwards, so «up» has its apex at the smaller y.
 */
export function levelTriangle(corners: [P, P, P]): [P, P, P] {
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const cx = mean(corners.map(c => c.x));
  const cy = mean(corners.map(c => c.y));
  const side = Math.max(1, mean(corners.map((c, i) => dist(c, corners[(i + 1) % corners.length]))));
  // An equilateral triangle's centre is a third of its height above the base.
  const height = side * EQUILATERAL_HEIGHT;
  const pointing = (sign: 1 | -1): [P, P, P] => [
    {x: cx, y: cy - sign * height * (1 - CENTRE_ABOVE_BASE)},
    {x: cx + side / 2, y: cy + sign * height * CENTRE_ABOVE_BASE},
    {x: cx - side / 2, y: cy + sign * height * CENTRE_ABOVE_BASE},
  ];
  // How far the drawn corners are from a candidate's: each drawn corner to its nearest one.
  const misfit = (candidate: [P, P, P]) =>
    corners.reduce((sum, q) => sum + Math.min(...candidate.map(c => dist(q, c))), 0);
  const up = pointing(1);
  const down = pointing(-1);
  return misfit(up) <= misfit(down) ? up : down;
}

/** A rectangle's corners turned into a square of the mean side, same centre and tilt. */
export function squareOf(corners: [P, P, P, P]): [P, P, P, P] {
  const [c0, c1, , c3] = corners;
  const w = Math.max(1, dist(c0, c1));
  const h = Math.max(1, dist(c0, c3));
  const side = (w + h) / 2;
  const u = {x: (c1.x - c0.x) / w, y: (c1.y - c0.y) / w};
  const v = {x: (c3.x - c0.x) / h, y: (c3.y - c0.y) / h};
  const cx = corners.reduce((s, p) => s + p.x, 0) / 4;
  const cy = corners.reduce((s, p) => s + p.y, 0) / 4;
  const at = (su: number, sv: number): P => ({
    x: cx + (su * side * u.x + sv * side * v.x) / 2,
    y: cy + (su * side * u.y + sv * side * v.y) / 2,
  });
  return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
}

/** Cumulative path length at each point. */
function cumulative(path: P[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) {
    out.push(out[i - 1] + dist(path[i - 1], path[i]));
  }
  return out;
}

/**
 * Arrow drawn in one stroke: a straight shaft from the start, then a small head at its far end
 * (tip, barb, tip, barb, or a closed triangle). The tip is the first point farthest from the start;
 * the head must stay small, go back behind the tip and reach both sides of the shaft. The head is
 * every point from where the path first comes within the head's reach of the tip, so a closed head
 * drawn from its base (base, one corner, tip, other corner, base) has both sides (#822).
 */
/** The first point of the path that reaches its farthest distance from the start, within a small slack. */
function farthestIdx(path: P[]): number {
  const far = Math.max(...path.map(q => dist(q, path[0])));
  const slack = Math.max(4, 0.015 * far);
  return path.findIndex(q => dist(q, path[0]) >= far - slack);
}

/** Degrees between a line and the nearest page axis. */
function axisOffset(a: P, b: P): number {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return Math.abs(deg - Math.round(deg / 90) * 90);
}

/** Whether the path after the tip is long and wide enough to be a head. */
function hasHead(path: P[], tipIdx: number, span: number): boolean {
  const len = cumulative(path);
  return len[len.length - 1] - len[tipIdx] >= 15 && span >= 10;
}

/**
 * Why a head, the path from `headIdx` on, is no arrowhead for a shaft of `length` pointing along
 * `u` into `tip`, or null when it is one: too big, not pointing back, or on one side only.
 */
function headFault(head: P[], tip: P, u: P, span: number, length: number): string | null {
  const along = (q: P) => (q.x - tip.x) * u.x + (q.y - tip.y) * u.y;
  const side = (q: P) => (q.x - tip.x) * -u.y + (q.y - tip.y) * u.x;
  if (span > 0.6 * length) {
    return 'head too big for the shaft';
  }
  if (-Math.min(...head.map(along)) < 0.2 * span) {
    return 'head does not point back';
  }
  const left = Math.max(...head.map(side));
  const right = -Math.min(...head.map(side));
  return Math.min(left, right) < 0.25 * span ? 'head on one side only' : null;
}

/** How far from the tip, in head spans, a point still belongs to the head (#822). */
const HEAD_REACH = 1.15;

export function recognizeArrow(
  path: P[],
  minSize: number,
  k: number,
  snapDegrees: number,
): {shape: Shape | null; reason: string} {
  const tail = path[0];
  // The head often passes through the tip again: take the FIRST point that reaches the farthest
  // distance, within a small slack.
  const tipIdx = farthestIdx(path);
  const tip = path[tipIdx];
  const chord = dist(tail, tip);
  if (chord < minSize) {
    return {shape: null, reason: 'arrow: shaft too short'};
  }
  const u = {x: (tip.x - tail.x) / chord, y: (tip.y - tail.y) / chord};
  const lateral = (q: P, o: P) => (q.x - o.x) * -u.y + (q.y - o.y) * u.x;
  const span = Math.max(...path.slice(tipIdx).map(q => dist(q, tip)));
  // The head starts where the path first comes within its reach of the tip: a corner of a closed
  // head drawn before the tip lies about as far from the tip as the last corner does.
  const reach = HEAD_REACH * span;
  const headIdx = Math.max(1, Math.min(tipIdx, path.findIndex(q => dist(q, tip) <= reach)));

  // Shaft straightness: largest and mean distance to the start-to-tip line, up to the head.
  const shaft = path.slice(0, headIdx + 1);
  const devs = shaft.map(q => Math.abs(lateral(q, tail)));
  const maxDev = Math.max(...devs) / chord;
  const meanDev = devs.reduce((s, d) => s + d, 0) / devs.length / chord;
  if (maxDev > 0.09 * k || meanDev > 0.04 * k) {
    return {
      shape: null,
      reason: `arrow: shaft not straight (${(maxDev * 100).toFixed(0)}%)`,
    };
  }

  if (!hasHead(path, tipIdx, span)) {
    return {shape: null, reason: 'arrow: no head'};
  }
  const fault = headFault(path.slice(headIdx), tip, u, span, chord);
  if (fault) {
    return {shape: null, reason: `arrow: ${fault}`};
  }
  return {
    shape: {kind: 'arrow', tail, tip: snapDirection(tail, tip, snapDegrees)},
    reason: 'arrow',
  };
}

/** How far, in degrees, an elbow's leg may lie from the page axes (scaled by the tolerance) (#868). */
const ELBOW_AXIS_DEGREES = 20;
/** A leg's largest distance to its own line, as a share of its length (scaled by the tolerance). */
const ELBOW_LEG_BOW = 0.12;
/** The corner's smallest distance from the start-to-tip line, as a share of that line. */
const ELBOW_MIN_BEND = 0.2;
/** An elbow's shorter leg, as a share of its longer one. */
const ELBOW_LEG_RATIO = 0.25;

/**
 * Elbow arrow drawn in one stroke (#868): a leg from the start to a corner, a second leg at a right
 * angle to the corner's far end, and an optional head there, like the arrow's. The legs are turned
 * to the page axes: the corner takes the x of one end and the y of the other.
 */
export function recognizeElbow(
  path: P[],
  minSize: number,
  k: number,
): {shape: Shape | null; reason: string} {
  const tail = path[0];
  const farIdx = farthestIdx(path);
  // On a diagonal chord a barb can lie farther from the start than the tip does, so the tip is also
  // tried earlier along the path; the first candidate that makes an elbow wins.
  const first = elbowAt(path, farIdx, minSize, k);
  for (let i = farIdx - 1; !first.shape && i > farIdx - ELBOW_TIP_SEARCH && i > 1; i--) {
    const found = elbowAt(path, i, minSize, k);
    if (found.shape) {
      return found;
    }
  }
  return first;
}

/** How many points back from the farthest one the elbow's tip is looked for. */
const ELBOW_TIP_SEARCH = 40;

function elbowAt(
  path: P[],
  tipIdx: number,
  minSize: number,
  k: number,
): {shape: Shape | null; reason: string} {
  const tail = path[0];
  const tip = path[tipIdx];
  if (dist(tail, tip) < minSize) {
    return {shape: null, reason: 'elbow: too short'};
  }
  const span = Math.max(...path.slice(tipIdx).map(q => dist(q, tip)));
  const headIdx = Math.max(1, Math.min(tipIdx, path.findIndex(q => dist(q, tip) <= HEAD_REACH * span)));
  const body = path.slice(0, headIdx + 1);
  // The corner is the body point farthest from the line from the start to the tip.
  const chord = dist(tail, tip);
  const off = (q: P) => Math.abs((q.x - tail.x) * (tip.y - tail.y) - (q.y - tail.y) * (tip.x - tail.x)) / chord;
  let cornerIdx = 0;
  body.forEach((q, i) => {
    if (off(q) > off(body[cornerIdx])) {
      cornerIdx = i;
    }
  });
  const corner = body[cornerIdx];
  const first = dist(tail, corner);
  const second = dist(corner, tip);
  if (off(corner) < ELBOW_MIN_BEND * chord || Math.min(first, second) < ELBOW_LEG_RATIO * Math.max(first, second)) {
    return {shape: null, reason: 'elbow: no bend'};
  }
  const bow = (leg: P[], a: P, b: P) => {
    const len = dist(a, b);
    return Math.max(...leg.map(q => Math.abs((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) / len)) / len;
  };
  if (
    bow(body.slice(0, cornerIdx + 1), tail, corner) > ELBOW_LEG_BOW * k ||
    bow(body.slice(cornerIdx), corner, tip) > ELBOW_LEG_BOW * k
  ) {
    return {shape: null, reason: 'elbow: legs not straight'};
  }
  if (Math.max(axisOffset(tail, corner), axisOffset(corner, tip)) > ELBOW_AXIS_DEGREES * k) {
    return {shape: null, reason: 'elbow: legs off the page axes'};
  }
  // Vertical first when the first leg is the more vertical one.
  const verticalFirst = Math.abs(corner.y - tail.y) > Math.abs(corner.x - tail.x);
  const bend = verticalFirst ? {x: tail.x, y: tip.y} : {x: tip.x, y: tail.y};
  const lastLeg = dist(bend, tip);
  if (!hasHead(path, tipIdx, span)) {
    return {shape: {kind: 'arrow', tail, tip, bend, headless: true}, reason: 'elbow line'};
  }
  // The head, judged along the last leg as the straight arrow's is along its shaft.
  const u = {x: (tip.x - bend.x) / lastLeg, y: (tip.y - bend.y) / lastLeg};
  if (headFault(path.slice(headIdx), tip, u, span, lastLeg)) {
    return {shape: null, reason: 'elbow: head not recognized'};
  }
  return {shape: {kind: 'arrow', tail, tip, bend}, reason: 'elbow arrow'};
}

/** Keeps the tail; turns the shaft to horizontal or vertical when it is within `maxDegrees` of it. */
export function snapDirection(tail: P, tip: P, maxDegrees: number): P {
  const dx = tip.x - tail.x;
  const dy = tip.y - tail.y;
  if (axisOffset(tail, tip) > maxDegrees) {
    return tip;
  }
  return Math.abs(dx) >= Math.abs(dy)
    ? {x: tip.x, y: tail.y}
    : {x: tail.x, y: tip.y};
}

/** Angle between each barb and the shaft. */
const BARB_DEGREES = 30;

/**
 * Arrow as one polyline: tail, tip, barb, barb, tip, then the head is filled. Geometries cannot be
 * filled, so the polyline zigzags across the triangle, rung after rung, `fillSpacing` apart: rungs
 * closer than the line width merge into a solid head.
 */
export function arrowPoints(
  tail: P,
  tip: P,
  headLength: number,
  fillSpacing = 0,
): P[] {
  const len = Math.max(1, dist(tail, tip));
  const h = headLength;
  const bx = (tail.x - tip.x) / len;
  const by = (tail.y - tip.y) / len;
  const a = (BARB_DEGREES * Math.PI) / 180;
  const barb = (s: number) => ({
    x: tip.x + h * (bx * Math.cos(s * a) - by * Math.sin(s * a)),
    y: tip.y + h * (bx * Math.sin(s * a) + by * Math.cos(s * a)),
  });
  const left = barb(1);
  const right = barb(-1);
  const pts = [tail, tip, left, right, tip];
  if (fillSpacing > 0) {
    const rungs = Math.ceil((h * Math.cos(a)) / fillSpacing);
    const along = (end: P, f: number) => ({
      x: tip.x + f * (end.x - tip.x),
      y: tip.y + f * (end.y - tip.y),
    });
    for (let i = 1; i <= rungs; i++) {
      const f = i / rungs;
      pts.push(
        ...(i % 2
          ? [along(left, f), along(right, f)]
          : [along(right, f), along(left, f)]),
      );
    }
  }
  return pts;
}

export function recognize(raw: P[], opts: RecognizeOptions): Recognition {
  if (raw.length < 8) {
    return {shape: null, reason: 'stroke too short'};
  }
  const path = resample(raw, 128);
  const xs = path.map(p => p.x);
  const ys = path.map(p => p.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const big = Math.max(width, height);
  // A shape is a candidate only when it is on and the figure reaches its own smallest size (#850).
  const kinds = (Object.keys(opts.shapes) as ShapeKind[]).filter(
    shape => opts.shapes[shape] && big >= opts.minSize[shape],
  );
  const on = (shape: ShapeKind) => kinds.includes(shape);
  if (kinds.length === 0) {
    return {
      shape: null,
      reason: `too small (${Math.round(width)}x${Math.round(height)} px)`,
    };
  }
  // Tolerance 1..5 gives a factor 0.6..1.4 on every threshold.
  const k = 0.4 + 0.2 * Math.min(5, Math.max(1, opts.tolerance));

  // Where does the path come back closest to its start (second half)? Cut the overshoot there.
  let end = path.length - 1;
  for (let j = path.length / 2; j < path.length; j++) {
    if (dist(path[j], path[0]) < dist(path[end], path[0])) {
      end = j;
    }
  }
  const gap = dist(path[end], path[0]) / big;
  const loop = resample([...path.slice(0, end + 1), path[0]], 65).slice(0, 64);

  const circle = fitCircle(loop);
  const rect = fitRect(loop);
  const tri = fitTriangle(loop);
  // Corners are counted on a loop fine enough for the short side: with a fixed 64 points, the two
  // corners of a long thin rectangle's short side merged into one.
  const shortSide = Math.max(1, Math.min(rect.w, rect.h));
  const perimeter = 2 * (rect.w + rect.h);
  const fine = Math.min(
    512,
    Math.max(64, Math.ceil(perimeter / (shortSide / 8))),
  );
  const corners = countCorners(
    fine === 64
      ? loop
      : resample([...path.slice(0, end + 1), path[0]], fine + 1).slice(0, fine),
  );
  const metrics: Metrics = {
    width,
    height,
    gap,
    corners,
    rectErr: rect.err,
    circErr: circle.err,
    triErr: tri.err,
  };

  if (gap > 0.25 * k) {
    if (!on('arrow')) {
      return {shape: null, reason: 'shape not closed', metrics};
    }
    let arrow = recognizeArrow(path, opts.minSize.arrow, k, opts.arrowSnapDegrees);
    if (!arrow.shape) {
      const elbow = recognizeElbow(path, opts.minSize.arrow, k);
      if (elbow.shape || elbow.reason !== 'elbow: no bend') {
        arrow = elbow;
      }
    }
    return {
      ...arrow,
      reason: arrow.shape ? arrow.reason : `shape not closed; ${arrow.reason}`,
      metrics,
    };
  }
  const boxy =
    Math.min(rect.w, rect.h) >=
      Math.min(opts.minSize.square, opts.minSize.rect) / 2 &&
    ((corners >= 3 && corners <= 6 && rect.err <= 0.07 * k) ||
      (rect.err <= 0.03 * k && circle.err > 0.05));
  if (boxy && rect.err <= circle.err && rect.err <= tri.err) {
    const squareish =
      Math.abs(rect.w - rect.h) <= SQUARE_SHARE * Math.max(rect.w, rect.h);
    if (squareish && on('square')) {
      return {
        shape: {kind: 'square', corners: squareOf(rect.corners)},
        reason: 'square',
        metrics,
      };
    }
    if (on('rect')) {
      return {
        shape: {kind: 'rect', corners: rect.corners},
        reason: 'rectangle',
        metrics,
      };
    }
  }
  const triangleOk =
    on('triangle') && corners >= 2 && corners <= 4 && tri.err <= 0.06 * k;
  if (triangleOk && tri.err < rect.err) {
    return {
      shape: {kind: 'triangle', corners: levelTriangle(tri.corners)},
      reason: 'triangle',
      metrics,
    };
  }
  const aspect =
    Math.max(rect.w, rect.h) / Math.max(1, Math.min(rect.w, rect.h));
  const circleOk =
    on('circle') &&
    corners <= 3 &&
    circle.err <= 0.09 * k &&
    aspect <= 1 + 0.5 * k;
  if (circleOk) {
    // Always a perfect circle, even from a slightly oval stroke.
    return {
      shape: {kind: 'circle', cx: circle.cx, cy: circle.cy, r: circle.r},
      reason: 'circle',
      metrics,
    };
  }
  return {shape: null, reason: 'shape not recognized', metrics};
}
