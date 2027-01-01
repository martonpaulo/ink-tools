import {
  cellAt,
  cellIndex,
  checkCells,
  classifyMark,
  marksByCell,
  inkedEdges,
  innerCellAt,
  normalizeRead,
  pathCells,
  readCells,
  strokeSpan,
  strokesByCell,
  type InkPoint,
  type InkStroke,
  type ReadText,
} from '../src/check';
import { generateKakuro, kakuroFromCode } from '../src/kakuro';
import { checkKakuro, kakuroAnswers, kakuroPageSpec } from '../src/kakuro-page';
import { cellCenter, type Grid } from '../src/page/grid';
import { layoutPage } from '../src/page/layout';
import { fakeRecognizer, write, writeNumber, type Tag } from '../testing/ink';
import penA47 from './fixtures/pen-a47-nonogram.json';

const line = (from: InkPoint, to: InkPoint, steps = 20): InkPoint[] =>
  Array.from({ length: steps + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }));
const stroke = (points: InkPoint[]): InkStroke<null> => ({ points, element: null });

const sudokuGrid = (): Grid =>
  layoutPage({ orientation: 'portrait', hand: 'right', cellMm: 10, lattice: 'square', columns: 9, rows: 9 }).grid;

/** A solved 9 x 9 sudoku, row by row. */
const SOLUTION = [
  '534678912', '672195348', '198342567', '859761423', '426853791', '713924856', '961537284', '287419635', '345286179',
].join('');

