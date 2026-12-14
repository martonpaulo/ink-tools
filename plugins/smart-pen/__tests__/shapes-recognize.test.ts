/**
 * Recognition over generated hand-drawn strokes (#253): the five shapes are recognized, and a
 * figure under the minimum size, such as a «T», an «A» or an «O» at handwriting size, stays ink.
 * Whether the pen was held is checked before recognition (snap.test.ts).
 */
import {
  levelTriangle,
  recognize,
  squareOf,
  type P,
  type RecognizeOptions,
} from '../src/modules/shapes/recognize';
import {geometryFor} from '../src/modules/shapes/geometry';
import {
  DEFAULT_SETTINGS,
  minSizePx,
  PX_PER_MM,
  SNAP_DEGREES,
  TOLERANCE,
} from '../src/modules/shapes/settings';
import {
  arc,
  arrow,
  elbow,
  hand,
  polyline,
  rect,
  rotateAll,
} from '../test-support/strokes';

const opts: RecognizeOptions = {
  tolerance: TOLERANCE,
  minSize: minSizePx(DEFAULT_SETTINGS),
  shapes: DEFAULT_SETTINGS.shapes,
  arrowSnapDegrees: SNAP_DEGREES,
};
const kind = (pts: P[], o = opts) => recognize(pts, o).shape?.kind ?? null;
const triangle = (a: P, b: P, c: P) =>
  polyline([a, b, c, {x: a.x + 4, y: a.y - 4}]);

describe("each shape's own smallest size (#850)", () => {
  const sized = (circle: number, arrowMm: number): RecognizeOptions => ({
    ...opts,
    minSize: minSizePx({
      ...DEFAULT_SETTINGS,
      minSizeMm: {...DEFAULT_SETTINGS.minSizeMm, circle, arrow: arrowMm},
    }),
  });
  // shortcut: generated strokes stand in for the pen tape of the 2026-12-13 round, which lives on
  // the Mac; a test over the tape replaces these when it is committed as a fixture.
  const circle10mm = hand(arc(400, 400, 5 * PX_PER_MM, 5 * PX_PER_MM, 1.05), 2);
  const arrow20mm = hand(
    arrow({x: 100, y: 300}, {x: 100 + 20 * PX_PER_MM, y: 300}, 40, 'open-v'),
    2,
  );
  test('with circle at 8 mm and arrow at 32 mm, a 10 mm circle snaps and a 20 mm arrow stays ink', () => {
    expect(kind(circle10mm, sized(8, 32))).toBe('circle');
    expect(kind(arrow20mm, sized(8, 32))).toBeNull();
  });
  test('the same strokes follow the sizes the other way', () => {
    expect(kind(circle10mm, sized(16, 16))).toBeNull();
    expect(kind(arrow20mm, sized(16, 16))).toBe('arrow');
  });
});

describe('the five shapes', () => {
  test('a wobbly rectangle', () =>
    expect(kind(hand(rect(100, 100, 700, 400), 8))).toBe('rect'));
  test('a square is drawn as a square of equal sides', () => {
    const {shape} = recognize(hand(rect(200, 200, 580, 600), 8), opts);
    if (shape?.kind !== 'square') {
      throw new Error(`expected a square, got ${shape?.kind}`);
    }
    const [a, b, , d] = shape.corners;
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(
      Math.hypot(d.x - a.x, d.y - a.y),
      5,
    );
  });
  test('a wobbly circle', () =>
    expect(kind(hand(arc(500, 500, 200, 200, 1.05), 6))).toBe('circle'));
  test('an upright triangle', () =>
    expect(
      kind(
        hand(triangle({x: 200, y: 700}, {x: 500, y: 200}, {x: 800, y: 700}), 5),
      ),
    ).toBe('triangle'));
  test('a right triangle, tilted', () =>
    expect(
      kind(
        hand(
          rotateAll(
            triangle({x: 200, y: 200}, {x: 200, y: 700}, {x: 700, y: 700}),
            20,
            {x: 450, y: 450},
          ),
          4,
        ),
      ),
    ).toBe('triangle'));
  test('an arrow', () =>
    expect(
      kind(
        hand(arrow({x: 100, y: 300}, {x: 800, y: 330}, 60, 'barb-tip-barb'), 3),
      ),
    ).toBe('arrow'));
});

