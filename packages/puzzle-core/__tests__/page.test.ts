import { PAGE_BAR_PX, TOOLBAR_PX } from '../../ink-core/src/pageArea';
import { createHash } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { crc32, inflateSync } from 'zlib';
import {
  toBase64,
  NATIVE_GREYS,
  PageFitError,
  assertNativeGreys,
  createPage,
  createRaster,
  drawCage,
  drawCellFrameCheck,
  drawCellHint,
  VIEW_FRAME_INSET,
  VIEW_MARK_SHARE,
  drawCellMarks,
  drawCellText,
  drawDotLattice,
  drawEdgeSign,
  drawFutoshikiPage,
  drawFooter,
  drawHexLattice,
  drawIcon,
  drawOutsideClues,
  drawRegions,
  drawSquareLattice,
  drawText,
  drawTriangleLattice,
  encodePng,
  fillRect,
  fillRingArc,
  fitCellMm,
  generateFutoshiki,
  generateNonogram,
  generateSudoku,
  generateWordSearch,
  layoutPage,
  puzzleCode,
  shadeCells,
  strokeLine,
  type Grid,
  type PageLayout,
  type PageSpec,
  type Raster,
} from '../src';
import { drawWordSearchPage, newWordSearch } from '../src/games/word-search';
import { cellPolygon } from '../src/page/grid';
import { WORD_AVOID, WORD_LISTS } from '../src/words-data';
import { CELL_PRESETS_MM, mmToPx, PAGE_MM, TONES } from '../src/page/look';
import * as rasterModule from '../src/page/raster';
import { kakuroFromCode } from '../src/kakuro';
import { kakuroPageSpec } from '../src/kakuro-page';
import { layoutNonogramPage } from '../src/nonogram-page';
import { nonogramFromCode } from '../src/nonogram';
import { knownPageLayout, pageCodeParts, PAGE_LAYOUT, placedPageCode, withPageLayout } from '../src/page/layout';
import { SAMPLE_PAGES } from '../testing/pages';

/**
 * Golden images of the page renderer (#379). Each render is compared pixel by pixel with its PNG
 * in `golden/`; `UPDATE_GOLDEN=1 npx jest page` writes them again after a deliberate change, and
 * the new images are looked at before they are committed.
 */
const GOLDEN = join(__dirname, 'golden');

/** Decodes the PNGs this renderer writes (8-bit greyscale, filters None and Up) with Node's zlib. */
function decodePng(bytes: Uint8Array): Raster {
  const view = Buffer.from(bytes);
  expect([...view.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  let width = 0;
  let height = 0;
  const data: Buffer[] = [];
  while (at < view.length) {
    const length = view.readUInt32BE(at);
    const type = view.toString('latin1', at + 4, at + 8);
    const body = view.subarray(at + 8, at + 8 + length);
    expect(view.readUInt32BE(at + 8 + length)).toBe(crc32(view.subarray(at + 4, at + 8 + length)));
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      expect([...body.subarray(8)]).toEqual([8, 0, 0, 0, 0]);
    } else if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (width + 1)];
    for (let x = 0; x < width; x++) {
      const value = raw[y * (width + 1) + 1 + x];
      pixels[y * width + x] = filter === 2 && y > 0 ? (value + pixels[(y - 1) * width + x]) & 0xff : value;
    }
    expect(filter === 0 || filter === 2).toBe(true);
  }
  return { width, height, pixels };
}

function expectGolden(name: string, raster: Raster): void {
  assertNativeGreys(raster);
  const png = encodePng(raster);
  const path = join(GOLDEN, `${name}.png`);
  if (process.env.UPDATE_GOLDEN === '1') writeFileSync(path, png);
  expect(existsSync(path)).toBe(true);
  const golden = decodePng(readFileSync(path));
  expect([golden.width, golden.height]).toEqual([raster.width, raster.height]);
  let differing = 0;
  for (let i = 0; i < raster.pixels.length; i++) if (golden.pixels[i] !== raster.pixels[i]) differing++;
  expect(`${name}: ${differing} pixels differ`).toBe(`${name}: 0 pixels differ`);
}

const SWATCH = 720;

/** The same pixels with no changed-row flags, for a test that writes pixels directly. */
const unflagged = ({ width, height, pixels }: Raster): Raster => ({ width, height, pixels });
const square = (columns: number, rows: number, cell = 118): Grid => ({ lattice: 'square', x: 60, y: 60, cell, columns, rows });

