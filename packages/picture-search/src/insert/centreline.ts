/**
 * A picture's lines as pen strokes, for «Break Apart» (#711, #848): one stroke along the middle of
 * each drawn line, with the line's width and pen grey, so the result erases and recolours as ink.
 * `traceMask` follows outlines, which makes every line two strokes around it; here the ink is
 * thinned (Zhang-Suen) to a one-pixel skeleton and the skeleton is chained into polylines, split
 * at its junctions. A region wider than the widest pen is not a line: it keeps its outline.
 * Pure: no SDK, no file, no network.
 */
import {simplify, traceMask, type InkMask, type Point, type Polyline} from './strokes';

/** One pen level per pixel: 0 paper, 1 #C9C9C9, 2 #9D9D9D, 3 black (`EinkPixels.inkLevels`). */
export type LevelMask = {width: number; height: number; level: ArrayLike<number>};

/** One stroke: its points in mask pixels, its width in mask pixels and its pen level (1 to 3). */
export type InkLine = {points: Polyline; width: number; level: number};

/** The darkest level, a black pen. */
const BLACK = 3;
/** A skeleton branch shorter than this, in pixels, hanging from a junction, is a thinning spur. */
const MIN_BRANCH = 3;
/** Zhang-Suen keeps a pixel with fewer ink neighbours than this, of eight. */
const MAX_NEIGHBOURS = 6;
/** The chamfer costs of a straight and a diagonal step: 3 and 4 approach 1 and the square root of 2. */
const STRAIGHT = 3;
const DIAGONAL = 4;
/** A pixel's centre, from its top-left corner. */
const CENTRE = 0.5;
/** The first simplification tolerance in mask pixels; doubled until the budget holds. */
const FIRST_TOLERANCE = 0.75;
/** No simplification coarser than this: past it the picture is refused, never cut. */
const MAX_TOLERANCE = 12;

/** The levels the native module sends: one '0' to '3' per pixel, row after row. */
export function levelsFromRows(width: number, height: number, rows: string): LevelMask {
  if (rows.length !== width * height) {
    throw new Error(`levels: ${rows.length} pixels for ${width} x ${height}`);
  }
  return {width, height, level: Array.from(rows, c => Number(c))};
}

/** The eight neighbours, clockwise from north, as Zhang-Suen names them P2 to P9. */
const AROUND: readonly [number, number][] = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

/** Zhang-Suen thinning of `dark` (1 for ink) in place: a one-pixel, 8-connected skeleton. */
export function thin(dark: Uint8Array, width: number, height: number): Uint8Array {
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height ? dark[y * width + x] : 0;
  let changed = true;
  while (changed) {
    changed = false;
    for (const pass of [0, 1]) {
      const remove: number[] = [];
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (!dark[y * width + x]) {
            continue;
          }
          const p = AROUND.map(([dx, dy]) => at(x + dx, y + dy));
          const count = p.reduce((n, v) => n + v, 0);
          let turns = 0;
          for (let i = 0; i < p.length; i += 1) {
            if (!p[i] && p[(i + 1) % p.length]) {
              turns += 1;
            }
          }
          // P2·P4·P6 and P4·P6·P8 on the first pass, P2·P4·P8 and P2·P6·P8 on the second.
          const [p2, , p4, , p6, , p8] = p;
          const first = pass === 0 ? p2 * p4 * p6 : p2 * p4 * p8;
          const second = pass === 0 ? p4 * p6 * p8 : p2 * p6 * p8;
          if (count >= 2 && count <= MAX_NEIGHBOURS && turns === 1 && first === 0 && second === 0) {
            remove.push(y * width + x);
          }
        }
      }
      for (const i of remove) {
        dark[i] = 0;
      }
      changed = changed || remove.length > 0;
    }
  }
  return dark;
}

/**
 * Each ink pixel's distance to the nearest paper pixel or the border, in pixels (chamfer 3-4, so
 * a diagonal step counts about 1.33): 1 on a line's edge.
 */
export function distanceToPaper(dark: Uint8Array, width: number, height: number): Float32Array {
  const far = STRAIGHT * (width + height);
  const d = new Float32Array(width * height);
  for (let i = 0; i < d.length; i += 1) {
    d[i] = dark[i] ? far : 0;
  }
  const get = (x: number, y: number) => (x >= 0 && y >= 0 && x < width && y < height ? d[y * width + x] : 0);
  const sweep = (steps: readonly [number, number, number][], ys: number[], xs: number[]) => {
    for (const y of ys) {
      for (const x of xs) {
        const i = y * width + x;
        if (d[i] === 0) {
          continue;
        }
        for (const [dx, dy, cost] of steps) {
          d[i] = Math.min(d[i], get(x + dx, y + dy) + cost);
        }
      }
    }
  };
  const range = (n: number) => Array.from({length: n}, (_, i) => i);
  const ahead: [number, number, number][] = [
    [-1, 0, STRAIGHT], [-1, -1, DIAGONAL], [0, -1, STRAIGHT], [1, -1, DIAGONAL],
  ];
  sweep(ahead, range(height), range(width));
  sweep(ahead.map(([dx, dy, cost]) => [-dx, -dy, cost]), range(height).reverse(), range(width).reverse());
  return d.map(v => v / STRAIGHT);
}

