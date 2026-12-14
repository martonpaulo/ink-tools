import {tableBox, tableOutline, type TablePoint} from '../src/table';

const box = {x: 100, y: 200, width: 1200, height: 600};

/** Each segment of the path, as a sorted pair so its direction does not matter. */
function segments(points: TablePoint[]): string[] {
  return points.slice(1).map((p, i) => {
    const q = points[i];
    return [`${q.x},${q.y}`, `${p.x},${p.y}`].sort().join(' ');
  });
}

/** True when the segment lies on the box's outer border. */
function onBorder(a: TablePoint, b: TablePoint): boolean {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  return (a.x === b.x && (a.x === box.x || a.x === right)) || (a.y === b.y && (a.y === box.y || a.y === bottom));
}

test('a 1 x 1 table is the box outline', () => {
  const points = tableOutline(1, 1, box);
  const corners = new Set(points.map(p => `${p.x},${p.y}`));
  expect(corners).toEqual(new Set(['100,200', '1300,200', '1300,800', '100,800']));
  points.slice(1).forEach((p, i) => expect(onBorder(points[i], p)).toBe(true));
});

test('a 3 x 4 table draws every row and column line, and steps only along the border', () => {
  const points = tableOutline(3, 4, box);
  const drawn = new Set(segments(points));
  for (const y of [200, 400, 600, 800]) {
    expect(drawn).toContain(`100,${y} 1300,${y}`);
  }
  for (const x of [100, 400, 700, 1000, 1300]) {
    expect(drawn).toContain(`${x},200 ${x},800`);
  }
  points.slice(1).forEach((p, i) => {
    const q = points[i];
    const fullRow = q.y === p.y && Math.abs(q.x - p.x) === box.width;
    const fullColumn = q.x === p.x && Math.abs(q.y - p.y) === box.height;
    expect(fullRow || fullColumn || onBorder(q, p)).toBe(true);
  });
  // No point repeats the one before it.
  points.slice(1).forEach((p, i) => expect(p).not.toEqual(points[i]));
});

test('an even row count starts the columns at the right edge', () => {
  const points = tableOutline(2, 3, box);
  expect(new Set(segments(points))).toContain('100,200 100,800');
  points.slice(1).forEach((p, i) => expect(p.x === points[i].x || p.y === points[i].y).toBe(true));
});

test.each([0, 11, 2.5, NaN])('a count of %p is refused', count => {
  expect(() => tableOutline(count, 3, box)).toThrow(RangeError);
  expect(() => tableOutline(3, count, box)).toThrow(RangeError);
  expect(() => tableBox(count, {width: 1920, height: 2560})).toThrow(RangeError);
});

test('a new table is centred and stays inside the page, 10 rows on the smallest page too', () => {
  expect(tableBox(3, {width: 1920, height: 2560})).toEqual({x: 192, y: 1100, width: 1536, height: 360});
  for (const page of [{width: 1404, height: 1872}, {width: 1920, height: 2560}]) {
    const placed = tableBox(10, page);
    expect(placed.x).toBeGreaterThanOrEqual(0);
    expect(placed.y).toBeGreaterThanOrEqual(0);
    expect(placed.x + placed.width).toBeLessThanOrEqual(page.width);
    expect(placed.y + placed.height).toBeLessThanOrEqual(page.height);
  }
});