/** A fresh swatch with only this grid's lattice, to compare a drawn-on swatch with. */
function createSwatchLattice(grid: Grid): Raster {
  const r = createRaster(SWATCH, SWATCH);
  drawSquareLattice(r, grid);
  return r;
}

/** A swatch with a square lattice already drawn, for the primitives drawn over one. */
function latticeSwatch(columns: number, rows: number): { r: Raster; grid: Grid } {
  const r = createRaster(SWATCH, SWATCH);
  const grid = square(columns, rows, 140);
  drawSquareLattice(r, grid);
  return { r, grid };
}

describe('the 16 native greys', () => {
  test('are 0x00, 0x11 ... 0xFF', () => {
    expect(NATIVE_GREYS).toHaveLength(16);
    expect(NATIVE_GREYS[1]).toBe(0x11);
    expect(NATIVE_GREYS[15]).toBe(0xff);
  });

  test('the check fails on a pixel that is not one of them, and so does the encoder', () => {
    const raster = unflagged(createRaster(8, 4));
    raster.pixels[2 * 8 + 5] = 0x10;
    expect(() => assertNativeGreys(raster)).toThrow('pixel (5, 2) is 0x10, not one of the 16 native greys');
    expect(() => encodePng(raster)).toThrow('not one of the 16 native greys');
  });

  test('a slanted line blends its edges into native greys only', () => {
    const raster = createRaster(200, 200);
    strokeLine(raster, 10, 20, 190, 150, 3, 'ink');
    assertNativeGreys(raster);
    const values = new Set(raster.pixels);
    expect(values.has(0x00)).toBe(true);
    expect([...values].some((v) => v !== 0x00 && v !== 0xff)).toBe(true);
  });
});