describe('the ink check on a sudoku page in inkctl ink', () => {
  test('marks the wrong digits and leaves the right ones unmarked, one call per row', async () => {
    const grid = sudokuGrid();
    // Every third cell is a printed given, never written and never checked.
    const filled = [...SOLUTION].map((_, i) => i).filter(i => i % 3 !== 0);
    const wrongCells = new Set([cellIndex(grid, 4, 2), cellIndex(grid, 8, 7)]);
    const strokes = filled.flatMap(i => {
      const ch = wrongCells.has(i) ? String(((Number(SOLUTION[i]) % 9) + 1)) : SOLUTION[i];
      return write(grid, i % 9, Math.floor(i / 9), ch);
    });
    const { recognize, calls } = fakeRecognizer();
    const reads = await readCells(grid, strokes, filled, recognize, 'digit');
    const result = checkCells(new Map(filled.map(i => [i, SOLUTION[i]])), reads, 'digit');
    expect(result.wrong.sort((a, b) => a - b)).toEqual([...wrongCells].sort((a, b) => a - b));
    expect(result.right).toHaveLength(filled.length - wrongCells.size);
    expect(result.unread).toEqual([]);
    expect(calls).toHaveLength(9);
  });

  test('a row answer that does not count the inked cells falls back to cell calls', async () => {
    const grid = sudokuGrid();
    const strokes = [...write(grid, 0, 0, '1'), ...write(grid, 1, 0, '2'), ...write(grid, 2, 0, '3')];
    const calls: number[] = [];
    const recognize = async (elements: Tag[]): Promise<ReadText> => {
      calls.push(elements.length);
      const chars = [...new Set(elements.map(tag => tag.ch))];
      // The row call joins two digits into one stray reading; single cells read right.
      return { ok: true, text: chars.length > 1 ? '1 2 3 .' : chars[0] };
    };
    const reads = await readCells(grid, strokes, [0, 1, 2], recognize, 'digit');
    expect(reads).toEqual([
      { index: 0, status: 'read', text: '1' },
      { index: 1, status: 'read', text: '2' },
      { index: 2, status: 'read', text: '3' },
    ]);
    expect(calls).toHaveLength(4);
  });

  test('a cell that reads no text is unread, never wrong', async () => {
    const grid = sudokuGrid();
    const strokes = [...write(grid, 0, 0, '1'), ...write(grid, 1, 0, '8')];
    // The two-stroke 8 gave no text in device round 11 (#378).
    const { recognize } = fakeRecognizer(ch => (ch === '8' ? null : ch));
    const reads = await readCells(grid, strokes, [0, 1], recognize, 'digit');
    const result = checkCells(new Map([[0, '1'], [1, '8']]), reads, 'digit');
    expect(result.right).toEqual([0]);
    expect(result.wrong).toEqual([]);
    expect(result.unread).toEqual([{ index: 1, reason: 'no text' }]);
  });

  test('a number cell that reads no text is read again one digit at a time (#635)', async () => {
    const grid = sudokuGrid();
    const strokes = [...writeNumber(grid, 0, 0, '11'), ...writeNumber(grid, 1, 0, '14')];
    // A small synthetic 11 gave no text in a 9 mm cell, read whole (#635); each digit alone reads.
    const calls: number[] = [];
    const recognize = async (elements: Tag[]): Promise<ReadText> => {
      calls.push(elements.length);
      const copies = [...new Set(elements)];
      if (copies.length !== 1) return { ok: true, text: null };
      return { ok: true, text: copies[0].ch === '4' ? 'A' : copies[0].ch };
    };
    const reads = await readCells(grid, strokes, [0, 1], recognize, 'number');
    expect(reads[0]).toEqual({ index: 0, status: 'read', text: '11' });
    // A half that reads a letter leaves the cell unread, never a guessed number.
    expect(reads[1]).toEqual({ index: 1, status: 'unread', reason: 'no text' });
    // The digit alphabet keeps one call per cell.
    calls.length = 0;
    const digit = await readCells(grid, writeNumber(grid, 0, 0, '11'), [0], recognize, 'digit');
    expect(digit[0]).toEqual({ index: 0, status: 'unread', reason: 'no text' });
    expect(calls).toHaveLength(2);
  });

  test('a failed or throwing recogniser leaves its cells unread with the message', async () => {
    const grid = sudokuGrid();
    const strokes = [...write(grid, 0, 0, '4'), ...write(grid, 1, 0, '5')];
    const failing = async (): Promise<ReadText> => ({ ok: false, message: 'recognizeElements failed' });
    const throwing = async (): Promise<ReadText> => {
      throw new Error('host gone');
    };
    expect(await readCells(grid, strokes, [0, 1], failing, 'digit')).toEqual([
      { index: 0, status: 'unread', reason: 'recognizeElements failed' },
      { index: 1, status: 'unread', reason: 'recognizeElements failed' },
    ]);
    expect((await readCells(grid, strokes, [0], throwing, 'digit'))[0]).toEqual({ index: 0, status: 'unread', reason: 'host gone' });
  });

  test('an empty page reads every cell empty with no call', async () => {
    const grid = sudokuGrid();
    const { recognize, calls } = fakeRecognizer();
    const reads = await readCells(grid, [], [0, 1, 2], recognize, 'digit');
    expect(checkCells(new Map([[0, '1'], [1, '2'], [2, '3']]), reads, 'digit').empty).toEqual([0, 1, 2]);
    expect(calls).toEqual([]);
  });

  test('multi-digit tokens map one per cell, and a joined answer is read cell by cell', async () => {
    const grid = layoutPage({ orientation: 'portrait', hand: 'right', cellMm: 7, lattice: 'square', columns: 16, rows: 16 }).grid;
    const strokes = [...write(grid, 0, 0, '1', -grid.cell / 8), ...write(grid, 0, 0, '2', grid.cell / 8), ...write(grid, 1, 0, '7')];
    const tokens = async (): Promise<ReadText> => ({ ok: true, text: '12 7' });
    expect(await readCells(grid, strokes, [0, 1], tokens, 'number')).toEqual([
      { index: 0, status: 'read', text: '12' },
      { index: 1, status: 'read', text: '7' },
    ]);
    const joined = fakeRecognizer();
    await readCells(grid, strokes, [0, 1], async elements => {
      const answer = await joined.recognize(elements);
      return answer.ok && answer.text ? { ok: true, text: answer.text.replace(/ /g, '') } : answer;
    }, 'number');
    expect(joined.calls).toHaveLength(3);
  });

  test('a lower-case, spaced or stray answer is read by position, and a stray character is unread', async () => {
    const grid = sudokuGrid();
    const strokes = [...write(grid, 0, 0, '1'), ...write(grid, 1, 0, '2'), ...write(grid, 2, 0, '9')];
    const spaced = async (): Promise<ReadText> => ({ ok: true, text: 'l2 g' });
    expect((await readCells(grid, strokes, [0, 1, 2], spaced, 'digit')).map(read => read.status === 'read' && read.text)).toEqual(['1', '2', '9']);
    const stray = async (): Promise<ReadText> => ({ ok: true, text: '1 # 9' });
    expect((await readCells(grid, strokes, [0, 1, 2], stray, 'digit'))[1]).toEqual({ index: 1, status: 'unread', reason: 'read «#», not a digit' });
  });
});

