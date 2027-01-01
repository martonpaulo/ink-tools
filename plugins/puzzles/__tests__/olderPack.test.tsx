/**
 * A word page made from another word pack version (#1053): the view says «Made with an older word
 * pack» and offers no «Check» and no «Show Solution», so the page is never checked against other
 * words; a page whose code names no pack, as every page made from the bundled lists, still checks.
 */
import {pressables, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {fillInExpected, generateFillIn, generateCrossword, layoutFillInPage, puzzleCode} from '@ink-tools/puzzle-core';
import {CLUE_BANKS, WORD_LISTS} from '@ink-tools/puzzle-core/word-lists';
import {CROSSWORD} from '../src/games/crossword';
import {CODEWORD} from '../src/games/codeword';
import {FILL_IN, fillInCopy} from '../src/games/fillIn';
import {WORD_SEARCH} from '../src/games/wordSearch';
import {playCopy} from '../src/play/copy';
import {expectSolvedView, fakePages, HERE, mount, press, readDigits, SEED, writtenCells} from '../testing/gameView';

// The bundled English list as if it came from the pack of 2027-01-01, which the tablet no longer has.
const OLDER = generateFillIn(SEED, 'easy', {...WORD_LISTS.en, version: '2027-01-01'});
const OLDER_CODE = puzzleCode(OLDER.id);
const BUNDLED = generateFillIn(SEED, 'easy', WORD_LISTS.en);
const BUNDLED_CODE = puzzleCode(BUNDLED.id);

describe('a word page of an older word pack (#1053)', () => {
  test('its code names the pack version; a page of the bundled list keeps the code it always had', () => {
    expect(OLDER_CODE).toBe(`${BUNDLED_CODE}-P20270101`);
    expect(BUNDLED_CODE).toBe('FI-EN-E-7K2Q9X');
  });

  test('says it was made with an older word pack, with no «Check» and no «Show Solution»', async () => {
    const {pages, calls, lines} = fakePages({code: OLDER_CODE});
    const tree = await mount(FILL_IN, pages);
    expect(shownTexts(tree.root)).toContain(playCopy['here.olderPack']);
    expect(shownTexts(tree.root)).not.toContain(playCopy['here.none'](fillInCopy.title));
    expect(pressables(tree.root, playCopy['here.check'])).toHaveLength(0);
    expect(pressables(tree.root, playCopy['here.answer'])).toHaveLength(0);
    // A new puzzle can still be added.
    expect(pressables(tree.root, playCopy['new.add'])).not.toHaveLength(0);
    expect(lines.some(line => line.includes('was made with an older word pack'))).toBe(true);
    expect(calls).not.toContain('copyOf');
  });

  test('a crossword made from a pack carries its version too', () => {
    const crossword = generateCrossword(SEED, 9, 'easy', {...CLUE_BANKS.en, version: '2027-01-01'});
    expect(puzzleCode(crossword.id)).toBe('CR-9EN-E-7K2Q9X-P20270101');
  });

  test.each([
    ['FI-EN-E-7K2Q9X', FILL_IN],
    ['CR-9EN-E-7K2Q9X', CROSSWORD],
    ['CW-13EN-E-7K2Q9X', CODEWORD],
    ['WS-12EN-E-7K2Q9X', WORD_SEARCH],
  ])('%s with a pack part reads as an older pack, and with none as the bundled list', (code, game) => {
    expect(game.older?.(`${code}-P20270101`)).toBe(true);
    expect(game.older?.(code)).toBe(false);
  });

  test('a page of the bundled list, with no pack in its code, still checks', async () => {
    const grid = layoutFillInPage(BUNDLED, {orientation: HERE.orientation, hand: 'right'}, fillInCopy.heading).page.grid;
    const tree = await mount(FILL_IN, fakePages({code: BUNDLED_CODE, ink: writtenCells(grid, [...fillInExpected(BUNDLED)]), read: readDigits}).pages);
    expect(shownTexts(tree.root)).not.toContain(playCopy['here.olderPack']);
    await press(tree, playCopy['here.check']);
    expectSolvedView(tree);
  });
});