describe('the PNG', () => {
  test('decodes with zlib to the same pixels', () => {
    const raster = unflagged(createRaster(301, 97));
    for (let i = 0; i < raster.pixels.length; i++) raster.pixels[i] = NATIVE_GREYS[(i * 7 + (i >> 5)) % 16];
    fillRect(raster, 0, 40, 301, 30, 'paper');
    const back = decodePng(encodePng(raster));
    expect([back.width, back.height]).toEqual([301, 97]);
    expect(Buffer.from(back.pixels).equals(Buffer.from(raster.pixels))).toBe(true);
  });

  test('a page skips the rows its paint calls left equal, and packs to the same bytes', () => {
    // The encoder trusts the changed-row flags the paint calls keep (#379, device round 11): a
    // flag missed by a paint call would leave a row out, so each sample page must encode to the
    // same bytes as its pixels compared row by row.
    for (const [name, draw] of SAMPLE_PAGES) {
      const raster = draw();
      expect([name, Buffer.from(encodePng(raster)).equals(Buffer.from(encodePng(unflagged(raster))))]).toEqual([name, true]);
    }
  });

  test('a dense page of letters packs to the same bytes as before its literals were written inline (#602)', () => {
    // The hashes of encodePng as main wrote it at dfdaea6d: the inline bit writer of #602 must not
    // change one byte. The Word Search page outgrows the encoder's first buffer, so it grows once.
    const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
    const game = newWordSearch('B1', 'en', 'easy', { list: WORD_LISTS.en, avoid: WORD_AVOID.en });
    const page = drawWordSearchPage(game, { orientation: 'portrait', hand: 'right' }).raster;
    const png = encodePng(page);
    expect(png.length).toBeGreaterThan(1 << 17);
    expect(sha(png)).toBe('6e52bcb2434f68b65c2172357f0ee0e6549a473e05fa4f40061087367ced303f');
    expect(Buffer.from(decodePng(png).pixels).equals(Buffer.from(page.pixels))).toBe(true);
    // An odd width takes the byte-by-byte path, and noise in every grey takes every literal.
    const odd = unflagged(createRaster(1001, 300));
    for (let i = 0; i < odd.pixels.length; i++) odd.pixels[i] = NATIVE_GREYS[(i * 7919) % 16];
    expect(sha(encodePng(odd))).toBe('befe3dd2a75b5b93cee2ab9907375ed0143daf4708949b1de54dd7e85047bacc');
  });

  test('a blank page packs small', () => {
    expect(encodePng(createRaster(1920, 2560)).length).toBeLessThan(40_000);
  });

  test('a square cell on whole pixels is shaded as a rectangle, the same pixels as its polygon (#552)', () => {
    const fills = jest.spyOn(rasterModule, 'fillPolygon');
    const cells: [number, number][] = [[0, 0], [2, 1], [4, 4]];
    for (const grid of [square(5, 5), square(5, 5, 117.5)]) {
      // The lattice under the shade, where it can be drawn: a square lattice sits on whole pixels.
      const under = (r: Raster) => Number.isInteger(grid.cell) && drawSquareLattice(r, grid);
      const shaded = createRaster(SWATCH, SWATCH);
      under(shaded);
      fills.mockClear();
      shadeCells(shaded, grid, cells);
      // The polygon's coverage was most of a 12 x 12 kakuro page's drawing time on the tablet.
      expect(fills).toHaveBeenCalledTimes(Number.isInteger(grid.cell) ? 0 : cells.length);
      const filled = createRaster(SWATCH, SWATCH);
      under(filled);
      for (const [c, r] of cells) rasterModule.fillPolygon(filled, [cellPolygon(grid, c, r)], 'shade');
      expect(Buffer.from(shaded.pixels).equals(Buffer.from(filled.pixels))).toBe(true);
      expect(Buffer.from(encodePng(shaded)).equals(Buffer.from(encodePng(unflagged(shaded))))).toBe(true);
    }
    fills.mockRestore();
  });

  test('a mask paints the same pixels as filling its polygons in place (#602)', () => {
    // Fractional points, two contours with a hole, and a span that ends on the canvas's right edge.
    const shapes: number[][][] = [
      [[0.3, 0.2, 17, 3.7, 12.6, 15.9, 2.1, 11.25]],
      [[1, 1, 16, 1, 16, 16, 1, 16], [5.5, 5.5, 5.5, 11.5, 11.5, 11.5, 11.5, 5.5]],
      [[4, 0, 18, 9, 4, 18]],
    ];
    for (const contours of shapes) {
      const masked = createRaster(18, 18);
      rasterModule.paintMask(masked, rasterModule.polygonMask(contours, 18, 18), 0, 0, 'ink');
      const filled = createRaster(18, 18);
      rasterModule.fillPolygon(filled, contours, 'ink');
      expect(Buffer.from(masked.pixels).equals(Buffer.from(filled.pixels))).toBe(true);
    }
  });

  test('a rectangle off whole pixels is refused', () => {
    expect(() => fillRect(createRaster(10, 10), 1.5, 0, 2, 2, 'ink')).toThrow('whole pixels');
  });
});