describe('the letter reader on a Fill-in page (#398)', () => {
  test('a lone one-stroke o that gives no text reads as O, and an open c with no text stays unread', async () => {
    const grid = sudokuGrid();
    const strokes = [...write(grid, 0, 0, 'o'), ...write(grid, 0, 1, 'c')];
    // Manta, 2026-12-27: each lone o of ROOF and TOO came back with no text.
    const { recognize } = fakeRecognizer(ch => (ch === 'o' || ch === 'c' ? null : ch));
    const reads = await readCells(grid, strokes, [0, 9], recognize, 'letter');
    expect(reads).toEqual([
      { index: 0, status: 'read', text: 'O' },
      { index: 9, status: 'unread', reason: 'no text' },
    ]);
    const digits = await readCells(grid, write(grid, 0, 0, 'o'), [0], recognize, 'digit');
    expect(digits[0]).toEqual({ index: 0, status: 'unread', reason: 'no text' });
  });

  test('a row read that bends right letters is read again alone, and only a letter wrong alone too is wrong', async () => {
    const grid = sudokuGrid();
    const word = 'tragik';
    const strokes = [...word].flatMap((ch, column) => write(grid, column, 0, ch));
    const calls: number[] = [];
    // Manta, 2026-12-27: the row TRAGIC read «t + a o i a»; alone, each letter reads as written.
    const recognize = async (elements: Tag[]): Promise<ReadText> => {
      calls.push(elements.length);
      const chars = [...new Set(elements.map(tag => tag.ch))];
      return { ok: true, text: chars.length > 1 ? 't + a o i a' : chars[0] };
    };
    const expected = new Map([...'TRAGIC'].map((ch, i) => [i, ch] as const));
    const reads = await readCells(grid, strokes, [...expected.keys()], recognize, 'letter', expected);
    const result = checkCells(expected, reads, 'letter');
    expect(result.right).toEqual([0, 1, 2, 3, 4]);
    expect(result.wrong).toEqual([5]);
    expect(result.unread).toEqual([]);
    // One row call, then one alone for each of the r, g and the written k.
    expect(calls).toHaveLength(4);
  });

  test('a g whose tail runs mostly into the block below keeps its tail, so its bowl alone is never read as O', async () => {
    const grid = sudokuGrid();
    const [bowl, tail] = write(grid, 0, 0, 'g');
    // Manta, 2026-12-27: the g of TRAGIC came to its cell as one stroke, its bowl; the tail ran below.
    const below = cellCenter(grid, 0, 1);
    const longTail = { ...tail, points: [...tail.points, ...line({ x: below[0], y: below[1] - grid.cell / 3 }, { x: below[0] - grid.cell / 4, y: below[1] }, 60)] };
    const calls: number[] = [];
    const recognize = async (elements: Tag[]): Promise<ReadText> => {
      calls.push(elements.length);
      return { ok: true, text: elements.length === 2 ? 'g' : null };
    };
    const reads = await readCells(grid, [bowl, longTail], [0], recognize, 'letter', new Map([[0, 'G']]));
    expect(reads).toEqual([{ index: 0, status: 'read', text: 'G' }]);
    expect(calls).toEqual([2]);
  });

  test('without the expected values, a row read stands as it came', async () => {
    const grid = sudokuGrid();
    const strokes = [...'tg'].flatMap((ch, column) => write(grid, column, 0, ch));
    const { recognize, calls } = fakeRecognizer(ch => (ch === 'g' ? 'o' : ch));
    const reads = await readCells(grid, strokes, [0, 1], recognize, 'letter');
    expect(reads.map(read => read.status === 'read' && read.text)).toEqual(['T', 'O']);
    expect(calls).toHaveLength(1);
  });
});