describe('an elbow arrow (#868)', () => {
  // The four turns of the owner's note and their mirrors: the corner sits at the start's x or y.
  const o = {x: 400, y: 400};
  const turns: [string, P, P, P][] = [
    ['down then right', o, {x: 400, y: 700}, {x: 800, y: 700}],
    ['up then right', {x: 400, y: 700}, {x: 400, y: 400}, {x: 800, y: 400}],
    ['down then left', {x: 800, y: 400}, {x: 800, y: 700}, {x: 400, y: 700}],
    ['up then left', {x: 800, y: 700}, {x: 800, y: 400}, {x: 400, y: 400}],
    ['right then down', o, {x: 800, y: 400}, {x: 800, y: 700}],
    ['right then up', {x: 400, y: 700}, {x: 800, y: 700}, {x: 800, y: 400}],
    ['left then down', {x: 800, y: 400}, o, {x: 400, y: 700}],
    ['left then up', {x: 800, y: 700}, {x: 400, y: 700}, {x: 400, y: 400}],
  ];
  test.each(turns)('%s, with a head', (_name, a, c, b) => {
    for (const style of ['barb-tip-barb', 'open-v', 'closed-from-base'] as const) {
      const {shape, reason} = recognize(hand(elbow(a, c, b, 50, style), 3), opts);
      if (shape?.kind !== 'arrow' || !shape.bend) {
        throw new Error(`expected an elbow arrow for ${style}, got ${reason}`);
      }
      expect(shape.headless).toBeUndefined();
      // The corner takes the x of one end and the y of the other: a right angle on the axes.
      const [x, y] = [shape.bend.x, shape.bend.y];
      expect([shape.tail.x, shape.tip.x]).toContain(x);
      expect([shape.tail.y, shape.tip.y]).toContain(y);
    }
  });
  test.each(turns)('%s, with no head, is an elbow line', (_name, a, c, b) => {
    const {shape} = recognize(hand(elbow(a, c, b, 50), 3), opts);
    expect(shape).toMatchObject({kind: 'arrow', headless: true});
    expect((shape as {bend?: P}).bend).toBeDefined();
  });
  test('the clean elbow arrow is two legs and a closed head', () => {
    const {shape} = recognize(hand(elbow(o, {x: 400, y: 700}, {x: 800, y: 700}, 50, 'open-v'), 3), opts);
    const {points} = geometryFor(shape!, {type: 0, color: 0, width: 300}, false) as {points: P[]};
    expect(points[0].x).toBe(points[1].x);
    expect(points[1].y).toBe(points[2].y);
    expect(points[5]).toEqual(points[2]);
  });
  test('a diagonal line with a bow stays ink', () =>
    expect(kind(hand(arrow({x: 100, y: 100}, {x: 700, y: 500}, 50, 'open-v', 30, 0.3), 3))).toBeNull());
});