describe('each primitive matches its golden image', () => {
  test('square lattice', () => {
    const r = createRaster(SWATCH, SWATCH);
    drawSquareLattice(r, square(5, 5));
    expectGolden('square-lattice', r);
  });

  test('dot lattice', () => {
    const r = createRaster(SWATCH, SWATCH);
    drawDotLattice(r, square(5, 5));
    expectGolden('dot-lattice', r);
  });

  test('hex lattice', () => {
    const r = createRaster(SWATCH, SWATCH);
    drawHexLattice(r, { lattice: 'hex', x: 60, y: 60, cell: 118, columns: 4, rows: 4 });
    expectGolden('hex-lattice', r);
  });

  test('triangle lattice', () => {
    const r = createRaster(SWATCH, SWATCH);
    drawTriangleLattice(r, { lattice: 'triangle', x: 60, y: 60, cell: 118, columns: 8, rows: 5 });
    expectGolden('triangle-lattice', r);
  });

  test('region borders and shading', () => {
    const r = createRaster(SWATCH, SWATCH);
    const grid = square(4, 4, 140);
    shadeCells(r, grid, [[0, 0], [1, 0], [0, 1], [3, 3]]);
    drawSquareLattice(r, grid);
    drawRegions(r, grid, (c, row) => Math.floor(c / 2) + 2 * Math.floor(row / 2));
    expectGolden('regions', r);
  });

  test('cages with sums', () => {
    const { r, grid } = latticeSwatch(4, 4);
    drawCage(r, grid, [[0, 0], [1, 0], [1, 1]], '17');
    drawCage(r, grid, [[3, 0], [3, 1], [2, 1], [2, 2], [3, 2]], '23');
    drawCage(r, grid, [[0, 3]], '5');
    expectGolden('cage', r);
  });

  test('the answer marks of a marks game, one each, on a copy of the page (#384)', () => {
    const { r, grid } = latticeSwatch(4, 4);
    const marked = drawCellMarks(r, grid, new Map([[0, 'shade'], [5, 'dot'], [10, 'star'], [15, 'bulb']] as const));
    assertNativeGreys(marked);
    // The page keeps its pixels: the answer is drawn on a copy.
    expect(Buffer.from(r.pixels).equals(Buffer.from(marked.pixels))).toBe(false);
    expect(Buffer.from(r.pixels).equals(Buffer.from(createSwatchLattice(grid).pixels))).toBe(true);
    expectGolden('cell-marks', unflagged(marked));
  });

  test('the framed «Check» marks: a square inside a wrong cell, a dashed one inside an unread cell (#393)', () => {
    const { r, grid } = latticeSwatch(4, 4);
    const checked = drawCellFrameCheck(r, grid, [], [5], [10]);
    assertNativeGreys(checked);
    expect(Buffer.from(r.pixels).equals(Buffer.from(createSwatchLattice(grid).pixels))).toBe(true);
    expectGolden('cell-frames', unflagged(checked));
  });

  test('the «Hint» marks: a ring on the target cell, a square frame inside each cell its technique uses (#661)', () => {
    const { r, grid } = latticeSwatch(4, 4);
    const hint = drawCellHint(r, grid, [], 5, [1, 2, 5]);
    assertNativeGreys(hint);
    expect(Buffer.from(r.pixels).equals(Buffer.from(createSwatchLattice(grid).pixels))).toBe(true);
    const blank = createSwatchLattice(grid);
    const same = (cell: number, fx: number, fy: number): boolean => {
      const at = Math.round(grid.y + Math.floor(cell / 4) * grid.cell + grid.cell * fy) * hint.width + Math.round(grid.x + (cell % 4) * grid.cell + grid.cell * fx);
      return hint.pixels[at] === blank.pixels[at];
    };
    // A frame's top side runs through the cell's top, 8 % in; the ring is a circle round the centre and leaves that point clear.
    expect(same(1, 0.2, VIEW_FRAME_INSET)).toBe(false);
    expect(same(2, 0.2, VIEW_FRAME_INSET)).toBe(false);
    expect(same(5, 0.2, VIEW_FRAME_INSET)).toBe(true);
    expect(same(5, 0.5, 0.5 - VIEW_MARK_SHARE)).toBe(false);
    expect(same(0, 0.5, 0.5 - VIEW_MARK_SHARE)).toBe(true);
    expect(same(0, 0.2, VIEW_FRAME_INSET)).toBe(true);
  });

  test('a shaded run keeps the line between its cells, so it can be counted (#384)', () => {
    const { r, grid } = latticeSwatch(4, 4);
    const marked = drawCellMarks(r, grid, new Map([[0, 'shade'], [1, 'shade']] as const));
    const middle = Math.round(grid.y + grid.cell / 2) * marked.width;
    expect(marked.pixels[middle + Math.round(grid.x + grid.cell / 2)]).toBe(TONES.strong);
    expect(marked.pixels[middle + Math.round(grid.x + grid.cell)]).toBeLessThan(TONES.strong);
  });

  test('outside clues on every side', () => {
    const r = createRaster(SWATCH, SWATCH);
    const grid: Grid = { lattice: 'square', x: 200, y: 200, cell: 83, columns: 5, rows: 5 };
    drawSquareLattice(r, grid);
    drawOutsideClues(r, grid, 'top', [['1', '2'], ['5'], [], ['1', '1', '1'], ['12']], 12);
    drawOutsideClues(r, grid, 'left', [['3'], ['1', '1'], ['5'], [], ['2', '10']], 12);
    drawOutsideClues(r, grid, 'bottom', [['4'], ['1'], ['2'], ['3'], ['2']], 12);
    drawOutsideClues(r, grid, 'right', [['2'], ['3'], ['1'], ['4'], ['2']], 12);
    expectGolden('outside-clues', r);
  });

  test('givens and corner clues in cells', () => {
    const { r, grid } = latticeSwatch(4, 4);
    drawCellText(r, grid, 0, 0, '7', 'given');
    drawCellText(r, grid, 1, 1, 'A', 'given');
    drawCellText(r, grid, 2, 0, '16', 'given');
    drawCellText(r, grid, 3, 2, '12', 'clue');
    drawCellText(r, grid, 0, 3, 'Ñ', 'given');
    drawCellText(r, grid, 1, 3, '3+', 'clue');
    expectGolden('cell-text', r);
  });

  test('icons', () => {
    const { r, grid } = latticeSwatch(4, 2);
    const icons = ['tree', 'pearl-white', 'pearl-black', 'cross', 'arrow-up', 'arrow-right', 'arrow-down', 'arrow-left'] as const;
    icons.forEach((icon, i) => drawIcon(r, grid, i % 4, Math.floor(i / 4), icon));
    expectGolden('icons', r);
  });

  test('edge signs', () => {
    const { r, grid } = latticeSwatch(4, 4);
    drawCellText(r, grid, 0, 0, '1', 'given');
    drawEdgeSign(r, grid, 0, 0, 'right', 'first');
    drawEdgeSign(r, grid, 1, 0, 'right', 'second');
    drawEdgeSign(r, grid, 0, 0, 'down', 'first');
    drawEdgeSign(r, grid, 2, 1, 'down', 'second');
    drawEdgeSign(r, grid, 2, 3, 'right', 'first');
    expect(() => drawEdgeSign(r, grid, 3, 0, 'right', 'first')).toThrow('cell 3,0 has no neighbour to the right');
    expect(() => drawEdgeSign(r, grid, 0, 3, 'down', 'first')).toThrow('cell 0,3 has no neighbour below');
    expectGolden('edge-signs', r);
  });
});

