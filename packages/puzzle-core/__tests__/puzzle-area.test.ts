/** The puzzle area «Check» shows, cut from the printed page (#819). */
import { cropRaster, drawSudokuPage, generateSudoku, puzzleArea, VIEW_AREA_MARGIN, type Box } from '../src';
import { createRaster, fillRect } from '../src/page/raster';
import { layoutPage } from '../src/page/layout';
import { TONES } from '../src/page/look';

const inside = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

describe('puzzleArea', () => {
  it('keeps the grid with half a cell of paper and leaves the footer out', () => {
    const { raster, layout } = drawSudokuPage(generateSudoku('G1', 9, 'easy'), {
      orientation: 'portrait',
      hand: 'right',
      text: { game: 'Sudoku', difficulty: 'Easy', rule: 'Put each value once in each row, each column and each box.' },
    });
    const area = puzzleArea(raster, layout);
    const { grid } = layout;
    const gridBox = { x: grid.x, y: grid.y, width: grid.cell * grid.columns, height: grid.cell * grid.rows };
    expect(inside(gridBox, area)).toBe(true);
    expect(area.y + area.height).toBeLessThanOrEqual(layout.footer.y);
    expect(area.width).toBeLessThan(raster.width);
    expect(area.height).toBeLessThan(raster.height);
    // The margin: the box reaches no more than half a cell (plus the grid's outer line) past the grid.
    expect(grid.x - area.x).toBeLessThanOrEqual(Math.round(grid.cell * VIEW_AREA_MARGIN) + grid.cell / 4);
  });

  it('keeps a side panel and a lower panel inside the box', () => {
    const layout = layoutPage({ orientation: 'landscape', hand: 'right', cellMm: 8, lattice: 'square', columns: 6, rows: 6, sidePanelMm: 40, belowPanelMm: 20 });
    const page = createRaster(layout.width, layout.height);
    const { grid } = layout;
    fillRect(page, grid.x, grid.y, grid.cell * grid.columns, grid.cell * grid.rows, 'line');
    const side = layout.sidePanel!;
    const below = layout.belowPanel!;
    fillRect(page, Math.round(side.x + side.width - 4), Math.round(side.y), 4, 4, 'line');
    fillRect(page, Math.round(below.x), Math.round(below.y + below.height - 4), 4, 4, 'line');
    fillRect(page, Math.round(layout.footer.x), Math.round(layout.footer.y), 40, 10, 'line');
    const area = puzzleArea(page, layout);
    expect(area.x + area.width).toBeGreaterThanOrEqual(Math.round(side.x + side.width));
    expect(area.y + area.height).toBeGreaterThanOrEqual(Math.round(below.y + below.height));
    expect(area.y + area.height).toBeLessThanOrEqual(layout.footer.y);
  });

  it('stays inside the page when the marks touch its edge', () => {
    const layout = layoutPage({ orientation: 'portrait', hand: 'right', cellMm: 8, lattice: 'square', columns: 4, rows: 4 });
    const page = createRaster(layout.width, layout.height);
    fillRect(page, 0, 0, 3, 3, 'line');
    expect(puzzleArea(page, layout)).toMatchObject({ x: 0, y: 0 });
  });

  it('throws on a page with nothing printed above its footer', () => {
    const layout = layoutPage({ orientation: 'portrait', hand: 'right', cellMm: 8, lattice: 'square', columns: 4, rows: 4 });
    expect(() => puzzleArea(createRaster(layout.width, layout.height), layout)).toThrow('nothing printed');
  });
});

describe('cropRaster', () => {
  it('keeps the pixels inside the box', () => {
    const page = createRaster(10, 8);
    fillRect(page, 3, 2, 1, 1, 'line');
    const cut = cropRaster(page, { x: 2, y: 1, width: 4, height: 3 });
    expect([cut.width, cut.height]).toEqual([4, 3]);
    expect(cut.pixels[1 * 4 + 1]).not.toBe(TONES.paper);
    expect(cut.pixels.filter(pixel => pixel !== TONES.paper)).toHaveLength(1);
  });

  it('refuses a box outside the picture', () => {
    expect(() => cropRaster(createRaster(10, 8), { x: 8, y: 0, width: 4, height: 2 })).toThrow(RangeError);
  });
});
