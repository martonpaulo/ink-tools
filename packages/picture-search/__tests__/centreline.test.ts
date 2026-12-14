/**
 * «Break Apart»'s picture tracing (#711): one stroke along each drawn line, with its width and
 * pen grey, over synthetic masks.
 */
import {centrelines, fitLines, levelsFromRows, type InkLine, type LevelMask} from '../src/insert/centreline';

const W = 60;
const H = 40;
/** The widest pen in these tests, in mask pixels. */
const PEN = 8;

/** A blank page of levels, with `paint` setting pixels. */
function page(paint: (set: (x: number, y: number, level?: number) => void) => void): LevelMask {
  const level = new Array<number>(W * H).fill(0);
  paint((x, y, value = 3) => {
    level[y * W + x] = value;
  });
  return {width: W, height: H, level};
}

/** A horizontal bar from x0 to x1 (exclusive), `thick` pixels tall from y0. */
const bar = (x0: number, x1: number, y0: number, thick: number, value = 3) =>
  page(set => {
    for (let y = y0; y < y0 + thick; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        set(x, y, value);
      }
    }
  });

const span = (line: InkLine, axis: 'x' | 'y') => {
  const values = line.points.map(p => p[axis]);
  return [Math.min(...values), Math.max(...values)];
};

test('a one-pixel line is one stroke along it, one pixel wide', () => {
  const lines = centrelines(bar(5, 55, 20, 1), PEN);
  expect(lines).toHaveLength(1);
  const [left, right] = span(lines[0], 'x');
  expect(left).toBeLessThanOrEqual(7);
  expect(right).toBeGreaterThanOrEqual(53);
  for (const p of lines[0].points) {
    expect(Math.abs(p.y - 20.5)).toBeLessThanOrEqual(2);
  }
  expect(lines[0].width).toBe(1);
  expect(lines[0].level).toBe(3);
});

test('a 6-pixel line is one stroke at its middle, about 6 pixels wide', () => {
  const lines = centrelines(bar(5, 55, 17, 6), PEN);
  expect(lines).toHaveLength(1);
  for (const p of lines[0].points) {
    expect(Math.abs(p.y - 20)).toBeLessThanOrEqual(2);
  }
  expect(Math.abs(lines[0].width - 6)).toBeLessThanOrEqual(1);
});

test('a closed shape is one closed stroke', () => {
  const lines = centrelines(
    page(set => {
      for (let i = 10; i <= 30; i += 1) {
        set(i, 10);
        set(i, 30);
        set(10, i);
        set(30, i);
      }
    }),
    PEN,
  );
  expect(lines).toHaveLength(1);
  const {points} = lines[0];
  const [first, last] = [points[0], points[points.length - 1]];
  expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeLessThanOrEqual(1.5);
  expect(span(lines[0], 'x')).toEqual([10.5, 30.5]);
});

test('a filled area wider than the widest pen keeps its outline', () => {
  const lines = centrelines(bar(10, 40, 5, 25), PEN);
  expect(lines.length).toBeGreaterThanOrEqual(1);
  const xs = lines.flatMap(line => line.points.map(p => p.x));
  const ys = lines.flatMap(line => line.points.map(p => p.y));
  expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([10, 40, 5, 30]);
  expect(lines.every(line => line.width === PEN)).toBe(true);
});

test('a grey line keeps its pen grey', () => {
  const lines = centrelines(bar(5, 55, 20, 2, 2), PEN);
  expect(lines).toHaveLength(1);
  expect(lines[0].level).toBe(2);
});

test("an anti-aliased line's light edges do not become strokes of their own", () => {
  const level = bar(5, 55, 19, 3).level as number[];
  for (let x = 5; x < 55; x += 1) {
    level[18 * W + x] = 1;
    level[22 * W + x] = 1;
  }
  const lines = centrelines({width: W, height: H, level}, PEN);
  expect(lines).toHaveLength(1);
  expect(lines[0].level).toBe(3);
});

test('a line one pixel from the border is kept', () => {
  const lines = centrelines(bar(1, 59, 1, 1), PEN);
  expect(lines).toHaveLength(1);
});

test('levels read from the native rows', () => {
  expect(levelsFromRows(2, 2, '0123').level).toEqual([0, 1, 2, 3]);
  expect(() => levelsFromRows(2, 2, '012')).toThrow('3 pixels for 2 x 2');
});

describe('the point budget', () => {
  const zigzag: InkLine = {
    points: Array.from({length: 200}, (_, i) => ({x: i, y: i % 2 === 0 ? 0 : 40})),
    width: 1,
    level: 3,
  };
  test('a drawing that fits is simplified, never cut', () => {
    const straight: InkLine = {points: Array.from({length: 100}, (_, i) => ({x: i, y: 0})), width: 1, level: 3};
    expect(fitLines([straight], 10)).toEqual([{...straight, points: [{x: 0, y: 0}, {x: 99, y: 0}]}]);
  });
  test('a drawing that does not fit at the coarsest tolerance is refused', () => {
    expect(fitLines([zigzag], 50)).toBeNull();
  });
});
