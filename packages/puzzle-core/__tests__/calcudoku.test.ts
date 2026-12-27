import {
  CALCUDOKU_SIZES,
  cageHolds,
  cageLabel,
  calcudokuBankText,
  calcudokuFromCode,
  calcudokuOfEntry,
  countCalcudokuSolutions,
  deduceCalcudoku,
  deduceCalcudokuAt,
  generateCalcudoku,
  gradeCalcudoku,
  newCalcudoku,
  solveCalcudoku,
  type Calcudoku,
  type CalcudokuCage,
} from '../src/calcudoku';
import { CALCUDOKU_BANK } from '../src/calcudoku-bank';
import { findInBank } from '../src/seed-bank';
import { checkCalcudoku, drawCalcudokuPage } from '../src/calcudoku-page';
import { cageLabelCells, drawCellAnswers, drawCellCheck } from '../src/page/view';
import { digest } from '../src/random';
import { assertNativeGreys } from '../src/page/raster';
import { puzzleCode, type Difficulty } from '../src/code';
import { fakeRecognizer, write } from '../testing/ink';

/** True when every row and column holds 1 to size once and every cage holds. */
function solves(puzzle: Calcudoku, values: readonly number[]): boolean {
  const n = puzzle.size;
  for (let i = 0; i < n; i++) {
    const row = new Set(Array.from({ length: n }, (_, c) => values[i * n + c]));
    const column = new Set(Array.from({ length: n }, (_, r) => values[r * n + i]));
    if (row.size !== n || column.size !== n) return false;
  }
  return values.every(v => v >= 1 && v <= n) && puzzle.cages.every(cage => cageHolds(cage.operation, cage.target, cage.cells.map(cell => values[cell])));
}

const SEEDS = ['P1', 'P2', 'P3'];
const OFFERED = Object.entries(CALCUDOKU_SIZES).flatMap(([size, bands]) => bands.map(band => [Number(size), band] as const));

describe('the cage rule', () => {
  test.each([
    ['+', 6, [1, 2, 3], true],
    ['+', 6, [1, 2, 4], false],
    ['×', 24, [2, 3, 4], true],
    ['-', 2, [1, 3], true],
    ['-', 2, [3, 1], true],
    ['/', 3, [6, 2], true],
    ['/', 3, [2, 5], false],
    ['-', 1, [1, 2, 3], false],
    ['=', 4, [4], true],
  ] as const)('%s %d over %j is %s', (operation, target, values, holds) => {
    expect(cageHolds(operation, target, values)).toBe(holds);
  });

  test('the label is the target and its sign, or the digit alone', () => {
    expect(cageLabel({ cells: [0, 1], operation: '×', target: 12 })).toBe('12×');
    expect(cageLabel({ cells: [0, 1], operation: '-', target: 3 })).toBe('3–');
    expect(cageLabel({ cells: [0], operation: '=', target: 3 })).toBe('3');
  });
});

describe('the solver', () => {
  const { cages, solution } = generateCalcudoku('P1', 4, 'easy');

  test('counts one solution and finds it', () => {
    expect(countCalcudokuSolutions(4, cages)).toBe(1);
    expect(solveCalcudoku(4, cages)).toEqual(solution);
  });

  test('a cage changed to a target no digits make leaves none', () => {
    const broken = cages.map((cage, k) => (k === 0 ? { ...cage, target: 9 } : cage));
    expect(countCalcudokuSolutions(4, broken)).toBe(0);
    expect(solveCalcudoku(4, broken)).toBeNull();
  });

  test('swappable cages leave more than one, counted only to the limit', () => {
    // Plus cages over pairs of two-cell columns: any Latin square with those column sums fits.
    // 1234 / 3412 / 2143 / 4321 has another square with the same sums: its first two rows swapped.
    const square = [1, 2, 3, 4, 3, 4, 1, 2, 2, 1, 4, 3, 4, 3, 2, 1];
    const loose: CalcudokuCage[] = [0, 1, 2, 3].flatMap(c => [
      { cells: [c, c + 4], operation: '+' as const, target: square[c] + square[c + 4] },
      { cells: [c + 8, c + 12], operation: '+' as const, target: square[c + 8] + square[c + 12] },
    ]);
    expect(countCalcudokuSolutions(4, loose)).toBe(2);
    expect(deduceCalcudoku(4, loose)).toBeNull();
  });
});