describe('the kakuro «Check» in inkctl ink', () => {
  test('a page solved with one wrong entry gets exactly that entry marked', async () => {
    const puzzle = generateKakuro('P1', 10, 'medium');
    const grid = layoutPage(kakuroPageSpec(puzzle, { orientation: 'portrait', hand: 'right', cellMm: 10 })).grid;
    const whites = puzzle.blocks.flatMap((block, i) => (block ? [] : [i]));
    const wrong = whites[Math.floor(whites.length / 2)];
    const strokes = whites.flatMap(i => {
      const digit = i === wrong ? (puzzle.solution[i] % 9) + 1 : puzzle.solution[i];
      return write(grid, i % puzzle.size, Math.floor(i / puzzle.size), String(digit));
    });
    const { recognize, calls } = fakeRecognizer();
    const result = await checkKakuro(grid, puzzle, strokes, recognize);
    expect(result.wrong).toEqual([wrong]);
    expect(result.right).toHaveLength(whites.length - 1);
    expect(result.empty).toEqual([]);
    expect(result.unread).toEqual([]);
    // One call per row that holds white cells (the clue row has none), and the wrong entry read again alone (#398).
    expect(calls).toHaveLength(puzzle.size);
  });

  test('a half-solved page leaves the unwritten cells empty, never wrong', async () => {
    const puzzle = generateKakuro('P1', 6, 'easy');
    const grid = layoutPage(kakuroPageSpec(puzzle, { orientation: 'portrait', hand: 'right', cellMm: 15 })).grid;
    const whites = puzzle.blocks.flatMap((block, i) => (block ? [] : [i]));
    const written = whites.slice(0, 3);
    const strokes = written.flatMap(i => write(grid, i % puzzle.size, Math.floor(i / puzzle.size), String(puzzle.solution[i])));
    const result = await checkKakuro(grid, puzzle, strokes, fakeRecognizer().recognize);
    expect(result.right).toEqual(written);
    expect(result.wrong).toEqual([]);
    expect(result.empty).toEqual(whites.slice(3));
  });
});

/**
 * A fixed 12 x 12 hard Kakuro, the seed bank entry of the Manta's device round (#570): its solution
 * written in every white cell, and a recognizer that answers as the tablet did. In a call of more
 * than one cell it drops the 8s the log named unread (rows 3, 4 and 5, 0-based, came back one digit short, as
 * «961794 68» for 9 cells). Time is counted in its calls, 503 ms each on the tablet (35 calls, 17617 ms).
 */
const KK_12 = 'KK-12-H-BN';
const TABLET_CALL_MS = 503;
/** Cells whose 8 a row call drops: r3c1, r4c3, r5c6, 0-based (the log's r4c2, r5c4, r6c7). */
const DROPPED = [3 * 12 + 1, 4 * 12 + 3, 5 * 12 + 6];

function kakuroOnTablet(lonelyBlank: readonly number[]) {
  const puzzle = kakuroFromCode(KK_12);
  const grid = layoutPage(kakuroPageSpec(puzzle, { orientation: 'portrait', hand: 'right' })).grid;
  const cellOf = new Map<Tag, number>();
  const strokes = [...kakuroAnswers(puzzle)].flatMap(([index, digit]) => {
    const written = write(grid, index % puzzle.size, Math.floor(index / puzzle.size), digit);
    for (const { element } of written) cellOf.set(element, index);
    return written;
  });
  const calls: number[] = [];
  const recognize = async (elements: Tag[]): Promise<ReadText> => {
    calls.push(elements.length);
    const copies = [...new Set(elements)];
    const alone = copies.length === 1;
    const text = copies
      .filter(tag => {
        const index = cellOf.get(tag) as number;
        return alone ? !lonelyBlank.includes(index) : !DROPPED.includes(index);
      })
      .map(tag => tag.ch)
      .join(' ');
    return { ok: true, text: text === '' ? null : text };
  };
  return { puzzle, grid, strokes, recognize, calls };
}

