/** A sticker tile's strokes fitted into the tile with their shape kept (#847). */
import {metrics} from '@ink-tools/ui-kit';
import {segments} from '../src/ui/StrokeTile';

/** The margin around the strokes on a 200 x 100 tile. */
const M = metrics.sectionGap;

test('a horizontal line is centred and fitted to the tile width, inside the margin', () => {
  const [line] = segments([[{x: 10, y: 5}, {x: 110, y: 5}]], 200, 100);
  expect(line.angle).toBe(0);
  expect(line.length).toBeCloseTo(200 - 2 * M);
  expect(Math.abs(line.top - 50)).toBeLessThan(1);
  expect(line.left).toBeCloseTo(M);
});

test('a tall drawing keeps its aspect and fits the tile height', () => {
  const found = segments([[{x: 0, y: 0}, {x: 0, y: 50}, {x: 25, y: 50}]], 200, 100);
  expect(found[0].length).toBeCloseTo(100 - 2 * M);
  expect(found[1].length).toBeCloseTo((100 - 2 * M) / 2);
});

test('no strokes or no size draws nothing', () => {
  expect(segments([], 200, 100)).toEqual([]);
  expect(segments([[{x: 0, y: 0}, {x: 1, y: 1}]], 0, 0)).toEqual([]);
});
