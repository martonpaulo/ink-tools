import { createHash } from 'crypto';
import { CLUE_BANKS } from '../src/clues-data';
import { parsePuzzleCode, puzzleCode } from '../src/code';
import {
  CROSSWORD_GIVEN_SHARE,
  checkCrossword,
  countCrosswordSolutions,
  crosswordAnswers,
  crosswordFromCode,
  crosswordNumbered,
  crosswordSizeToken,
  generateCrossword,
  parseCrosswordSize,
  type CrosswordClueBank,
  type Crossword,
} from '../src/crossword';
import { CROSSWORD_PAGE_MAX_SIDE, drawCrosswordPage, type CrosswordPageText } from '../src/crossword-page';
import { type InkStroke, type ReadText } from '../src/check';
import { FONT_WEIGHTS, foldAccents, measureText, pageText } from '../src/page/font';
import { cellCenter, type Grid } from '../src/page/grid';
import { layoutPage } from '../src/page/layout';
import { assertNativeGreys } from '../src/page/raster';
import { WORD_LISTS } from '../src/words-data';
import { WORD_LANGUAGES, gridPattern } from '../src/words';

const TEXT: CrosswordPageText = { game: 'Crossword', difficulty: 'Medium', rule: 'Write one letter in each white cell.', across: 'Across', down: 'Down' };

/** Every run of two or more letters in a line, as its letters, across then down. */
function runs(puzzle: Crossword): string[] {
  const { size, letters } = puzzle;
  const out: string[] = [];
  for (const across of [true, false]) {
    for (let line = 0; line < size; line++) {
      const text = Array.from({ length: size }, (_, i) => letters[across ? line * size + i : i * size + line] ?? ' ').join('');
      out.push(...text.split(' ').filter(word => word.length > 1));
    }
  }
  return out;
}

describe.each(WORD_LANGUAGES)('the %s clue bank', language => {
  const bank = CLUE_BANKS[language];

  test('holds well over a hundred answers from the word list, each once, in grid letters', () => {
    expect(bank.language).toBe(language);
    expect(bank.entries.length).toBeGreaterThan(130);
    const known = new Set(WORD_LISTS[language].words);
    expect(bank.entries.filter(entry => !known.has(entry.answer) || !gridPattern(language).test(entry.answer))).toEqual([]);
    expect(new Set(bank.entries.map(entry => entry.answer)).size).toBe(bank.entries.length);
  });

  test('every clue can be drawn by the page font', () => {
    for (const entry of bank.entries) expect(() => measureText(pageText(entry.clue), 40, FONT_WEIGHTS.regular)).not.toThrow();
  });

  test.each([5, 9, 13])('a crossword of side %i has one solution, and every run of letters is a clued answer', size => {
    const puzzle = generateCrossword('P1', size, 'medium', bank);
    expect(countCrosswordSolutions(puzzle, bank)).toBe(1);
    expect(puzzle.letters).toHaveLength(size * size);
    expect(runs(puzzle).sort()).toEqual(puzzle.slots.map(slot => slot.answer).sort());
    for (const slot of puzzle.slots) {
      expect(slot.cells.map(cell => puzzle.letters[cell]).join('')).toBe(slot.answer);
      expect(bank.entries).toContainEqual({ answer: slot.answer, clue: slot.clue });
    }
  });

  test('a page of the largest side a game offers fits either orientation and hand', () => {
    for (const band of ['easy', 'hard'] as const) {
      for (const seed of ['F1', 'F2']) {
        const puzzle = generateCrossword(seed, CROSSWORD_PAGE_MAX_SIDE, band, CLUE_BANKS[language]);
        for (const orientation of ['portrait', 'landscape'] as const) {
          for (const hand of ['right', 'left'] as const) expect(() => drawCrosswordPage(puzzle, { orientation, hand }, TEXT)).not.toThrow();
        }
      }
    }
  });

  // Below the grid, the clues of a 12 x 12 overflowed a landscape page; they go beside it (D170 A, #400).
  test('a 13 x 13 landscape page sets its clues beside the grid', () => {
    for (const hand of ['right', 'left'] as const) {
      const page = drawCrosswordPage(generateCrossword('P1', 13, 'hard', bank), { orientation: 'landscape', hand }, TEXT);
      expect(page.layout.belowPanel).toBeNull();
      expect(page.layout.sidePanel).not.toBeNull();
      assertNativeGreys(page.raster);
    }
  });

  test('a 13 x 13 page fits the grid and its clues in portrait', () => {
    const page = drawCrosswordPage(generateCrossword('P1', 13, 'hard', bank), { orientation: 'portrait', hand: 'right' }, TEXT);
    expect(page.layout.belowPanel).not.toBeNull();
    assertNativeGreys(page.raster);
  });
});

