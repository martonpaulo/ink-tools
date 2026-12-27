/**
 * Classic sudoku as a Puzzles game (#383): the page the plugin inserts, drawn with the shared
 * renderer, and its «Check» rule over the shared ink check. The puzzle itself comes from
 * `generateSudoku`; the visible words (game name, band, rule) come from the caller, which owns
 * the copy.
 */
import { type CellRead, type CheckResult, type Recognize, checkCells, readCells, type Alphabet } from './check/read';
import { type InkStroke } from './check/cells';
import { puzzleCode } from './code';
import { drawCellText, drawRegions, drawSquareLattice } from './page/grid';
import { createPage, drawFooter, fitCellMm, fitLargestCellMm, layoutPage, type FooterText, type PageLayout } from './page/layout';
import { type Hand, type Orientation } from './page/look';
import { encodePng } from './page/png';
import { type Raster } from './page/raster';
import { type Sudoku } from './sudoku';
import { nextSudokuStep, type EliminationTechnique, type SingleTechnique, type SudokuUnit } from './sudoku-techniques';

export interface SudokuPageOptions {
  orientation: Orientation;
  hand: Hand;
  /** The footer's words; the puzzle code is added here, so the page and its code never disagree. */
  text: Omit<FooterText, 'code'>;
}

export interface SudokuPage {
  readonly layout: PageLayout;
  readonly raster: Raster;
}

/**
 * The layout of a sudoku page: its square grid at the largest cell preset that fits the page, or,
 * when its values have two digits (10 x 10 and larger), the largest cell that fits: a 16 x 16 fell
 * from 10 mm to the 7 mm preset, too small for a handwritten «16» (#544).
 */
export function sudokuLayout(puzzle: Sudoku, orientation: Orientation, hand: Hand): PageLayout {
  const side = puzzle.shape.size;
  const spec = { orientation, hand, lattice: 'square' as const, columns: side, rows: side };
  return layoutPage({ ...spec, cellMm: sudokuAlphabet(puzzle) === 'number' ? fitLargestCellMm(spec) : fitCellMm(spec) });
}

/** The box a cell is in, numbered row by row, for the thick region borders. */
const boxOf = (puzzle: Sudoku) => (column: number, row: number): number =>
  Math.floor(row / puzzle.shape.boxRows) * (puzzle.shape.size / puzzle.shape.boxCols) + Math.floor(column / puzzle.shape.boxCols);

/** Draws the page: the grid, the box borders, the givens and the footer. The solution is never drawn. */
export function drawSudokuPage(puzzle: Sudoku, options: SudokuPageOptions): SudokuPage {
  const layout = sudokuLayout(puzzle, options.orientation, options.hand);
  const raster = createPage(layout);
  const side = puzzle.shape.size;
  drawSquareLattice(raster, layout.grid);
  drawRegions(raster, layout.grid, boxOf(puzzle));
  puzzle.givens.forEach((value, i) => {
    if (value > 0) drawCellText(raster, layout.grid, i % side, Math.floor(i / side), String(value), 'given');
  });
  drawFooter(raster, layout, { ...options.text, code: puzzleCode(puzzle.id) });
  return { layout, raster };
}

/** The page as PNG bytes, for a `MyStyle/` page background. */
export const sudokuPagePng = (puzzle: Sudoku, options: SudokuPageOptions): Uint8Array => encodePng(drawSudokuPage(puzzle, options).raster);

/** The largest value one digit holds; a bigger grid has values of two digits. */
const LARGEST_DIGIT = 9;

/** What a cell holds: one digit up to 9 x 9, a number of one or two digits beyond. */
export const sudokuAlphabet = (puzzle: Sudoku): Alphabet => (puzzle.shape.size <= LARGEST_DIGIT ? 'digit' : 'number');

/** The cells the player fills, with the value each must hold; a printed given is never checked. */
export function sudokuExpected(puzzle: Sudoku): Map<number, string> {
  const expected = new Map<number, string>();
  puzzle.givens.forEach((value, i) => {
    if (value === 0) expected.set(i, String(puzzle.solution[i]));
  });
  return expected;
}

export interface SudokuCheck extends CheckResult {
  readonly reads: readonly CellRead[];
}

/**
 * «Check»: reads the player's entries from the page's strokes, in the page's pixels, and names the
 * wrong, right, empty and unread cells. It reads and compares only; it never writes to the note.
 */
export async function checkSudoku<E>(
  puzzle: Sudoku,
  layout: PageLayout,
  strokes: readonly InkStroke<E>[],
  recognize: Recognize<E>,
): Promise<SudokuCheck> {
  const expected = sudokuExpected(puzzle);
  const alphabet = sudokuAlphabet(puzzle);
  const reads = await readCells(layout.grid, strokes, [...expected.keys()], recognize, alphabet, expected);
  return { ...checkCells(expected, reads, alphabet), reads };
}

/**
 * What «Hint» found on a page (#661): the entries to fix first, the page already solved, no
 * technique that applies (the solver would have to guess), or one step about one cell. A step that
 * places a value names it; a step that only rules a value out of the cell says `placed: false`
 * and gives the `cells` its technique uses, which the page marks beside the target.
 */
export type SudokuHint =
  | { readonly kind: 'mistakes'; readonly check: SudokuCheck }
  | { readonly kind: 'solved' }
  | { readonly kind: 'stuck' }
  | { readonly kind: 'step'; readonly placed: true; readonly cell: number; readonly value: number; readonly technique: SingleTechnique; readonly unit?: SudokuUnit; readonly cells: readonly number[] }
  | { readonly kind: 'step'; readonly placed: false; readonly cell: number; readonly value: number; readonly technique: EliminationTechnique; readonly unit?: SudokuUnit; readonly cells: readonly number[] };

/**
 * «Hint»: reads the player's entries as «Check» does, and, when none is wrong or unread, finds the
 * next logical step from the givens and those entries. It names one cell and never its answer on
 * the page; it reads only, so the note never changes. A wrong entry comes first, as a step built on
 * it could be wrong too (`nextSudokuStep`).
 */
export async function hintSudoku<E>(
  puzzle: Sudoku,
  layout: PageLayout,
  strokes: readonly InkStroke<E>[],
  recognize: Recognize<E>,
): Promise<SudokuHint> {
  const check = await checkSudoku(puzzle, layout, strokes, recognize);
  if (check.wrong.length > 0 || check.unread.length > 0) return { kind: 'mistakes', check };
  if (check.empty.length === 0) return { kind: 'solved' };
  const values = puzzle.givens.slice();
  for (const cell of check.right) values[cell] = puzzle.solution[cell];
  const step = nextSudokuStep(puzzle.shape, values);
  if (step === null) return { kind: 'stuck' };
  const [placed] = step.placements;
  const { unit } = step;
  const cells = step.cells ?? [];
  if (placed !== undefined) return { kind: 'step', placed: true, ...placed, technique: step.technique as SingleTechnique, unit, cells };
  return { kind: 'step', placed: false, ...step.eliminations[0], technique: step.technique as EliminationTechnique, unit, cells };
}