describe('what stays ink', () => {
  // About 4 mm tall, the size of a handwritten capital (the owner's x-height is 35 to 40 px).
  test('a «T» at handwriting size', () =>
    expect(
      recognize(
        polyline([
          {x: 100, y: 100},
          {x: 140, y: 100},
          {x: 120, y: 100},
          {x: 120, y: 150},
        ]),
        opts,
      ).reason,
    ).toMatch(/too small/));
  test('an «A» at handwriting size', () =>
    expect(
      recognize(
        polyline([
          {x: 100, y: 150},
          {x: 120, y: 100},
          {x: 140, y: 150},
          {x: 130, y: 125},
          {x: 110, y: 125},
        ]),
        opts,
      ).reason,
    ).toMatch(/too small/));
  test('an «O» at handwriting size', () =>
    expect(recognize(arc(120, 120, 20, 25, 1.05), opts).reason).toMatch(
      /too small/,
    ));
  // #822: the owner draws a closed head from its base, which read as «head on one side only».
  test.each(['closed-from-base', 'triangle', 'open-v', 'barb-tip-barb'] as const)(
    'an arrow whose head is drawn as %s',
    style => {
      for (const [a, b] of [
        [{x: 100, y: 300}, {x: 800, y: 330}],
        [{x: 600, y: 600}, {x: 150, y: 200}],
      ]) {
        for (const h of [40, 60, 90]) {
          expect(kind(hand(arrow(a, b, h, style), 3))).toBe('arrow');
        }
      }
    },
  );
  // #822, D198 A: every clean arrow draws a closed head, whichever head the person drew.
  test.each(['closed-from-base', 'triangle', 'open-v', 'barb-tip-barb'] as const)(
    'the clean arrow of a head drawn as %s has a closed head',
    style => {
      const found = recognize(
        hand(arrow({x: 100, y: 300}, {x: 800, y: 330}, 60, style), 3),
        opts,
      ).shape;
      expect(found?.kind).toBe('arrow');
      const {points} = geometryFor(found!, {type: 0, color: 0, width: 300}, false) as {
        points: P[];
      };
      // tail, tip, one barb, the other barb, the tip again: the head's three sides.
      expect(points[4]).toEqual(points[1]);
      expect(points[2]).not.toEqual(points[3]);
    },
  );
  test('a small arrow under the minimum size', () =>
    expect(
      kind(
        hand(arrow({x: 100, y: 300}, {x: 160, y: 300}, 15, 'barb-tip-barb'), 1),
      ),
    ).toBeNull());
  test('a straight line, the native Smart Straight Line', () =>
    expect(
      kind(
        polyline([
          {x: 100, y: 100},
          {x: 800, y: 120},
        ]),
      ),
    ).toBeNull());
  test('a very flat ellipse', () =>
    expect(kind(arc(500, 500, 400, 110, 1.02))).toBeNull());
  test('a shape turned off', () =>
    expect(
      kind(hand(arc(500, 500, 200, 200, 1.05), 6), {
        ...opts,
        shapes: {...opts.shapes, circle: false},
      }),
    ).toBeNull());
  test('a square with Square off is a rectangle', () =>
    expect(
      kind(hand(rect(200, 200, 580, 600), 8), {
        ...opts,
        shapes: {...opts.shapes, square: false},
      }),
    ).toBe('rect'));
});

test('squareOf keeps the centre and the tilt', () => {
  const corners = squareOf([
    {x: 0, y: 0},
    {x: 100, y: 0},
    {x: 100, y: 80},
    {x: 0, y: 80},
  ]);
  expect(corners[0]).toEqual({x: 5, y: -5});
  expect(corners[2]).toEqual({x: 95, y: 85});
});

