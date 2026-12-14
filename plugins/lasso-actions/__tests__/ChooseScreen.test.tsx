/**
 * «Choose picture»'s screen (#156): the word and its tabs, the status line while it searches, the
 * tiles once listed, a tap on one inserts it, and the other tab runs that mode's own list.
 */
import React from 'react';
import {StyleSheet, ViewStyle} from 'react-native';
import renderer, {
  act,
  ReactTestInstance,
  ReactTestRenderer,
} from 'react-test-renderer';
import type {SearchResult} from '@ink-tools/picture-search';
import {catchBackKey} from '@ink-tools/ui-kit/backKeyTest';
import {ChooseScreen} from '../src/ui/ChooseScreen';
import * as choose from '../src/choose';

jest.mock('../src/choose', () => ({
  ...jest.requireActual('../src/choose'),
  chooseResults: jest.fn(),
  insertChosen: jest.fn(),
  closeChoose: jest.fn(),
  tileStrokes: jest.fn(async () => null),
}));

const chooseResults = choose.chooseResults as jest.Mock;
const insertChosen = choose.insertChosen as jest.Mock;
const closeChoose = choose.closeChoose as jest.Mock;
const tileStrokes = choose.tileStrokes as jest.Mock;
const choice = {word: 'apple', place: null};

function tile(id: string) {
  return {
    result: {id, title: id, source: 'commons'} as SearchResult,
    uri: `file:///${id}.png`,
    contour: false,
  };
}

async function open(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<ChooseScreen choice={choice} />);
  });
  return tree;
}

/** The pager's button that turns to `label`'s page. */
const turn = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  );

const shownIds = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.endsWith(', from commons') &&
        typeof node.type === 'string',
    )
    .map(node => node.props.accessibilityLabel.split(',')[0]);

const texts = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(node => typeof node.props.children === 'string')
    .map(node => node.props.children);

beforeEach(() => jest.clearAllMocks());

test('the tiles of the photo list, open first, then a tap inserts that tile (#754)', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a'), tile('b')], text: null});
  insertChosen.mockResolvedValue({ok: true, value: '/p.png'});
  const tree = await open();
  expect(texts(tree)).toContain('Images for «apple»');
  expect(chooseResults.mock.calls[0][0].kind).toBe('photo');
  // A tile never fades in: each fade step is a refresh on e-ink (brief 8.4).
  const pictures = tree.root.findAll(
    node => node.props.resizeMode === 'contain' && node.props.source,
  );
  expect(pictures.length).toBeGreaterThan(0);
  for (const picture of pictures) {
    expect(picture.props.fadeDuration).toBe(0);
  }
  const tiles = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === 'b, from commons' && node.props.onPress,
  );
  await act(async () => {
    tiles[0].props.onPress();
  });
  expect(insertChosen.mock.calls[0][1].result.id).toBe('b');
});

test('the Illustrations tab runs the illustration list and says when it is empty', async () => {
  chooseResults.mockResolvedValue({
    tiles: [],
    text: 'No picture found for «apple».',
  });
  const tree = await open();
  const illustrations = tree.root.find(
    node => node.props.label === 'Illustrations' && node.props.onPress,
  );
  await act(async () => {
    illustrations.props.onPress();
  });
  expect(chooseResults.mock.calls[1][0].kind).toBe('illustration');
  expect(texts(tree)).toContain('No picture found for «apple».');
});

test('a failed insert shows its sentence and keeps the tiles', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  insertChosen.mockResolvedValue({
    ok: false,
    text: 'the image could not be saved.',
  });
  const tree = await open();
  const [first] = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === 'a, from commons' && node.props.onPress,
  );
  await act(async () => {
    first.props.onPress();
  });
  expect(texts(tree)).toContain('the image could not be saved.');
});

test('the title bar\'s Close leaves, and is gone while an insert runs (#256)', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  let inserted!: (answer: {ok: boolean; text: string}) => void;
  insertChosen.mockReturnValue(
    new Promise(resolve => {
      inserted = resolve;
    }),
  );
  const tree = await open();
  const closeOf = () =>
    tree.root.findAll(
      node => node.props.accessibilityLabel === 'Close' && typeof node.props.onPress === 'function',
    );
  expect(closeOf()).not.toEqual([]);
  const [first] = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === 'a, from commons' && node.props.onPress,
  );
  await act(async () => {
    first.props.onPress();
  });
  expect(closeOf()).toEqual([]);
  await act(async () => {
    inserted({ok: false, text: 'the image could not be saved.'});
  });
  await act(async () => closeOf()[0].props.onPress());
  expect(closeChoose).toHaveBeenCalledTimes(1);
});

