/**
 * Classic sudoku (#383): a size from 4 x 4 to 16 x 16, then a difficulty that size offers, from
 * `@ink-tools/puzzle-core`'s generator, page and check of the written numbers. Its strings are its own.
 */
import {
  checkSudoku,
  drawCellAnswers,
  drawCellCheck,
  drawCellHint,
  drawSudokuPage,
  generateSudoku,
  hintSudoku,
  puzzleCode,
  SUDOKU_SIZES,
  sudokuExpected,
  sudokuFromCode,
  type Difficulty,
  type Sudoku,
  type InkStroke,
  type SudokuCheck,
  type SudokuHint,
  type SudokuUnit,
  type EliminationTechnique,
  puzzleArea,
} from '@ink-tools/puzzle-core';
import {playCopy} from '../play/copy';
import {drawn, unreadWhy, type PageShape, type Puzzle, type PuzzleGame, type Verdict} from '../play/puzzle';

export const sudokuCopy = {
  title: 'Sudoku',
  subtitle: 'Fill each row, column and box once',
  /** The rule the page's footer prints. */
  rule: (size: number) => `Put 1 to ${size} once in each row, column and box.`,
  /**
   * «Hint»'s line for a step that places `value` in the circled cell (#661): the technique by name,
   * then the reason in plain words. Only a hidden single has a `unit`, the row, column or box it was
   * found in; every other placing step is a naked single.
   */
  placed: (value: number, unit?: SudokuUnit): string =>
    unit === undefined ? `Naked single: ${value} is the only number left for this cell.` : `Hidden single: ${value} can only go here in this ${unit}.`,
  /**
   * «Hint»'s line for a step that rules `value` out of the circled cell: the technique, what it saw
   * in the framed cells and the unit it works in, then the result. An xy-wing has no unit.
   */
  ruledOut: (technique: EliminationTechnique, value: number, unit?: SudokuUnit): string => `${TECHNIQUE_WHY[technique](unit ?? 'row')} So ${value} cannot go in this cell.`,
} as const;

/** The line across a fish's other direction: rows are crossed by columns. */
const across = (unit: SudokuUnit): string => (unit === 'row' ? 'column' : 'row');

/** Each technique that rules a value out, by its usual name and what it sees in the framed cells, in plain words. */
const TECHNIQUE_WHY: Record<EliminationTechnique, (unit: SudokuUnit) => string> = {
  'locked candidates': unit => `Locked candidates: in this ${unit}, a number can only go in the framed cells, which share another row, column or box.`,
  'naked pair': unit => `Naked pair: the two framed cells of this ${unit} can only hold the same two numbers.`,
  'hidden pair': unit => `Hidden pair: two numbers can only go in the same two framed cells of this ${unit}.`,
  'naked triple': unit => `Naked triple: the three framed cells of this ${unit} can only hold the same three numbers.`,
  'hidden triple': unit => `Hidden triple: three numbers can only go in the same three framed cells of this ${unit}.`,
  'x-wing': unit => `X-Wing: in two ${unit}s, a number can only go in the framed cells, which share the same two ${across(unit)}s.`,
  'xy-wing': () => 'XY-Wing: the three framed cells have two numbers each, and force one number into one of two cells this cell sees.',
  swordfish: unit => `Swordfish: in three ${unit}s, a number can only go in the framed cells, which share the same three ${across(unit)}s.`,
};

const SIZES = Object.keys(SUDOKU_SIZES).map(Number);
/** The size a new player sees first: the classic one. */
const CLASSIC = 9;

function board(puzzle: Sudoku, shape: PageShape): Puzzle {
  const text = {game: sudokuCopy.title, difficulty: playCopy.bands[puzzle.id.difficulty], rule: sudokuCopy.rule(puzzle.shape.size)};
  const {raster: page, layout} = drawSudokuPage(puzzle, {orientation: shape.orientation, hand: shape.hand, text});
  const verdict = (found: SudokuCheck, ink: readonly InkStroke<object>[]): Verdict => {
    const unread = found.unread.map(cell => cell.index);
    const solved = found.wrong.length === 0 && found.empty.length === 0 && unread.length === 0;
    return {picture: drawCellCheck(page, layout.grid, ink, found.wrong, unread), wrong: found.wrong.length, unread: unread.length, why: unreadWhy(found.unread, layout.grid.columns), solved};
  };
  return {
    code: puzzleCode(puzzle.id),
    page,
    check: async (ink, read) => verdict(await checkSudoku(puzzle, layout, ink, read), ink),
    hint: async (ink, read) => {
      const found: SudokuHint = await hintSudoku(puzzle, layout, ink, read);
      switch (found.kind) {
        case 'mistakes':
          return {kind: 'mistakes', verdict: verdict(found.check, ink)};
        case 'solved':
          return {kind: 'solved', picture: drawCellCheck(page, layout.grid, ink, [])};
        case 'stuck':
          return {kind: 'note', picture: drawCellCheck(page, layout.grid, ink, []), note: playCopy['hint.stuck']};
        case 'step': {
          const note = found.placed ? sudokuCopy.placed(found.value, found.unit) : sudokuCopy.ruledOut(found.technique, found.value, found.unit);
          // The one cell circled, as «Check» circles, and the cells its technique uses framed; its value is named in the note and never drawn (#661).
          return {kind: 'note', picture: drawCellHint(page, layout.grid, ink, found.cell, found.cells), note};
        }
      }
    },
    area: () => puzzleArea(page, layout),
    answer: () => drawCellAnswers(page, layout.grid, sudokuExpected(puzzle)),
  };
}

export const SUDOKU: PuzzleGame = {
  id: 'sudoku',
  title: sudokuCopy.title,
  subtitle: sudokuCopy.subtitle,
  category: 'logic',
  hints: true,
  options: [
    {
      id: 'size',
      title: playCopy.size,
      choices: SIZES.map(size => ({value: String(size), label: playCopy.sizeLabel(size)})),
      initial: String(CLASSIC),
    },
    {
      id: 'band',
      title: playCopy.difficulty,
      choices: earlier => SUDOKU_SIZES[Number(earlier.size)].bands.map(value => ({value, label: playCopy.bands[value]})),
      initial: 'easy',
    },
  ],
  create: (choices, seed, shape) => drawn(generateSudoku(seed, Number(choices.size), choices.band as Difficulty), made => board(made, shape)),
  open: (code, shape) => board(sudokuFromCode(code), shape),
};