describe('a held triangle comes out equilateral and level (#823)', () => {
  const sides = ([a, b, c]: [P, P, P]) => [Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(b.x - c.x, b.y - c.y), Math.hypot(c.x - a.x, c.y - a.y)];
  const centre = (c: readonly P[]) => ({x: (c[0].x + c[1].x + c[2].x) / 3, y: (c[0].y + c[1].y + c[2].y) / 3});
  /** The apex's side of the base: -1 above it (pointing up), 1 below it. */
  const pointing = (c: [P, P, P]) => {
    const base = c.filter((p, i) => c.some((q, j) => j !== i && Math.abs(q.y - p.y) < 1e-6));
    const apex = c.find(p => !base.includes(p))!;
    return Math.sign(apex.y - base[0].y);
  };
  const triangleOf = (pts: P[]): [P, P, P] => {
    const {shape} = recognize(pts, opts);
    if (shape?.kind !== 'triangle') {
      throw new Error(`expected a triangle, got ${shape?.kind}`);
    }
    return shape.corners;
  };

  test('a tilted, uneven triangle becomes equilateral with a horizontal base, at the same centre', () => {
    const drawn: [P, P, P] = [{x: 220, y: 690}, {x: 540, y: 230}, {x: 790, y: 640}];
    const corners = triangleOf(hand(rotateAll(triangle(...drawn), 12, {x: 500, y: 500}), 5));
    const [s0, s1, s2] = sides(corners);
    expect(Math.abs(s0 - s1)).toBeLessThan(0.5);
    expect(Math.abs(s1 - s2)).toBeLessThan(0.5);
    const flat = corners.filter((p, i) => corners.some((q, j) => j !== i && Math.abs(q.y - p.y) < 1e-6));
    expect(flat).toHaveLength(2);
    // Within 2% of the side: the centre is the fitted corners', which a wobbly hand moves a little.
    const fitted = centre(corners);
    const drawnCentre = centre(rotateAll(drawn, 12, {x: 500, y: 500}));
    expect(Math.hypot(fitted.x - drawnCentre.x, fitted.y - drawnCentre.y)).toBeLessThan(0.02 * s0);
  });

  test('the centre and the mean side are kept exactly', () => {
    const drawn: [P, P, P] = [{x: 100, y: 400}, {x: 260, y: 120}, {x: 430, y: 380}];
    const corners = levelTriangle(drawn);
    const a = centre(drawn);
    const b = centre(corners);
    expect(b.x).toBeCloseTo(a.x, 6);
    expect(b.y).toBeCloseTo(a.y, 6);
    const mean = sides(drawn).reduce((s, x) => s + x, 0) / 3;
    for (const side of sides(corners)) {
      expect(side).toBeCloseTo(mean, 6);
    }
  });

  test('an apex above the base points up, below points down, and a turned one picks the nearer', () => {
    expect(pointing(levelTriangle([{x: 0, y: 300}, {x: 160, y: 20}, {x: 330, y: 290}]))).toBe(-1);
    expect(pointing(levelTriangle([{x: 0, y: 0}, {x: 160, y: 280}, {x: 330, y: 10}]))).toBe(1);
    // An equilateral triangle pointing up, turned: pointing down is the same triangle turned 60
    // degrees, so 20 degrees stays up, while 40 and 80 degrees (20 from a down one) point down.
    const up: P[] = [{x: 500, y: 300}, {x: 673.2, y: 600}, {x: 326.8, y: 600}];
    const turned = (deg: number) => levelTriangle(rotateAll(up, deg, {x: 500, y: 500}) as [P, P, P]);
    expect(pointing(turned(20))).toBe(-1);
    expect(pointing(turned(40))).toBe(1);
    expect(pointing(turned(80))).toBe(1);
  });
});

describe('a held square or rectangle always snaps level (#824)', () => {
  const level = (c: readonly P[]) =>
    c.every((p, i) => {
      const q = c[(i + 1) % c.length];
      return Math.abs(p.x - q.x) < 1e-6 || Math.abs(p.y - q.y) < 1e-6;
    });
  const box = (pts: P[]) => {
    const {shape} = recognize(pts, opts);
    if (shape?.kind !== 'rect' && shape?.kind !== 'square') {
      throw new Error(`expected a rectangle or a square, got ${shape?.kind}`);
    }
    return shape;
  };
  const centre = (c: readonly P[]) => ({x: (c[0].x + c[2].x) / 2, y: (c[0].y + c[2].y) / 2});

  test.each([5, 20, 40, -30])('a rectangle tilted %i degrees comes out level, at its centre', deg => {
    const shape = box(hand(rotateAll(rect(200, 300, 800, 600), deg, {x: 500, y: 450}), 4));
    expect(shape.kind).toBe('rect');
    expect(level(shape.corners)).toBe(true);
    const c = centre(shape.corners);
    expect(Math.hypot(c.x - 500, c.y - 450)).toBeLessThan(15);
    // The long side stays the long side: the drawn 600 by 300 box keeps its proportions.
    const w = Math.abs(shape.corners[1].x - shape.corners[0].x);
    const h = Math.abs(shape.corners[3].y - shape.corners[0].y);
    expect(w / h).toBeGreaterThan(1.6);
  });

  test.each([0, 25])('a square tilted %i degrees is still a square, level', deg => {
    const shape = box(hand(rotateAll(rect(300, 300, 700, 700), deg, {x: 500, y: 500}), 4));
    expect(shape.kind).toBe('square');
    expect(level(shape.corners)).toBe(true);
  });
});