describe('the note\'s page bar (#553)', () => {
  test.each(SAMPLE_PAGES.map(([name, draw]) => [name, draw] as const))('%s keeps the band under the page bar blank', (name, draw) => {
    const raster = draw();
    const barTop = raster.height - mmToPx(PAGE_MM.pageBar);
    const inked = raster.pixels.subarray(barTop * raster.width).findIndex(pixel => pixel !== TONES.paper);
    expect([name, inked]).toEqual([name, -1]);
  });

  // Layout 3 keeps 2.5 mm of paper above the bar's 116 px, in both orientations, as the owner asked; layout 4 keeps it.
  test.each(SAMPLE_PAGES.map(([name, draw]) => [name, draw] as const))('%s keeps its ink 2.5 mm above the page bar from layout 3 on', (name, draw) => {
    const raster = draw();
    const clear = raster.height - mmToPx(PAGE_MM.pageBar) - mmToPx(PAGE_MM.barClearance) + 1;
    const inked = raster.pixels.subarray(clear * raster.width).findIndex(pixel => pixel !== TONES.paper);
    expect([name, PAGE_LAYOUT >= 3, inked]).toEqual([name, true, -1]);
  });

  // Layout 4 lays every page out inside ink-core's safe area side margins, so no ink lies under either
  // note toolbar band (#577); layout 3's 8 mm margins put a full-width grid's edge under it.
  test.each(SAMPLE_PAGES.map(([name, draw]) => [name, draw] as const))('%s keeps its ink clear of both toolbar bands in layout 4', (name, draw) => {
    const raster = draw();
    const side = TOOLBAR_PX;
    let inked = -1;
    for (let y = 0; y < raster.height && inked < 0; y++) {
      const row = y * raster.width;
      for (let x = 0; x < side; x++) {
        if (raster.pixels[row + x] !== TONES.paper || raster.pixels[row + raster.width - 1 - x] !== TONES.paper) { inked = y; break; }
      }
    }
    expect([name, PAGE_LAYOUT, inked]).toEqual([name, 4, -1]);
  });

  test('the bar is 116 px and the footer of every page size ends above it', () => {
    expect(mmToPx(PAGE_MM.pageBar)).toBe(PAGE_BAR_PX);
    for (const orientation of ['portrait', 'landscape'] as const) {
      for (const cellMm of CELL_PRESETS_MM) {
        const spec: PageSpec = { orientation, hand: 'right', cellMm, lattice: 'square', columns: 6, rows: 6 };
        const { footer, height } = layoutPage(spec);
        expect(footer.y + footer.height).toBeLessThanOrEqual(height - 116 - mmToPx(PAGE_MM.barClearance));
      }
    }
  });
});