/** The 8-connected regions of `dark`, as lists of pixel indices. */
function regions(dark: Uint8Array, width: number, height: number): number[][] {
  const seen = new Uint8Array(dark.length);
  const found: number[][] = [];
  for (let start = 0; start < dark.length; start += 1) {
    if (!dark[start] || seen[start]) {
      continue;
    }
    const region: number[] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      region.push(i);
      const x = i % width;
      const y = Math.floor(i / width);
      for (const [dx, dy] of AROUND) {
        const nx = x + dx;
        const ny = y + dy;
        const j = ny * width + nx;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && dark[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    found.push(region);
  }
  return found;
}

/**
 * The skeleton neighbours of pixel `i`: a diagonal one counts only when neither pixel between them
 * is skeleton, so a thinned staircase reads as a path, not as junctions.
 */
function neighbours(skeleton: Uint8Array, width: number, height: number, i: number): number[] {
  const x = i % width;
  const y = Math.floor(i / width);
  const on = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < width && ny < height && skeleton[ny * width + nx] === 1;
  const out: number[] = [];
  for (const [dx, dy] of AROUND) {
    if (!on(x + dx, y + dy)) {
      continue;
    }
    if (dx !== 0 && dy !== 0 && (on(x + dx, y) || on(x, y + dy))) {
      continue;
    }
    out.push((y + dy) * width + x + dx);
  }
  return out;
}

/** The skeleton chained into pixel paths, split at junctions and ends; closed loops come back to their start. */
function chains(skeleton: Uint8Array, width: number, height: number, pixels: number[]): number[][] {
  const near = new Map<number, number[]>();
  for (const i of pixels) {
    if (skeleton[i]) {
      near.set(i, neighbours(skeleton, width, height, i));
    }
  }
  const used = new Set<string>();
  const edge = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const walk = (from: number, to: number): number[] => {
    const path = [from, to];
    used.add(edge(from, to));
    let previous = from;
    let at = to;
    while ((near.get(at) ?? []).length === 2) {
      const next = (near.get(at) as number[]).find(n => n !== previous && !used.has(edge(at, n)));
      if (next === undefined) {
        break;
      }
      used.add(edge(at, next));
      path.push(next);
      previous = at;
      at = next;
    }
    return path;
  };
  const paths: number[][] = [];
  // Paths start at an end or a junction first; what is left is closed loops.
  const nodes = [...near.keys()].filter(i => (near.get(i) as number[]).length !== 2);
  for (const node of [...nodes, ...near.keys()]) {
    for (const n of near.get(node) as number[]) {
      if (!used.has(edge(node, n))) {
        paths.push(walk(node, n));
      }
    }
  }
  // A lone skeleton pixel, such as a dot, is one short stroke.
  for (const [i, around] of near) {
    if (around.length === 0) {
      paths.push([i]);
    }
  }
  return paths;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * The picture's lines: one `InkLine` per skeleton branch, at the middle of the line, its width
 * the line's (twice the distance to paper, less the centre pixel) and its level the median of its
 * pixels. A region whose widest point passes `maxPenWidth` is a filled area and gives its outline
 * as black lines of `maxPenWidth`.
 */
export function centrelines(mask: LevelMask, maxPenWidth: number): InkLine[] {
  const {width, height, level} = mask;
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i += 1) {
    dark[i] = level[i] > 0 ? 1 : 0;
  }
  const distance = distanceToPaper(dark, width, height);
  const skeleton = thin(Uint8Array.from(dark), width, height);
  const point = (i: number): Point => ({x: (i % width) + CENTRE, y: Math.floor(i / width) + CENTRE});
  const lineWidth = (i: number) => Math.max(1, 2 * distance[i] - 1);
  const lines: InkLine[] = [];
  for (const region of regions(dark, width, height)) {
    const bones = region.filter(i => skeleton[i]);
    const widest = Math.max(...bones.map(lineWidth));
    if (widest > maxPenWidth) {
      const only = new Uint8Array(width * height);
      for (const i of region) {
        only[i] = 1;
      }
      const outline: InkMask = {width, height, dark: only};
      for (const loop of traceMask(outline)) {
        lines.push({points: loop, width: maxPenWidth, level: BLACK});
      }
      continue;
    }
    const paths = chains(skeleton, width, height, region);
    const kept = paths.length === 1 ? paths : paths.filter(path => path.length >= MIN_BRANCH);
    for (const path of kept) {
      lines.push({
        points: path.map(point),
        width: median(path.map(lineWidth)),
        level: median(path.map(i => level[i])),
      });
    }
  }
  return lines;
}

/**
 * The lines simplified, coarser and coarser, until they hold at most `maxPoints` points; null
 * when even the coarsest tolerance does not fit, so the caller refuses the picture by name
 * instead of dropping lines (#711).
 */
export function fitLines(lines: InkLine[], maxPoints: number): InkLine[] | null {
  for (let tolerance = FIRST_TOLERANCE; tolerance <= MAX_TOLERANCE; tolerance *= 2) {
    const simplified = lines.map(line => ({...line, points: simplify(line.points, tolerance)}));
    if (simplified.reduce((n, line) => n + line.points.length, 0) <= maxPoints) {
      return simplified;
    }
  }
  return null;
}
