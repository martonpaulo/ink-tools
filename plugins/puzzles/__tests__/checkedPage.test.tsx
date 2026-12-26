/** The «Check» result shows the puzzle area, larger, and a solved page's success line (#819). */
import {StyleSheet} from 'react-native';
import {TopMediaFrame} from '@ink-tools/ui-kit';
import {shownTexts} from '@ink-tools/ui-kit/problemTest';
import {drawNonogramPage, generateNonogram, layoutNonogramPage, puzzleArea, puzzleCode} from '@ink-tools/puzzle-core';
import {NONOGRAM, nonogramCopy} from '../src/games/nonogram';
import {playCopy} from '../src/play/copy';
import {fakePages, HERE, mount, press, SEED} from '../testing/gameView';

const PUZZLE = generateNonogram(SEED, {width: 5, height: 5}, 'easy');
const CODE = puzzleCode(PUZZLE.id);

test('«Check» shows the puzzle area of the page, not the whole page', async () => {
  const tree = await mount(NONOGRAM, fakePages({code: CODE}).pages);
  await press(tree, playCopy['here.check']);
  expect(shownTexts(tree.root)).toContain(playCopy['verdict.title']);
  const [frame] = tree.root.findAllByType(TopMediaFrame);
  const {width, height} = frame.props;
  const layout = layoutNonogramPage(PUZZLE, {orientation: HERE.orientation, hand: 'right'});
  const raster = drawNonogramPage(PUZZLE, layout, {game: nonogramCopy.title, difficulty: playCopy.bands.easy, rule: nonogramCopy.rule});
  const area = puzzleArea(raster, layout);
  expect({width, height}).toEqual({width: area.width, height: area.height});
  // The picture sits at the top of its room, under the line, with no band of paper above it.
  const room = frame.findAll(node => typeof node.props.onLayout === 'function')[0];
  expect(StyleSheet.flatten(room.props.style).justifyContent ?? 'flex-start').toBe('flex-start');
  expect(width).toBeLessThan(raster.width);
  expect(height).toBeLessThan(raster.height);
});

test('a solved page says it is right, never «so far»', () => {
  expect(playCopy['verdict.solved']).not.toContain(playCopy['verdict.open']);
  expect(playCopy['verdict.solved']).not.toMatch(/nothing is wrong/i);
});

test('the Checked Page keeps the puzzle\'s actions, and its «Check» reads the page again (owner, 2026-12-10)', async () => {
  const fake = fakePages({code: CODE});
  const tree = await mount(NONOGRAM, fake.pages);
  await press(tree, playCopy['here.check']);
  expect(shownTexts(tree.root)).toEqual(expect.arrayContaining([playCopy['verdict.title'], playCopy['here.check'], playCopy['here.answer']]));
  const reads = fake.calls.filter(call => call === 'ink').length;
  await press(tree, playCopy['here.check']);
  expect(fake.calls.filter(call => call === 'ink').length).toBe(reads + 1);
  expect(shownTexts(tree.root)).toContain(playCopy['verdict.title']);
  // «Show Solution» from here shows the answer, as from the start screen.
  await press(tree, playCopy['here.answer']);
  expect(shownTexts(tree.root)).toContain(playCopy['answer.title']);
});