describe('generation', () => {
  // A banked pair comes from the bank, ready at once: making it live here would take seconds.
  test.each(OFFERED)('a %d x %d %s puzzle has exactly one solution and its band is its grade', (size, band) => {
    for (const seed of SEEDS) {
      const puzzle = newCalcudoku(seed, size, band);
      expect(solves(puzzle, puzzle.solution)).toBe(true);
      expect(countCalcudokuSolutions(size, puzzle.cages)).toBe(1);
      const covered = puzzle.cages.flatMap(cage => cage.cells).sort((a, b) => a - b);
      expect(covered).toEqual(puzzle.solution.map((_, i) => i));
      // The band's techniques finish it, and those of the band below do not (#732).
      expect(gradeCalcudoku(size, puzzle.cages)).toBe(band);
      expect(deduceCalcudokuAt(size, puzzle.cages, band)).toEqual(puzzle.solution);
      if (band === 'easy') expect(puzzle.cages.every(cage => ['+', '-', '='].includes(cage.operation))).toBe(true);
      if (band === 'hard' || band === 'expert') expect(puzzle.cages.every(cage => cage.cells.length > 1)).toBe(true);
    }
  });

  test('the same seed gives the same puzzle, and its code names it with the V2 mark', () => {
    const first = generateCalcudoku('P1', 6, 'medium');
    expect(generateCalcudoku('P1', 6, 'medium')).toEqual(first);
    expect(generateCalcudoku('P2', 6, 'medium')).not.toEqual(first);
    expect(puzzleCode(first.id)).toBe('CD-6V2-M-P1');
    expect(calcudokuFromCode('CD-6V2-M-P1')).toEqual(first);
  });

  // Pinned outputs per fixed seed: they change only when generation changes on purpose.
  test.each([
    ['P1', 4, 'easy', 'f0f1ac9e'],
    ['P1', 6, 'medium', 'b816208a'],
    ['P1', 5, 'hard', '92c5cd06'],
  ] as const)('seed %s, side %d, %s, gives digest %s', (seed, size, band, expected) => {
    expect(digest(generateCalcudoku(seed, size, band))).toBe(expected);
  });

  test('a side not offered is refused', () => {
    expect(() => generateCalcudoku('P1', 3, 'easy')).toThrow(/4 to 9/);
    expect(() => generateCalcudoku('P1', 10, 'easy')).toThrow(/4 to 9/);
  });
});

describe('codes made before #732 (#561)', () => {
  test('an unmarked code names the puzzle and code it named before', () => {
    expect(puzzleCode(calcudokuFromCode('CD-6-M-P1').id)).toBe('CD-6-M-P1');
  });

  test('an older expert is what plain deduction does not finish, and the older sides stay', () => {
    const { size, cages } = calcudokuFromCode('CD-6-X-P1');
    expect(deduceCalcudoku(size, cages)).toBeNull();
    expect(() => calcudokuFromCode('CD-9-X-P1')).toThrow(/offers/);
  });
});

describe('the bank (#552, #732)', () => {
  const banked = Object.entries(CALCUDOKU_BANK).flatMap(([pair, lines]) => lines.map(line => [pair, line] as const));

  test('it keys only offered sides and bands, the slow ones', () => {
    expect(Object.keys(CALCUDOKU_BANK)).toContain('9:expert');
    for (const pair of Object.keys(CALCUDOKU_BANK)) expect(OFFERED.map(([size, band]) => `${size}:${band}`)).toContain(pair);
  });

  test.each(banked)('the %s entry %s opens as the puzzle it names, in its band', (pair, line) => {
    const [size, band] = pair.split(':') as [string, Difficulty];
    const seed = line.slice(0, line.indexOf('/'));
    const puzzle = calcudokuFromCode(puzzleCode({ game: 'calcudoku', size: `${size}V2`, difficulty: band, seed }));
    expect(puzzle.id.seed).toBe(seed);
    expect(gradeCalcudoku(puzzle.size, puzzle.cages)).toBe(band);
  });

  test('an entry is the puzzle the live generator makes from its seed', () => {
    for (const line of CALCUDOKU_BANK['4:expert'].slice(0, 3)) {
      const seed = line.slice(0, line.indexOf('/'));
      expect(calcudokuBankText(seed, 4, 'expert')).toBe(line.slice(line.indexOf('/') + 1));
    }
  });

  test('a new page of a banked pair is an entry its own code names', () => {
    const made = newCalcudoku('S1', 8, 'expert');
    expect(findInBank(CALCUDOKU_BANK, '8:expert', made.id.seed)).not.toBeNull();
    expect(calcudokuFromCode(puzzleCode(made.id))).toEqual(made);
  });

  test('an entry whose digest does not match its puzzle is refused', () => {
    const [pair, line] = banked[0];
    const [size, band] = pair.split(':') as [string, Difficulty];
    const entry = { seed: line.slice(0, line.indexOf('/')), text: line.slice(line.indexOf('/') + 1) };
    expect(calcudokuOfEntry(entry, Number(size), band).id.seed).toBe(entry.seed);
    const wrong = { ...entry, text: entry.text.replace(/:.*/, ':00000000') };
    expect(() => calcudokuOfEntry(wrong, Number(size), band)).toThrow(/not the puzzle it names/);
  });
});