describe('the 12 x 12 kakuro «Check» on the tablet (#570)', () => {
  test('a row one digit short reads that cell alone and the rest of the row in one call, with the same result', async () => {
    // Each cell read alone reads right, so the old cell-by-cell fallback read every cell right too.
    const { puzzle, grid, strokes, recognize, calls } = kakuroOnTablet([]);
    const result = await checkKakuro(grid, puzzle, strokes, recognize);
    expect(result.right).toEqual([...kakuroAnswers(puzzle).keys()]);
    expect(result.wrong).toEqual([]);
    expect(result.empty).toEqual([]);
    expect(result.unread).toEqual([]);
    // One call per row with ink (11), and two for each short row: its lost cell, then the rest.
    // The cell-by-cell fallback made 35 calls, as the Manta did, 17.6 s of tablet reads; these 17 are 8.6 s.
    expect(calls).toHaveLength(17);
    expect(calls.length * TABLET_CALL_MS).toBe(8551);
  });

  test('as on the Manta, the lost 8s read no text alone and stay unread, never wrong', async () => {
    // The tablet read r3c11 and r5c10 in their rows but gave no text for them alone (#570). The
    // cell-by-cell fallback left those two unread as well; read with the rest of their row, they are right.
    const { puzzle, grid, strokes, recognize, calls } = kakuroOnTablet([...DROPPED, 3 * 12 + 11, 5 * 12 + 10]);
    const result = await checkKakuro(grid, puzzle, strokes, recognize);
    expect(result.wrong).toEqual([]);
    expect(result.unread).toEqual(DROPPED.map(index => ({ index, reason: 'no text' })));
    expect(result.right).toHaveLength(kakuroAnswers(puzzle).size - DROPPED.length);
    expect(calls).toHaveLength(17);
  });

  test('a wrong digit in a short row is still marked wrong, read cell by cell', async () => {
    const { puzzle, grid, strokes, recognize, calls } = kakuroOnTablet([]);
    // r5c3 holds a 4; the player wrote a 9 there, in the row that also loses its 8.
    const wrong = 5 * 12 + 3;
    const written = strokes.filter(stroke => stroke.element.ch !== '4' || !isCell(grid, stroke, wrong));
    const result = await checkKakuro(grid, puzzle, [...written, ...write(grid, 3, 5, '9')], recognize);
    expect(result.wrong).toEqual([wrong]);
    expect(result.unread).toEqual([]);
    // Row 5's answer is no longer the expected digits less one, so it is read cell by cell, as before.
    expect(calls).toHaveLength(17 - 2 + 9);
  });
});

function isCell(grid: Grid, stroke: InkStroke<Tag>, index: number): boolean {
  return strokesByCell(grid, [stroke]).has(index);
}

describe('normalizeRead', () => {
  test.each([
    ['o', 'digit', '0'],
    ['l', 'digit', '1'],
    [' 7 ', 'digit', '7'],
    // The tablet's own answers for two unread Kakuro cells (row 160, #584): an 8 of two loops, a flagged 1.
    ['◦', 'digit', '8'],
    ['/', 'digit', '1'],
    ['12', 'digit', null],
    ['1 2', 'number', '12'],
    // The tablet's answers for a synthetic 11 and 14 in a 16 x 16 sudoku cell (#634).
    ['M', 'number', '11'],
    ['h', 'number', '14'],
    ['1M', 'number', null],
    ['M', 'digit', null],
    ['M', 'letter', 'M'],
    ['0', 'letter', 'O'],
    ['a', 'letter', 'A'],
    ['ç', 'letter', 'Ç'],
    // The tablet's answers on a Fill-in page (#398): a lone «l» as «/», a written «x» as «✗».
    ['/', 'letter', 'I'],
    ['✗', 'letter', 'X'],
    ['✓', 'letter', null],
  ] as const)('reads «%s» as a %s: %s', (text, alphabet, expected) => {
    expect(normalizeRead(text, alphabet)).toBe(expected);
  });

  test('a lone «l» read as I, 1 or / is right in an L cell, and a fold never makes a wrong letter right (#398)', () => {
    const cells = ['I', '1', '/', 'l', 'L', 'T', 'x', '✗', 'L'];
    const want = ['L', 'L', 'L', 'L', 'I', 'L', 'L', 'X', 'X'];
    const reads = cells.map((text, index) => ({ index, status: 'read' as const, text: normalizeRead(text, 'letter') as string }));
    const result = checkCells(new Map(want.map((value, index) => [index, value])), reads, 'letter');
    expect(result.right).toEqual([0, 1, 2, 3, 4, 7]);
    expect(result.wrong).toEqual([5, 6, 8]);
  });

  test('checkCells refuses an expected value outside the alphabet', () => {
    expect(() => checkCells(new Map([[0, 'x']]), [], 'digit')).toThrow('not a digit');
  });
});

