/** A word game opens on the first language of My Languages it can play; a kept one still wins (#726). */
import {pressables} from '@ink-tools/ui-kit/problemTest';
import {WORD_SEARCH} from '../src/games/wordSearch';
import {playCopy} from '../src/play/copy';
import {LANGUAGE_OPTION, languageOption, preferLanguages} from '../src/play/languages';
import {fakeKept, fakePages, mount} from '../testing/gameView';

/** Whether the language choice named `label` shows as picked. */
const picked = (tree: Awaited<ReturnType<typeof mount>>, label: string) =>
  pressables(tree.root, `${playCopy.language}: ${label}`)[0]?.props.accessibilityState?.checked;

const listed = (value: string[] | null) => async () => ({ok: true as const, value});

describe('a word game and My Languages (#726)', () => {
  test('a game never used opens on the first listed language it can play', async () => {
    const tree = await mount(WORD_SEARCH, fakePages().pages, () => {}, fakeKept(), listed(['ja-JP', 'de-DE', 'pt-BR']));
    expect(picked(tree, 'German')).toBe(true);
  });

  test('a kept language wins over the list', async () => {
    const kept = fakeKept();
    kept.file[WORD_SEARCH.id] = {[LANGUAGE_OPTION]: 'pt'};
    const tree = await mount(WORD_SEARCH, fakePages().pages, () => {}, kept, listed(['de-DE']));
    expect(picked(tree, 'Portuguese')).toBe(true);
  });

  test('no list, or a list read that fails, opens on the first playable language', async () => {
    const pages = fakePages();
    const failed = async () => ({ok: false as const, message: 'not read'});
    const tree = await mount(WORD_SEARCH, pages.pages, () => {}, fakeKept(), failed);
    expect(picked(tree, 'English')).toBe(true);
    expect(pages.lines.some(line => line.includes('My Languages was not read'))).toBe(true);
  });

  test('a list with no playable language keeps the option as it is', () => {
    const option = languageOption();
    expect(preferLanguages([option], ['ja-JP'])[0].initial).toBe(option.initial);
    expect(preferLanguages([option], [])[0].initial).toBe(option.initial);
    expect(preferLanguages([option], null)[0].initial).toBe(option.initial);
  });

  test('a language with no word list is never the one a game opens on', () => {
    const option = languageOption({en: {alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'}} as never);
    expect(preferLanguages([option], ['de-DE', 'en-US'])[0].initial).toBe('en');
  });
});
