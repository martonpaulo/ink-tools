/**
 * The geometry of a table of lines (#876): one open polyline that draws every row line, then every
 * column line, so the table is one inserted shape the owner lassoes, moves and resizes. Each step
 * from one line to the next runs along the outer border, so the path shows no extra line.
 */

export type TablePoint = {x: number; y: number};
export type TableBox = {x: number; y: number; width: number; height: number};

/** The fewest and the most rows or columns a table may have. */
export const TABLE_MIN = 1;
export const TABLE_MAX = 10;

/** A new table's width as a share of the page width. */
const WIDTH_SHARE = 0.8;
/** A new table's row height in page pixels, about two lines of handwriting [INFERENCE]. */
const ROW_HEIGHT = 120;

function checkCount(name: string, count: number): void {
  if (!Number.isInteger(count) || count < TABLE_MIN || count > TABLE_MAX) {
    throw new RangeError(`${name} must be a whole number from ${TABLE_MIN} to ${TABLE_MAX}, not ${count}`);
  }
}

/** Where a new table of `rows` rows starts: centred on the page, clamped inside it. */
export function tableBox(rows: number, page: {width: number; height: number}): TableBox {
  checkCount('rows', rows);
  const width = Math.round(page.width * WIDTH_SHARE);
  const height = Math.min(rows * ROW_HEIGHT, Math.round(page.height * WIDTH_SHARE));
  return {
    x: Math.round((page.width - width) / 2),
    y: Math.round((page.height - height) / 2),
    width,
    height,
  };
}

/** The polyline of a `rows` x `columns` table in `box`, in whole page pixels. */
export function tableOutline(rows: number, columns: number, box: TableBox): TablePoint[] {
  checkCount('rows', rows);
  checkCount('columns', columns);
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  const ys = Array.from({length: rows + 1}, (_, i) => Math.round(top + (box.height * i) / rows));
  const xs = Array.from({length: columns + 1}, (_, i) => Math.round(left + (box.width * i) / columns));
  const points: TablePoint[] = [];
  // Row lines, left to right, then right to left: the step down runs along a side border.
  ys.forEach((y, i) => {
    const [from, to] = i % 2 === 0 ? [left, right] : [right, left];
    points.push({x: from, y}, {x: to, y});
  });
  // Column lines from the corner the rows ended at: the step across runs along the bottom or top border.
  const endsRight = rows % 2 === 0;
  const columnXs = endsRight ? [...xs].reverse() : xs;
  columnXs.forEach((x, i) => {
    const [from, to] = i % 2 === 0 ? [bottom, top] : [top, bottom];
    points.push({x, y: from}, {x, y: to});
  });
  // Drop a point that repeats the one before it (each line starts where the step ended).
  return points.filter((p, i) => i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
}