describe('cellAt and strokesByCell', () => {
  test.each(['square', 'hex', 'triangle'] as const)('every %s cell centre is found in its own cell', lattice => {
    const grid = layoutPage({ orientation: 'portrait', hand: 'right', cellMm: 10, lattice, columns: 7, rows: 6 }).grid;
    for (let row = 0; row < grid.rows; row++) {
      for (let column = 0; column < grid.columns; column++) {
        const [x, y] = cellCenter(grid, column, row);
        expect(cellAt(grid, x, y)).toBe(cellIndex(grid, column, row));
      }
    }
    expect(cellAt(grid, grid.x - 5, grid.y - 5)).toBeNull();
  });

  test('a digit written across a border goes to the cell that holds most of it; ink off the grid goes nowhere', () => {
    const grid = sudokuGrid();
    const across = write(grid, 0, 0, '7', grid.cell * 0.3);
    const footer = stroke(line({ x: grid.x, y: grid.y + 10 * grid.cell }, { x: grid.x + grid.cell, y: grid.y + 10 * grid.cell }));
    const byCell = strokesByCell<Tag | null>(grid, [...across, footer]);
    expect([...byCell.keys()]).toEqual([0]);
  });
});

describe('classifyMark', () => {
  const grid = sudokuGrid();
  const at = (u: number, v: number): InkPoint => ({ x: grid.x + u * grid.cell, y: grid.y + v * grid.cell });

  test('tells a dot, a cross and a shade from every written digit', () => {
    expect(classifyMark(grid, 0, [])).toBe('empty');
    expect(classifyMark(grid, 0, [stroke(line(at(0.45, 0.45), at(0.55, 0.55)))])).toBe('dot');
    expect(classifyMark(grid, 0, [stroke(line(at(0.2, 0.2), at(0.8, 0.8))), stroke(line(at(0.8, 0.2), at(0.2, 0.8)))])).toBe('cross');
    const hatch = Array.from({ length: 7 }, (_, i) => line(at(0.1, 0.1 + i * 0.13), at(0.9, 0.15 + i * 0.13))).flat();
    expect(classifyMark(grid, 0, [stroke(hatch)])).toBe('shade');
    for (const digit of '0123456789') {
      expect([digit, classifyMark(grid, 0, write(grid, 0, 0, digit))]).toEqual([digit, 'other']);
    }
  });
});