describe('generateCrossword', () => {
  const bank = CLUE_BANKS.en;

  test('the same seed gives the same puzzle, another seed another one', () => {
    expect(generateCrossword('S', 11, 'easy', bank)).toEqual(generateCrossword('S', 11, 'easy', bank));
    expect(generateCrossword('S', 11, 'easy', bank).letters).not.toEqual(generateCrossword('T', 11, 'easy', bank).letters);
  });

  // What main made before #602 tried only the cells holding an answer's letters: a faster fill
  // keeps every code's puzzle, and the reason a code makes none.
  test.each([
    ['en', 'cd4219b726b32e32d720295f9677a5435362f5960ac3b5ccf96ec2365fdaf307'],
    ['pt', '322421ed9627d4fb044015195719353885e8b681470139a57603189c3e325b4e'],
    ['es', '3888abc1c9265153100e1e9a94113e8538a96fd5fa0514c7b13189fb9ab4fe95'],
    ['de', '857fc1a5ab4f60ceb498803c6a6bb19bc026aad2d014589c082c49959433a440'],
    ['fr', 'afb82146a057242965b501dea43f9c7369cbdd886cc38f5a775bd1703f80a80e'],
  ] as const)('the %s puzzles of every side, band and seed stay those main made', (language, digest) => {
    const hash = createHash('sha256');
    for (const size of [5, 7, 9, 11, 13]) {
      for (const band of ['easy', 'medium', 'hard'] as const) {
        for (const seed of ['A1', 'K7Q2', 'ZZ9']) {
          let made: string;
          try {
            made = JSON.stringify(generateCrossword(seed, size, band, CLUE_BANKS[language]));
          } catch (error) {
            made = (error as Error).message;
          }
          hash.update(`${made}\n`);
        }
      }
    }
    expect(hash.digest('hex')).toBe(digest);
  });

  test.each(['easy', 'medium', 'hard'] as const)('%s prints its share of the letters as givens', band => {
    const puzzle = generateCrossword('G', 13, band, bank);
    const letters = puzzle.letters.filter(letter => letter !== null).length;
    expect(puzzle.givens.length).toBe(Math.round(letters * CROSSWORD_GIVEN_SHARE[band]));
  });

  test('numbers go in reading order and an across and a down slot that start together share one', () => {
    const puzzle = generateCrossword('N', 13, 'hard', bank);
    const starts = [...new Set(puzzle.slots.map(slot => slot.cells[0]))].sort((a, b) => a - b);
    for (const slot of puzzle.slots) expect(slot.number).toBe(starts.indexOf(slot.cells[0]) + 1);
  });

  test('the code names the side and the language, and reads back', () => {
    const puzzle = generateCrossword('7K2', 9, 'easy', CLUE_BANKS.pt);
    expect(puzzleCode(puzzle.id)).toBe('CR-9PT-E-7K2');
    expect(parseCrosswordSize(parsePuzzleCode('CR-9PT-E-7K2').size)).toEqual({ size: 9, language: 'pt' });
    expect(crosswordSizeToken(13, 'es')).toBe('13ES');
    // Any pack language names a crossword, Italian too, not only the bundled five (#1053).
    expect(parseCrosswordSize('13IT')).toEqual({ size: 13, language: 'it' });
    expect(parseCrosswordSize('9EPO')).toEqual({ size: 9, language: 'epo' });
    for (const size of ['13', '130EN', '13E', '13ABCD', 'EN13']) expect(() => parseCrosswordSize(size)).toThrow('not a crossword size');
  });

  test('a code gives the same puzzle again, and a code of another game or language is refused', () => {
    const puzzle = generateCrossword('7K2', 9, 'easy', CLUE_BANKS.pt);
    expect(crosswordFromCode('cr-9pt-e-7k2', CLUE_BANKS)).toEqual(puzzle);
    expect(() => crosswordFromCode('CW-9PT-E-7K2', CLUE_BANKS)).toThrow('not a crossword code');
    expect(() => crosswordFromCode('CR-9PT-E-7K2', { en: CLUE_BANKS.en })).toThrow('needs the pt clue bank');
  });

  test('the answers are every letter but the givens, and each slot start is numbered', () => {
    const puzzle = generateCrossword('7K2', 9, 'easy', CLUE_BANKS.pt);
    const answers = crosswordAnswers(puzzle);
    expect(answers.size + puzzle.givens.length).toBe(puzzle.letters.filter(letter => letter !== null).length);
    for (const cell of puzzle.givens) expect(answers.has(cell)).toBe(false);
    expect([...crosswordNumbered(puzzle)].sort((a, b) => a - b)).toEqual([...new Set(puzzle.slots.map(slot => slot.cells[0]))].sort((a, b) => a - b));
  });

  test.each([
    [4, 'easy', 'side is 5 to 13'],
    [14, 'easy', 'side is 5 to 13'],
    [9, 'expert', 'offers easy, medium, hard'],
  ] as const)('a side of %i at %s is refused: %s', (size, band, why) => {
    expect(() => generateCrossword('S', size, band, bank)).toThrow(why);
  });

  test('an answer outside the grid letters is refused', () => {
    expect(() => generateCrossword('S', 5, 'easy', { language: 'en', entries: [{ answer: 'CAFÉ', clue: 'x' }] })).toThrow('grid letters');
  });
});