describe('the page and «Check»', () => {
  const puzzle = generateCalcudoku('P1', 6, 'medium');

  test('the page is drawn in native greys at the largest cell that fits', () => {
    const { layout, raster } = drawCalcudokuPage(puzzle, { orientation: 'portrait', hand: 'right' });
    expect(() => assertNativeGreys(raster)).not.toThrow();
    expect(layout.grid.columns).toBe(6);
    expect(layout.grid.cell).toBe(177);
  });

  test('a page solved with inkctl ink and one wrong entry gets exactly that entry marked', async () => {
    const { layout } = drawCalcudokuPage(puzzle, { orientation: 'portrait', hand: 'right', cellMm: 10 });
    const n = puzzle.size;
    const wrongCell = 14;
    const strokes = puzzle.solution.flatMap((value, i) => {
      const written = i === wrongCell ? (value % n) + 1 : value;
      return write(layout.grid, i % n, Math.floor(i / n), String(written));
    });
    const { recognize, calls } = fakeRecognizer();
    const result = await checkCalcudoku(puzzle, layout, strokes, recognize);
    expect(result.wrong).toEqual([wrongCell]);
    expect(result.right).toHaveLength(n * n - 1);
    expect(result.unread).toEqual([]);
    // One call per row, and the wrong entry read again alone (#398).
    expect(calls).toHaveLength(n + 1);
  });

  test('an untouched page has every cell empty and no wrong cell', async () => {
    const { layout } = drawCalcudokuPage(puzzle, { orientation: 'landscape', hand: 'left' });
    const { recognize } = fakeRecognizer();
    const result = await checkCalcudoku(puzzle, layout, [], recognize);
    expect(result.empty).toHaveLength(puzzle.solution.length);
    expect(result.wrong).toEqual([]);
  });
});

describe('the calcudoku code (#388)', () => {
  test('names the same puzzle again, and another game\'s code is refused', () => {
    const puzzle = generateCalcudoku('7K2Q9X', 6, 'medium');
    expect(digest(calcudokuFromCode(puzzleCode(puzzle.id)))).toBe(digest(puzzle));
    expect(() => calcudokuFromCode('FU-6-M-7K2Q9X')).toThrow('not a calcudoku code');
  });
});

describe('the answer and the check leave each cage label clear (#388)', () => {
  test('no pixel of a labelled cell\'s label corner changes, while the cell gets its answer and its ring', () => {
    const puzzle = generateCalcudoku('7K2Q9X', 6, 'medium');
    const { layout, raster: page } = drawCalcudokuPage(puzzle, { orientation: 'portrait', hand: 'right' });
    const { grid } = layout;
    const labelled = cageLabelCells(puzzle.cages);
    const all = new Map(puzzle.solution.map((value, cell) => [cell, String(value)] as const));
    const cells = [...labelled];
    const answered = drawCellAnswers(page, grid, all, labelled);
    const checked = drawCellCheck(page, grid, [], cells, [], labelled);
    /** The pixels of the cell's corner the label takes: its top 30 % and left 55 %. */
    const corner = (raster: typeof page, cell: number) => {
      const left = grid.x + (cell % grid.columns) * grid.cell;
      const top = grid.y + Math.floor(cell / grid.columns) * grid.cell;
      const out: number[] = [];
      for (let y = top + 4; y < top + grid.cell * 0.3; y++) for (let x = left + 4; x < left + grid.cell * 0.55; x++) out.push(raster.pixels[y * raster.width + x]);
      return out;
    };
    for (const cell of cells) {
      expect(corner(answered, cell)).toEqual(corner(page, cell));
      expect(corner(checked, cell)).toEqual(corner(page, cell));
    }
    expect(Buffer.from(answered.pixels).equals(Buffer.from(page.pixels))).toBe(false);
    expect(Buffer.from(checked.pixels).equals(Buffer.from(page.pixels))).toBe(false);
  });
});