describe('marksByCell (#384)', () => {
  const grid = sudokuGrid();
  const at = (u: number, v: number): InkPoint => ({ x: grid.x + u * grid.cell, y: grid.y + v * grid.cell });
  const kinds = (strokes: InkStroke<null>[], cells: number[]) => {
    const byCell = marksByCell(grid, strokes);
    return cells.map(cell => classifyMark(grid, cell, byCell.get(cell) ?? []));
  };

  test('one stroke shading a run of three cells shades each of them', () => {
    // A zigzag down and up across cells 0 to 2 of the first row, six passes a cell.
    const zigzag = Array.from({ length: 19 }, (_, i) => at(0.1 + (i * 2.8) / 18, i % 2 ? 0.9 : 0.1));
    expect(kinds([stroke(zigzag)], [0, 1, 2, 3])).toEqual(['shade', 'shade', 'shade', 'empty']);
  });

  test('a zigzag whose teeth lean as far as a diagonal is no cross, and a cross in one stroke still is (#384)', () => {
    // Tablet shift 7: a run of three 83 px cells shaded by one zigzag of 22 px teeth, 25 px inside
    // the cells, read as three crosses: each tooth is diagonal and longer than 0.4 of the cell.
    const small: Grid = { lattice: 'square', x: 100, y: 100, cell: 83, columns: 15, rows: 15 };
    const [left, top, bottom] = [small.x + 25, small.y + 25, small.y + small.cell - 25];
    const teeth = Math.floor((3 * small.cell - 50) / 22);
    const zigzag = Array.from({ length: teeth + 1 }, (_, i) => ({ x: left + i * 22, y: i % 2 ? bottom : top }));
    const byCell = marksByCell(small, [stroke(zigzag)]);
    expect([0, 1, 2].map(cell => classifyMark(small, cell, byCell.get(cell) ?? []))).not.toContain('cross');
    // And it reads as shaded in every cell of its run, as a quick zigzag is meant to (#574).
    expect([0, 1, 2].map(cell => classifyMark(small, cell, byCell.get(cell) ?? []))).toEqual(['shade', 'shade', 'shade']);
    // Down and right, up, then down and left, without a lift: the two lines cross.
    const oneStroke = [...line(at(0.2, 0.2), at(0.8, 0.8)), ...line(at(0.8, 0.8), at(0.8, 0.2)), ...line(at(0.8, 0.2), at(0.2, 0.8))];
    expect(classifyMark(grid, 0, [stroke(oneStroke)])).toBe('cross');
  });

  test('a two-stroke cross, a slash and a circle on a small cell are no zigzag (#574)', () => {
    const small: Grid = { lattice: 'square', x: 100, y: 100, cell: 83, columns: 15, rows: 15 };
    const on = (u: number, v: number): InkPoint => ({ x: small.x + u * small.cell, y: small.y + v * small.cell });
    expect(classifyMark(small, 0, [stroke(line(on(0.2, 0.2), on(0.8, 0.8))), stroke(line(on(0.8, 0.2), on(0.2, 0.8)))])).toBe('cross');
    expect(classifyMark(small, 0, [stroke(line(on(0.2, 0.2), on(0.8, 0.8)))])).toBe('other');
    const circle = Array.from({ length: 33 }, (_, i) => on(0.5 + 0.3 * Math.cos((i / 32) * 2 * Math.PI), 0.5 + 0.3 * Math.sin((i / 32) * 2 * Math.PI)));
    expect(classifyMark(small, 0, [stroke(circle)])).toBe('other');
  });

  test("the owner's pen samples: a zigzag run shades every cell, its end cell too, and a slash and a V stay other (#583)", () => {
    // Inbox A47 on the Manta: one loose zigzag over cells 6 to 9 of row 2, a lone slash in row 8,
    // cell 5, and a V in row 6, cell 10, of a 10 x 10 nonogram page, in page pixels.
    const { grid: measured, samples } = penA47;
    const pen: Grid = { lattice: 'square', x: measured.left, y: measured.top, cell: measured.cell, columns: measured.columns, rows: measured.rows };
    const cellOf = (row: number, column: number) => (row - 1) * pen.columns + (column - 1);
    const read = (name: string) => {
      const sample = samples.find(each => each.name === name)!;
      const byCell = marksByCell(pen, [stroke(sample.stroke.map(([x, y]) => ({ x, y })))]);
      return Object.fromEntries([...byCell].map(([cell, strokes]) => [cell, classifyMark(pen, cell, strokes)]));
    };
    const zigzag = samples.find(each => each.name === 'zigzag-run')!;
    expect(read('zigzag-run')).toEqual(Object.fromEntries(zigzag.columns.map(column => [cellOf(zigzag.row, column), 'shade'])));
    expect(zigzag.endCell).toEqual({ row: 2, column: 9 });
    expect(read('slash')).toEqual({ [cellOf(8, 5)]: 'other' });
    expect(read('v')).toEqual({ [cellOf(6, 10)]: 'other' });
    // The slash with its mirror drawn as a second stroke is the cross it looks like.
    const slash = samples.find(each => each.name === 'slash')!.stroke;
    const [left, right] = [Math.min(...slash.map(([x]) => x)), Math.max(...slash.map(([x]) => x))];
    const mirrored = slash.map(([x, y]) => ({ x: left + right - x, y }));
    const cross = marksByCell(pen, [stroke(slash.map(([x, y]) => ({ x, y }))), stroke(mirrored)]);
    expect(classifyMark(pen, cellOf(8, 5), cross.get(cellOf(8, 5)) ?? [])).toBe('cross');
    // And a circle on that cell, of the slash's size, stays other.
    const [top, bottom] = [Math.min(...slash.map(([, y]) => y)), Math.max(...slash.map(([, y]) => y))];
    const [cx, cy, r] = [(left + right) / 2, (top + bottom) / 2, (right - left) / 2];
    const circle = Array.from({ length: 33 }, (_, i) => ({ x: cx + r * Math.cos((i / 32) * 2 * Math.PI), y: cy + r * Math.sin((i / 32) * 2 * Math.PI) }));
    expect(classifyMark(pen, cellOf(8, 5), [stroke(circle)])).toBe('other');
  });

  test('a cross spilling a little over its cell marks only its own cell', () => {
    const cross = [stroke(line(at(3.9, 0.9), at(5.1, 2.1))), stroke(line(at(3.9, 2.1), at(5.1, 0.9)))];
    const center = 1 * 9 + 4;
    expect(kinds(cross, [center, center - 1, center + 1, center - 9, center + 9])).toEqual(['cross', 'empty', 'empty', 'empty', 'empty']);
  });
});

