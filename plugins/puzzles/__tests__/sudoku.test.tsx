/** Classic sudoku in the Puzzles view (#383): a size, a band that size offers, «Check» and «Show Solution». */
import {Image} from 'react-native';
import {act} from 'react-test-renderer';
import {MEDIA_FRAME_ID, PAGED_LIST_ID, TopMediaFrame} from '@ink-tools/ui-kit';
import {pressables, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {
  drawCellHint,
  drawCellCheck,
  drawSudokuPage,
  generateSudoku,
  nextSudokuStep,
  puzzleCode,
  sudokuExpected,
  sudokuFromCode,
  type EliminationTechnique,
  type Sudoku,
} from '@ink-tools/puzzle-core';
import {GAMES, PUZZLE_GAMES} from '../src/games';
import {JIGSAW} from '../src/games/jigsaw';
import {SUDOKU, sudokuCopy} from '../src/games/sudoku';
import {playCopy} from '../src/play/copy';
import {expectAdded, expectSolved, fakePages, HERE, mount, press, readDigits, SEED, expectSolvedView, writtenCells} from '../testing/gameView';

const PUZZLE: Sudoku = generateSudoku(SEED, 4, 'easy');
const CODE = puzzleCode(PUZZLE.id);
const SHAPE = {orientation: HERE.orientation, hand: 'right' as const};
const TEXT = {game: sudokuCopy.title, difficulty: playCopy.bands.easy, rule: sudokuCopy.rule(4)};

const OPEN = [...sudokuExpected(PUZZLE)];
const GRID = drawSudokuPage(PUZZLE, {...SHAPE, text: TEXT}).layout.grid;
const written = (change?: (cell: number, digit: string) => string) => writtenCells(GRID, OPEN, change);
const openCells = OPEN.map(([cell]) => cell);

describe('the sudoku game (#383)', () => {
  test('is in the game list, after the jigsaw sudoku', () => {
    const ids = GAMES.map(game => game.id);
    expect(ids.indexOf('sudoku')).toBe(ids.indexOf('jigsaw-sudoku') + 1);
  });

  test('opens at 9 x 9 with its four bands, and a 4 x 4 offers only Easy', async () => {
    const {pages} = fakePages();
    const tree = await mount(SUDOKU, pages);
    // Only 9 x 9 offers Expert, so its row shows that the view opened at 9 x 9.
    expect(shownTexts(tree.root)).toEqual(expect.arrayContaining([playCopy.sizeLabel(16), playCopy.bands.expert]));
    await press(tree, `${playCopy.difficulty}: ${playCopy.bands.hard}`);
    await press(tree, `${playCopy.size}: ${playCopy.sizeLabel(4)}`);
    expect(shownTexts(tree.root)).not.toContain(playCopy.bands.hard);
  });

  test('«Add Page» stays out of the scrolled choices, so the longest list never hides it', async () => {
    const tree = await mount(SUDOKU, fakePages({code: CODE}).pages);
    const [add] = pressables(tree.root, playCopy['new.add']);
    let inScroll = false;
    for (let node = add.parent; node; node = node.parent) {
      inScroll = inScroll || node.props?.testID === PAGED_LIST_ID;
    }
    expect(inScroll).toBe(false);
  });

  test('a page with no sudoku says so out of the scrolled choices, so the longest list never cuts it', async () => {
    const tree = await mount(SUDOKU, fakePages().pages);
    const list = tree.root.findByProps({testID: PAGED_LIST_ID});
    expect(shownTexts(tree.root)).toContain(playCopy['here.none'](sudokuCopy.title));
    expect(shownTexts(list)).not.toContain(playCopy['here.none'](sudokuCopy.title));
  });

  test('«Add Page» puts the chosen sudoku on a new page, the same for the same seed', async () => {
    const fake = fakePages();
    const tree = await mount(SUDOKU, fake.pages);
    await press(tree, `${playCopy.size}: ${playCopy.sizeLabel(4)}`);
    await expectAdded(tree, fake, SUDOKU, CODE, {size: '4', band: 'easy'});
  });

  test('a page with another game offers only a new one', async () => {
    const {pages} = fakePages({code: 'JS-9-E-7K2Q9X'});
    const tree = await mount(SUDOKU, pages);
    expect(shownTexts(tree.root)).toContain(playCopy['here.none'](sudokuCopy.title));
    expect(pressables(tree.root, playCopy['here.check'])).toHaveLength(0);
  });

  test('«Check» circles the one wrong entry, names an unread one, and a page filled right is solved', async () => {
    expect(sudokuFromCode(CODE).solution).toEqual(PUZZLE.solution);
    const [wrong, unread] = openCells;
    const marked = written((cell, value) => (cell === wrong ? String((Number(value) % 4) + 1) : cell === unread ? 'x' : value));
    const first = fakePages({code: CODE, ink: marked, read: readDigits});
    const tree = await mount(SUDOKU, first.pages);
    await press(tree, playCopy['here.check']);
    expect(shownTexts(tree.root)).toContain(`${playCopy['verdict.wrong'](1)} ${playCopy['verdict.unread'](1)}`);
    await expectSolved(SUDOKU, CODE, written());
  });

  test('«Show Solution» writes nothing to the note', async () => {
    const {pages, calls} = fakePages({code: CODE});
    const tree = await mount(SUDOKU, pages);
    await press(tree, playCopy['here.answer']);
    expect(shownTexts(tree.root)).toContain(playCopy['answer.note']);
    expect(calls).toEqual(['clear', 'here', 'codeOf', 'copyOf', 'here', 'codeOf']);
  });

  // Photo 57: the Solution picture stood at the start edge, since a flexed image with an aspectRatio is
  // sized to its height. ui-kit's MediaFrame sizes it from its own box, centred on both axes (#576).
  test('the Solution picture is shown in a MediaFrame, fitted at the page\'s proportions (#576)', async () => {
    const {pages} = fakePages({code: CODE});
    const tree = await mount(SUDOKU, pages);
    await press(tree, playCopy['here.answer']);
    // The room under the line first, where the picture sits at the top (#819), then its own frame.
    const room = tree.root.findByType(TopMediaFrame).findAll(node => typeof node.props.onLayout === 'function')[0];
    act(() => room.props.onLayout({nativeEvent: {layout: {width: 1000, height: 1000}}}));
    const frame = tree.root.findByProps({testID: MEDIA_FRAME_ID});
    act(() => frame.props.onLayout({nativeEvent: {layout: {width: 750, height: 1000}}}));
    const picture = tree.root.findByType(Image);
    expect(picture.props.resizeMode).toBe('contain');
    expect(picture.props.style).toEqual({width: 750, height: 1000});
  });

  describe('«Hint» (#661)', () => {
    // A 9 x 9 with a third of its open cells written right: the next step is past the first singles.
    const hard = generateSudoku(SEED, 9, 'hard');
    const hardCode = puzzleCode(hard.id);
    const hardGrid = drawSudokuPage(hard, {...SHAPE, text: {...TEXT, rule: sudokuCopy.rule(9)}}).layout.grid;
    const hardOpen = [...sudokuExpected(hard)];
    const filled = hardOpen.slice(0, Math.floor(hardOpen.length / 3));

    test('names the cell and technique the step solver gives, and the note keeps its bytes', async () => {
      const values = hard.givens.slice();
      for (const [cell, value] of filled) {values[cell] = Number(value);}
      const step = nextSudokuStep(hard.shape, values);
      const placed = step?.placements[0];
      expect(placed).toBeDefined();
      const fake = fakePages({code: hardCode, ink: writtenCells(hardGrid, filled), read: readDigits});
      const tree = await mount(SUDOKU, fake.pages);
      await press(tree, playCopy['here.hint']);
      expect(shownTexts(tree.root)).toContain(sudokuCopy.placed(placed?.value ?? 0, step?.unit));
      // It only reads: nothing is inserted or written, so the note keeps its bytes.
      expect(fake.inserted).toEqual([]);
      expect(new Set(fake.calls)).toEqual(new Set(['clear', 'here', 'codeOf', 'copyOf', 'ink', 'read']));
      // The picture is the page with the ink and one ring, around the step's cell, and no answer drawn.
      const puzzle = SUDOKU.open?.(hardCode, SHAPE);
      const found = await puzzle?.hint?.(writtenCells(hardGrid, filled), async elements => readDigits(elements));
      const ringed = drawCellCheck(drawSudokuPage(hard, {...SHAPE, text: {...TEXT, difficulty: playCopy.bands.hard, rule: sudokuCopy.rule(9)}}).raster, hardGrid, writtenCells(hardGrid, filled), [placed?.cell ?? -1]);
      // Compared as bytes: a page's pixels are millions, too many for a deep equality.
      expect(found?.kind).toBe('note');
      expect(found?.kind === 'note' && Buffer.from(found.picture.pixels).equals(Buffer.from(ringed.pixels))).toBe(true);
    });

    test('a step that rules a value out frames the technique\'s cells, circles the target and names the unit (#661)', async () => {
      // The singles written one by one, until the next step only removes candidates.
      const expert = generateSudoku('G1', 9, 'expert');
      const expertCode = puzzleCode(expert.id);
      const text = {...TEXT, difficulty: playCopy.bands.expert, rule: sudokuCopy.rule(9)};
      const {raster, layout} = drawSudokuPage(expert, {...SHAPE, text});
      const values = expert.givens.slice();
      let step = nextSudokuStep(expert.shape, values);
      while (step && step.placements.length > 0) {
        for (const {cell, value} of step.placements) {values[cell] = value;}
        step = nextSudokuStep(expert.shape, values);
      }
      const target = step?.eliminations[0];
      expect(target).toBeDefined();
      expect(step?.cells?.length).toBeGreaterThan(1);
      const entries = [...sudokuExpected(expert)].filter(([cell]) => values[cell] !== 0);
      const ink = writtenCells(layout.grid, entries);
      const puzzle = SUDOKU.open?.(expertCode, SHAPE);
      const found = await puzzle?.hint?.(ink, async elements => readDigits(elements));
      const marked = drawCellHint(raster, layout.grid, ink, target?.cell ?? -1, step?.cells ?? []);
      expect(found?.kind === 'note' && Buffer.from(found.picture.pixels).equals(Buffer.from(marked.pixels))).toBe(true);
      // The cells are framed, not only the target ringed: the picture differs from the target's ring alone.
      const ringOnly = drawCellCheck(raster, layout.grid, ink, [target?.cell ?? -1]);
      expect(Buffer.from(marked.pixels).equals(Buffer.from(ringOnly.pixels))).toBe(false);
      const line = sudokuCopy.ruledOut(step?.technique as EliminationTechnique, target?.value ?? 0, step?.unit);
      expect(found?.kind === 'note' && found.note).toBe(line);
      if (step?.unit) {expect(line).toContain(step.unit);}
    });

    test('with a wrong entry, says so first and gives no step', async () => {
      const [wrong] = openCells;
      const fake = fakePages({code: CODE, ink: written((cell, value) => (cell === wrong ? String((Number(value) % 4) + 1) : value)), read: readDigits});
      const tree = await mount(SUDOKU, fake.pages);
      await press(tree, playCopy['here.hint']);
      expect(shownTexts(tree.root)).toContain(`${playCopy['verdict.wrong'](1)} ${playCopy['hint.fixFirst']}`);
      expect(fake.inserted).toEqual([]);
    });

    test('an unread entry is named first, and the line never sends the player to «Check»', async () => {
      const [unread] = openCells;
      const tree = await mount(SUDOKU, fakePages({code: CODE, ink: written((cell, value) => (cell === unread ? 'x' : value)), read: readDigits}).pages);
      await press(tree, playCopy['here.hint']);
      expect(shownTexts(tree.root)).toContain(`${playCopy['hint.unread'](1)} ${playCopy['hint.fixFirst']}`);
    });

    test('a page filled right opens the solved screen, as a solved Check does (#753)', async () => {
      const tree = await mount(SUDOKU, fakePages({code: CODE, ink: written(), read: readDigits}).pages);
      await press(tree, playCopy['here.hint']);
      expectSolvedView(tree, playCopy['hint.solved']);
    });

    test('only a game whose puzzle gives a hint shows «Hint»: Sudoku, and no other game yet', async () => {
      expect(PUZZLE_GAMES.filter(game => game.hints).map(game => game.id)).toEqual(['sudoku']);
      expect(SUDOKU.open?.(CODE, SHAPE).hint).toBeDefined();
      const sudoku = await mount(SUDOKU, fakePages({code: CODE}).pages);
      expect(pressables(sudoku.root, playCopy['here.hint']).length).toBeGreaterThan(0);
      const jigsaw = await mount(JIGSAW, fakePages({code: 'JS-9-E-7K2Q9X'}).pages);
      expect(pressables(jigsaw.root, playCopy['here.check']).length).toBeGreaterThan(0);
      expect(pressables(jigsaw.root, playCopy['here.hint'])).toHaveLength(0);
    });
  });
});