describe('a grid is centred in the page\'s safe area (#576)', () => {
  test.each(['portrait', 'landscape'] as const)('%s: equal gaps left and right, and above and below, in every layout and cell size', orientation => {
    for (const version of [1, 2, 3] as const) {
      for (const cellMm of CELL_PRESETS_MM) {
        for (const [columns, rows] of [[6, 6], [9, 9], [5, 8]]) {
          const spec: PageSpec = { orientation, hand: 'right', cellMm, lattice: 'square', columns, rows };
          let layout;
          try {
            layout = withPageLayout(version, () => layoutPage(spec));
          } catch (e) {
            if (e instanceof PageFitError) continue;
            throw e;
          }
          const size = Math.ceil(layout.grid.cell * columns);
          const high = Math.ceil(layout.grid.cell * rows);
          const margin = mmToPx(PAGE_MM.margin);
          const left = layout.grid.x - margin;
          const right = layout.width - margin - (layout.grid.x + size);
          const gap = mmToPx(PAGE_MM.gap);
          const above = layout.grid.y - margin;
          const below = layout.footer.y - (version === 1 ? 0 : gap) - (layout.grid.y + high);
          expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
          expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('each preset and layout matches its golden page', () => {
  test.each(SAMPLE_PAGES.map(([name, draw]) => [name, draw] as const))('%s', (name, draw) => {
    expectGolden(name, draw());
  });
});

describe('a page keeps the layout it was printed with (#553)', () => {
  const sample = (name: string) => SAMPLE_PAGES.find(([n]) => n === name)![1];

  // The golden of this page as main drew it before the page bar margin (383153e9^).
  test.each(['hitori-15mm-portrait-right'])('%s, drawn by layout 1, is the page printed before the page bar margin', name => {
    expectGolden(`layout-1-${name}`, withPageLayout(1, sample(name)));
  });

  // The golden of this page as main drew it in layout 2, before layout 3 raised the footer.
  test('hitori-15mm-portrait-right, drawn by layout 2, is the page printed before layout 3', () => {
    expectGolden('layout-2-hitori-15mm-portrait-right', withPageLayout(2, sample('hitori-15mm-portrait-right')));
  });

  test('a 15 x 15 nonogram grid lay 23 px lower in layout 1, as the tablet measured, and the layout goes back after', () => {
    const spec: PageSpec = { orientation: 'portrait', hand: 'right', cellMm: 7, lattice: 'square', columns: 15, rows: 15, clues: { top: 6, left: 6 } };
    const old = withPageLayout(1, () => layoutPage(spec));
    const now = layoutPage(spec);
    expect([old.version, now.version, PAGE_LAYOUT]).toEqual([1, 4, 4]);
    expect(old.grid.y - now.grid.y).toBe(35);
    expect(() => withPageLayout(1, () => { throw new Error('drawn'); })).toThrow('drawn');
    expect(layoutPage(spec)).toEqual(now);
  });

  test('the tablet\'s old pages lay out at the y they were printed at (shift 7)', () => {
    const view = { orientation: 'portrait', hand: 'right' } as const;
    const printed = withPageLayout(1, () => [
      layoutNonogramPage(nonogramFromCode('NO-15X15-H-7Z9GEKG7'), view).grid.y,
      layoutPage(kakuroPageSpec(kakuroFromCode('KK-6-E-KDT390HS'), view)).grid.y,
      layoutPage(kakuroPageSpec(kakuroFromCode('KK-12-H-FY6ET29C'), view)).grid.y,
    ]);
    expect(printed).toEqual([658, 678, 501]);
  });

  test('a page\'s background name carries its layout; a name with none is a page of layout 1', () => {
    expect(placedPageCode('SU-9-H-7K2Q9X')).toBe('SU-9-H-7K2Q9X-L4');
    expect(placedPageCode('SU-9-H-7K2Q9X', 2)).toBe('SU-9-H-7K2Q9X-L2');
    expect(pageCodeParts('SU-9-H-7K2Q9X-L2')).toEqual({ code: 'SU-9-H-7K2Q9X', version: 2 });
    expect(pageCodeParts('NO-15X15-H-7Z9GEKG7')).toEqual({ code: 'NO-15X15-H-7Z9GEKG7', version: 1 });
    // A seed never holds an L, so a seed that ends a code is never read as a mark.
    expect(pageCodeParts('SU-9-H-P2')).toEqual({ code: 'SU-9-H-P2', version: 1 });
    expect(pageCodeParts('gomoku-7K2Q9X-L2')).toEqual({ code: 'gomoku-7K2Q9X', version: 2 });
    expect(() => pageCodeParts('SU-9-H-7K2Q9X-L9')).toThrow('page layout 9');
    expect(pageCodeParts('SU-9-H-7K2Q9X-L3')).toEqual({ code: 'SU-9-H-7K2Q9X', version: 3 });
    expect(['SU-9-H-7K2Q9X', 'SU-9-H-7K2Q9X-L2', 'SU-9-H-7K2Q9X-L3', 'SU-9-H-7K2Q9X-L9'].map(knownPageLayout)).toEqual([true, true, true, false]);
  });
});

describe('the layout', () => {
  const spec: PageSpec = { orientation: 'portrait', hand: 'right', cellMm: 15, lattice: 'square', columns: 9, rows: 9 };

  test('a futoshiki page', () => {
    expectGolden('page-futoshiki-7mm-portrait-right', drawFutoshikiPage(generateFutoshiki('P1', 7, 'hard'), { orientation: 'portrait', hand: 'right', cellMm: 7 }).raster);
    expectGolden('page-futoshiki-15mm-landscape-left', drawFutoshikiPage(generateFutoshiki('P1', 5, 'medium'), { orientation: 'landscape', hand: 'left' }).raster);
  });

  test('the presets are 83, 118 and 177 px cells', () => {
    expect([7, 10, 15].map((cellMm) => layoutPage({ ...spec, cellMm: cellMm as 7 | 10 | 15 }).grid.cell)).toEqual([83, 118, 177]);
  });

  test('a grid that does not fit throws, naming how much it is over', () => {
    expect(() => layoutPage({ ...spec, columns: 25, rows: 25 })).toThrow(PageFitError);
    expect(() => layoutPage({ ...spec, columns: 25, rows: 25 })).toThrow(/2761 px too wide, 2264 px too tall/);
  });

  test('the largest preset that fits is chosen, and none is an error', () => {
    const rest = { orientation: 'portrait', hand: 'right', lattice: 'square' } as const;
    expect(fitCellMm({ ...rest, columns: 9, rows: 9 })).toBe(15);
    expect(fitCellMm({ ...rest, columns: 14, rows: 18 })).toBe(10);
    expect(fitCellMm({ ...rest, columns: 20, rows: 25 })).toBe(7);
    expect(() => fitCellMm({ ...rest, columns: 30, rows: 30 })).toThrow(PageFitError);
  });

  test('the grid, clues and panel stay inside the area above the footer', () => {
    const layout = layoutPage({ ...spec, cellMm: 7, columns: 15, rows: 10, clues: { top: 4, left: 3 }, sidePanelMm: 16 });
    const { grid, sidePanel, footer } = layout;
    expect(sidePanel && sidePanel.x + sidePanel.width).toBeLessThan(grid.x);
    expect(grid.y + grid.rows * grid.cell).toBeLessThanOrEqual(footer.y);
    expect(sidePanel!.x).toBeGreaterThanOrEqual(footer.x);
  });

  test('the side panel goes away from the writing hand', () => {
    const right = layoutPage({ ...spec, cellMm: 10, sidePanelMm: 30 });
    const left = layoutPage({ ...spec, cellMm: 10, hand: 'left', sidePanelMm: 30 });
    expect(right.sidePanel!.x).toBeLessThan(right.grid.x);
    expect(left.sidePanel!.x).toBeGreaterThan(left.grid.x);
  });

  test('a side with no clues takes no room', () => {
    expect(layoutPage({ ...spec, clues: { top: 0, left: 0 } }).grid).toEqual(layoutPage(spec).grid);
  });

  test('outside clues on a hex grid are refused', () => {
    expect(() => layoutPage({ ...spec, lattice: 'hex', clues: { top: 2 } })).toThrow('square grid');
  });

  test('a footer rule longer than the page is an error, never cut off', () => {
    const layout = layoutPage(spec);
    const rule = 'Put every digit once in each row, each column and each box, '.repeat(3);
    expect(() => drawFooter(createPage(layout), layout, { game: 'Sudoku', difficulty: 'Hard', code: 'X', rule })).toThrow('too long');
  });
});

describe('text', () => {
  test('a character outside the page font is refused', () => {
    expect(() => drawText(createRaster(100, 100), 'Ω', 10, 50, { size: 40, weight: 400, tone: 'ink' })).toThrow('has no «Ω»');
  });

  test.each(['regular', 'bold'] as const)('every letter of Portuguese, Spanish, German and French text draws in the %s weight (#455)', name => {
    const letters = 'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝßàáâãäåæçèéêëìíîïñòóôõöøùúûüýÿœŒ«»';
    const weight = name === 'bold' ? 700 : 400;
    for (const letter of letters) {
      expect(() => drawText(createRaster(100, 100), letter, 10, 50, { size: 40, weight, tone: 'ink' })).not.toThrow();
    }
  });
});

describe('toBase64 (#386)', () => {
  test.each([0, 1, 2, 3, 4, 5, 300])('matches Node for %i bytes', length => {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 0xff);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});

describe('a ring arc (#801)', () => {
  /** The ink of a raster in whole pixels: a grey pixel counts as its share of black. */
  const ink = (r: Raster, rows?: [number, number]): number => {
    let sum = 0;
    const [from, to] = rows ?? [0, r.height];
    for (let i = from * r.width; i < to * r.width; i++) sum += (255 - r.pixels[i]!) / 255;
    return sum;
  };

  test('covers the area of its annulus sector, on its side of the centre only', () => {
    const r = createRaster(400, 400);
    fillRingArc(r, 200, 200, 100, 140, 0, Math.PI, 'ink');
    const sector = (Math.PI * (140 * 140 - 100 * 100)) / 2;
    expect(Math.abs(ink(r) - sector) / sector).toBeLessThan(0.005);
    expect(ink(r, [0, 200])).toBe(0);
  });

  test('two halves make the whole ring, and a quarter is a quarter of it', () => {
    const whole = createRaster(400, 400);
    fillRingArc(whole, 200, 200, 100, 140, 0, Math.PI, 'ink');
    fillRingArc(whole, 200, 200, 100, 140, Math.PI, 2 * Math.PI, 'ink');
    const ring = Math.PI * (140 * 140 - 100 * 100);
    expect(Math.abs(ink(whole) - ring) / ring).toBeLessThan(0.005);
    const quarter = createRaster(400, 400);
    fillRingArc(quarter, 200, 200, 100, 140, Math.PI / 4, (3 * Math.PI) / 4, 'ink');
    expect(Math.abs(ink(quarter) - ring / 4) / (ring / 4)).toBeLessThan(0.01);
  });

  test('over the top or the bottom, painted in two halves, it leaves no seam at a centre off the pixel grid', () => {
    const ring = Math.PI * (140 * 140 - 100 * 100);
    for (const [from, to] of [[Math.PI / 2 - 1, Math.PI / 2 + 1], [Math.PI, 2 * Math.PI], [1, 1 + Math.PI]]) {
      const r = createRaster(400, 400);
      fillRingArc(r, 200.37, 199.61, 100, 140, from!, to!, 'ink');
      const sector = (ring * (to! - from!)) / (2 * Math.PI);
      expect(Math.abs(ink(r) - sector) / sector).toBeLessThan(0.005);
    }
    // Inside the wall, the pixels on each side of the split column are full ink: no grey seam.
    const whole = createRaster(400, 400);
    fillRingArc(whole, 200.37, 199.61, 100, 140, 0, Math.PI, 'ink');
    fillRingArc(whole, 200.37, 199.61, 100, 140, Math.PI, 2 * Math.PI, 'ink');
    for (const y of [80, 85, 315, 320]) {
      expect([y, [199, 200, 201].map(x => whole.pixels[y * 400 + x])]).toEqual([y, [0, 0, 0]]);
    }
  });

  test('refuses more than half a turn, an empty turn and radii out of order', () => {
    const r = createRaster(40, 40);
    expect(() => fillRingArc(r, 20, 20, 5, 10, 0, 4, 'ink')).toThrow(RangeError);
    expect(() => fillRingArc(r, 20, 20, 5, 10, 1, 1, 'ink')).toThrow(RangeError);
    expect(() => fillRingArc(r, 20, 20, 10, 5, 0, 1, 'ink')).toThrow(RangeError);
  });
});