test('Back leaves as «Close» does, and does nothing while an insert runs (#204)', async () => {
  const back = catchBackKey();
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  let inserted!: (answer: {ok: boolean; text: string}) => void;
  insertChosen.mockReturnValue(
    new Promise(resolve => {
      inserted = resolve;
    }),
  );
  const tree = await open();
  const [first] = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === 'a, from commons' && node.props.onPress,
  );
  await act(async () => {
    first.props.onPress();
  });
  expect(back.press()).toBe(true);
  expect(closeChoose).not.toHaveBeenCalled();
  await act(async () => {
    inserted({ok: false, text: 'the image could not be saved.'});
  });
  expect(back.press()).toBe(true);
  expect(closeChoose).toHaveBeenCalledTimes(1);
  back.restore();
});

describe('the grid leaves the pager clear of every tile (#169)', () => {
  const styleOf = (node: {props: {style?: unknown}}) =>
    (StyleSheet.flatten(node.props.style as ViewStyle) ?? {}) as ViewStyle;

  test('three rows share the grid height; a tile has no size of its own to overflow it', async () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(tile);
    chooseResults.mockResolvedValue({tiles: six, text: null});
    const tree = await open();
    const host = (node: ReactTestInstance) => typeof node.type === 'string';
    const grid = tree.root.find(
      node => host(node) && node.props.testID === 'grid',
    );
    expect(styleOf(grid)).toMatchObject({flex: 1});
    const rows = grid.findAll(
      node => host(node) && styleOf(node).flexDirection === 'row',
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(styleOf(row)).toMatchObject({flex: 1, flexDirection: 'row'});
    }
    const tiles = grid.findAll(
      node => host(node) && node.props.accessibilityRole === 'button',
    );
    expect(tiles).toHaveLength(6);
    for (const each of tiles) {
      const style = styleOf(each);
      expect(style.flex).toBe(1);
      expect(style).not.toHaveProperty('aspectRatio');
      expect(style).not.toHaveProperty('width');
      expect(style).not.toHaveProperty('height');
    }
    // The pager is outside the grid, after it in the screen's column.
    expect(turn(tree, 'Next Page')).toBeDefined();
    expect(
      grid.findAll(node => node.props.accessibilityLabel === 'Next Page'),
    ).toEqual([]);
  });
});

test("the tiles take the Button's disabled look while an insert runs (#233)", async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  insertChosen.mockReturnValue(new Promise(() => {}));
  const tree = await open();
  const theTile = () =>
    tree.root.find(
      node =>
        node.props.accessibilityLabel === 'a, from commons' &&
        node.props.onPress,
    );
  const look = () => StyleSheet.flatten(theTile().props.style) as ViewStyle;
  expect(look().borderStyle).toBeUndefined();
  await act(async () => {
    theTile().props.onPress();
  });
  expect(theTile().props.disabled).toBe(true);
  expect(look().borderStyle).toBe('dashed');
});

test('the search field starts with the word; a submit searches the edited words (#673)', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  const tree = await open();
  const field = () =>
    tree.root.find(
      node =>
        node.props.accessibilityLabel === 'Search images' &&
        typeof node.props.onChangeText === 'function' &&
        typeof node.props.onSubmitEditing === 'function',
    );
  expect(field().props.value).toBe('apple');
  expect(chooseResults.mock.calls[0][1]).toBe('apple');
  await act(async () => field().props.onChangeText('  green apple '));
  // Typing alone searches nothing; the submit does.
  expect(chooseResults).toHaveBeenCalledTimes(1);
  await act(async () => field().props.onSubmitEditing());
  expect(chooseResults).toHaveBeenCalledTimes(2);
  expect(chooseResults.mock.calls[1][1]).toBe('green apple');
  expect(texts(tree)).toContain('Images for «green apple»');
  // An empty field searches nothing.
  await act(async () => field().props.onChangeText(' '));
  await act(async () => field().props.onSubmitEditing());
  expect(chooseResults).toHaveBeenCalledTimes(2);
});

test('the pager starts at 1 / N, turns both ways and never wraps (#673)', async () => {
  const thirteen = Array.from({length: 13}, (_, i) => tile(`t${i}`));
  chooseResults.mockResolvedValue({tiles: thirteen, text: null});
  const tree = await open();
  const pageLine = () =>
    tree.root.find(node => node.props.testID === 'current-page').props
      .children;
  expect(pageLine()).toBe(1);
  expect(
    tree.root.findAll(node => node.props.accessibilityLabel === 'Page 1 of 3'),
  ).not.toEqual([]);
  expect(shownIds(tree)).toEqual(['t0', 't1', 't2', 't3', 't4', 't5']);
  expect(turn(tree, 'Previous Page').props.disabled).toBe(true);
  expect(turn(tree, 'Next Page').props.disabled).toBe(false);
  await act(async () => turn(tree, 'Next Page').props.onPress());
  await act(async () => turn(tree, 'Next Page').props.onPress());
  expect(pageLine()).toBe(3);
  expect(shownIds(tree)).toEqual(['t12']);
  expect(turn(tree, 'Next Page').props.disabled).toBe(true);
  expect(turn(tree, 'Previous Page').props.disabled).toBe(false);
  await act(async () => turn(tree, 'Previous Page').props.onPress());
  expect(pageLine()).toBe(2);
  expect(shownIds(tree)[0]).toBe('t6');
});