describe('countCrosswordSolutions', () => {
  // Two answers of one length printed with the same clue: the grid alone cannot tell them apart.
  const bank: CrosswordClueBank = {
    language: 'en',
    entries: [
      { answer: 'CAT', clue: 'Pet' },
      { answer: 'DOG', clue: 'Pet' },
      { answer: 'COW', clue: 'Farm animal' },
    ],
  };
  const lone = { size: 5, letters: ['C', 'A', 'T', ...new Array<null>(22).fill(null)], givens: [], slots: [{ number: 1, direction: 'across' as const, answer: 'CAT', clue: 'Pet', cells: [0, 1, 2] }] };

  test('a clue with two answers of the slot’s length gives two solutions', () => {
    expect(countCrosswordSolutions(lone, bank)).toBe(2);
  });

  test('a given letter settles it', () => {
    expect(countCrosswordSolutions({ ...lone, givens: [1] }, bank)).toBe(1);
  });

  test('a crossing settles it: only CAT shares its C with COW', () => {
    const letters = new Array<string | null>(25).fill(null);
    ['C', 'A', 'T'].forEach((ch, i) => (letters[i] = ch));
    letters[5] = 'O';
    letters[10] = 'W';
    const crossed = {
      ...lone,
      letters,
      slots: [...lone.slots, { number: 1, direction: 'down' as const, answer: 'COW', clue: 'Farm animal', cells: [0, 5, 10] }],
    };
    expect(countCrosswordSolutions(crossed, bank)).toBe(1);
  });
});

describe('checkCrossword', () => {
  type Tag = { cell: number; letter: string };
  const puzzle = generateCrossword('C1', 7, 'medium', CLUE_BANKS.fr);
  const layout = layoutPage({ orientation: 'portrait', hand: 'right', cellMm: 10, lattice: 'square', columns: 7, rows: 7 });

  /** One short stroke in the middle of the cell, standing for the letter written there. */
  const written = (grid: Grid, cell: number, letter: string): InkStroke<Tag> => {
    const [x, y] = cellCenter(grid, cell % 7, Math.floor(cell / 7));
    return { points: [{ x: x - 10, y }, { x: x + 10, y: y + 10 }], element: { cell, letter } };
  };
  /** Reads each written letter back, spaced, as the tablet's recogniser answers a row. */
  const recognize = async (elements: Tag[]): Promise<ReadText> => ({ ok: true, text: elements.map(tag => tag.letter).join(' ') });

  test('a page solved with one wrong entry gets exactly that entry marked', async () => {
    const open = puzzle.letters.flatMap((letter, cell) => (letter !== null && !puzzle.givens.includes(cell) ? [cell] : []));
    const wrongCell = open[3];
    const strokes = open.map(cell => written(layout.grid, cell, cell === wrongCell ? (puzzle.letters[cell] === 'Z' ? 'Y' : 'Z') : (puzzle.letters[cell] as string)));
    const result = await checkCrossword(puzzle, layout.grid, strokes, recognize);
    expect(result.wrong).toEqual([wrongCell]);
    expect(result.right).toHaveLength(open.length - 1);
    expect(result.unread).toEqual([]);
  });

  test('an accent the player writes is folded into the grid letter, and givens are never read', async () => {
    const open = puzzle.letters.flatMap((letter, cell) => (letter !== null && !puzzle.givens.includes(cell) ? [cell] : []));
    const accented: Record<string, string> = { E: 'É', A: 'À', U: 'Ù' };
    const strokes = open.map(cell => written(layout.grid, cell, accented[puzzle.letters[cell] as string] ?? (puzzle.letters[cell] as string)));
    const result = await checkCrossword(puzzle, layout.grid, strokes, recognize);
    expect(result.wrong).toEqual([]);
    expect(result.right.some(cell => puzzle.givens.includes(cell))).toBe(false);
  });
});

describe('pageText', () => {
  test.each([
    ['Épouse du roi', 'Épouse du roi'],
    ['Macht den Kaffee süß', 'Macht den Kaffee süß'],
    ['Niño', 'Niño'],
  ])('%s is drawn as %s', (text, drawn) => {
    expect(pageText(text)).toBe(drawn);
  });

  test('foldAccents drops accents and writes ß as ss (the grid letters of a word)', () => {
    expect(foldAccents('Épouse süß')).toBe('Epouse suss');
  });
});