describe('the player lines', () => {
  const grid = sudokuGrid();
  const at = (u: number, v: number): InkPoint => ({ x: grid.x + u * grid.cell, y: grid.y + v * grid.cell });

  test('inkedEdges finds a drawn loop around one cell and no edge from a corner or a digit', () => {
    const loop = stroke([...line(at(1, 1), at(2, 1)), ...line(at(2, 1), at(2, 2)), ...line(at(2, 2), at(1, 2)), ...line(at(1, 2), at(1, 1))]);
    expect([...inkedEdges(grid, [loop])].sort()).toEqual(['h:1,1', 'h:1,2', 'v:1,1', 'v:2,1']);
    const corner = stroke(line(at(2.9, 3), at(3.1, 3)));
    expect(inkedEdges(grid, [corner, ...write(grid, 4, 4, '1')]).size).toBe(0);
    expect(() => inkedEdges({ ...grid, lattice: 'hex' }, [loop])).toThrow('square grid');
  });

  test('inkedEdges draws no edge from a cross marked on it to rule it out, at any size a hand writes it', () => {
    for (const arm of [0.1, 0.15, 0.2]) {
      const cross = [stroke(line(at(2.5 - arm, 2 - arm), at(2.5 + arm, 2 + arm))), stroke(line(at(2.5 - arm, 2 + arm), at(2.5 + arm, 2 - arm)))];
      expect([arm, inkedEdges(grid, cross).size]).toEqual([arm, 0]);
    }
    // A line drawn along the edge with a hand's small wobble still draws it.
    const wobble = stroke(Array.from({ length: 41 }, (_, i) => at(2.05 + (i / 40) * 0.9, 2 + 0.05 * Math.sin(i))));
    expect([...inkedEdges(grid, [wobble])]).toEqual(['h:2,2']);
  });

  test('pathCells follows a maze path with no jitter along a border', () => {
    const wobble = Array.from({ length: 41 }, (_, i) => at(0.5 + (i / 40) * 2, i % 2 ? 0.48 : 0.52));
    const down = line(at(2.5, 0.5), at(2.5, 2.5));
    const path = pathCells([...wobble, ...down], (x, y) => innerCellAt(grid, x, y));
    expect(path).toEqual([0, 1, 2, 11, 20]);
    const border = line(at(0.5, 1.02), at(2.5, 0.98));
    expect(pathCells(border, (x, y) => innerCellAt(grid, x, y))).toEqual([]);
  });

  test('strokeSpan finds a straight strike and refuses a bowed one', () => {
    expect(strokeSpan(grid, stroke(line(at(0.5, 0.5), at(4.5, 4.5))))).toEqual({ from: 0, to: 40, straight: true });
    const bowed = stroke([...line(at(0.5, 0.5), at(2.5, 1.5)), ...line(at(2.5, 1.5), at(4.5, 0.5))]);
    expect(strokeSpan(grid, bowed)).toEqual({ from: 0, to: 4, straight: false });
    expect(strokeSpan(grid, stroke(line(at(-1, 0.5), at(2.5, 0.5))))).toBeNull();
  });
});