test('one page of tiles shows no pager', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  const tree = await open();
  expect(
    tree.root.findAll(node => node.props.testID === 'current-page'),
  ).toEqual([]);
});

test('the Search button runs the edited words without the keyboard submit (#673)', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  const tree = await open();
  const field = tree.root.find(
    node =>
      node.props.accessibilityLabel === 'Search images' &&
      typeof node.props.onChangeText === 'function',
  );
  await act(async () => field.props.onChangeText('pear'));
  const button = tree.root.find(
    node =>
      node.props.accessibilityLabel === 'Search' &&
      typeof node.props.onPress === 'function',
  );
  await act(async () => button.props.onPress());
  expect(chooseResults.mock.calls[1][1]).toBe('pear');
});

test('the pager, the field, its button and the tabs are off while an insert runs (#673)', async () => {
  const thirteen = Array.from({length: 13}, (_, i) => tile(`t${i}`));
  chooseResults.mockResolvedValue({tiles: thirteen, text: null});
  insertChosen.mockReturnValue(new Promise(() => {}));
  const tree = await open();
  await act(async () => {
    tree.root
      .find(
        node =>
          node.props.accessibilityLabel === 't0, from commons' &&
          node.props.onPress,
      )
      .props.onPress();
  });
  expect(turn(tree, 'Next Page').props.disabled).toBe(true);
  expect(turn(tree, 'Last Page').props.disabled).toBe(true);
  expect(
    tree.root.find(
      node =>
        node.props.accessibilityLabel === 'Search images' &&
        typeof node.props.onChangeText === 'function',
    ).props.editable,
  ).toBe(false);
  expect(turn(tree, 'Search').props.disabled).toBe(true);
  expect(
    tree.root.findAll(
      node => node.props.accessibilityRole === 'tab' && node.props.disabled === true,
    ),
  ).not.toEqual([]);
});

test('the modes are tabs, Photos first and open first (#673, #754)', async () => {
  chooseResults.mockResolvedValue({tiles: [], text: null});
  const tree = await open();
  const tabs = tree.root.findAll(
    node => typeof node.type === 'string' && node.props.accessibilityRole === 'tab',
  );
  expect(tabs.map(node => node.props.accessibilityLabel)).toEqual(['Photos', 'Illustrations']);
  expect(tabs.map(node => node.props.accessibilityState.selected)).toEqual([true, false]);
});

test('an Illustrations tile is drawn from its sticker strokes, a Photos tile stays the picture (#847)', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a')], text: null});
  tileStrokes.mockImplementation(async (mode: {sticker: boolean}) => (mode.sticker ? [[{x: 0, y: 0}, {x: 4, y: 3}]] : null));
  const tree = await open();
  expect(tree.root.findAllByProps({testID: 'stroke-tile'})).toHaveLength(0);
  await act(async () => {
    tree.root.find(node => node.props.label === 'Illustrations' && node.props.onPress).props.onPress();
  });
  expect(tree.root.findAllByProps({testID: 'stroke-tile'}).filter(n => typeof n.type === 'string')).toHaveLength(1);
});

test('sticker tiles stay paper until the whole page is traced, then show their strokes at once (#847 audit)', async () => {
  chooseResults.mockResolvedValue({tiles: [tile('a'), tile('b')], text: null});
  let finish!: () => void;
  const gate = new Promise<void>(resolve => {
    finish = resolve;
  });
  tileStrokes.mockImplementation(async (mode: {sticker: boolean}, t: {result: {id: string}}) => {
    if (t.result.id === 'b') {
      await gate;
    }
    return mode.sticker ? [[{x: 0, y: 0}, {x: 4, y: 3}]] : null;
  });
  const tree = await open();
  await act(async () => {
    tree.root.find(node => node.props.label === 'Illustrations' && node.props.onPress).props.onPress();
  });
  const hosts = (id: string) => tree.root.findAllByProps({testID: id}).filter(n => typeof n.type === 'string');
  expect(hosts('tracing-tile')).toHaveLength(2);
  expect(hosts('stroke-tile')).toHaveLength(0);
  await act(async () => {
    finish();
  });
  expect(hosts('tracing-tile')).toHaveLength(0);
  expect(hosts('stroke-tile')).toHaveLength(2);
});
