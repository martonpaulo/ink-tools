/** The Restyle panel (#877): its side, the two groups opened on the selection, «Restyle» off until a change, × and Back. */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {CLOSE_TEXT} from '@ink-tools/ui-kit';
import {catchBackKey} from '@ink-tools/ui-kit/backKeyTest';
import {copy} from '../src/copy';
import {RESTYLE_TONES, RESTYLE_WIDTHS} from '../src/restyle/restyle';
import type {RestylePanel} from '../src/restyle/run';
import {RESTYLE_PANEL_ID, RestyleScreen} from '../src/ui/RestyleScreen';

const [BLACK, DARK] = RESTYLE_TONES;
const SHARED: RestylePanel = {selection: {count: 3, pens: 2, tone: BLACK, width: 400}, side: 'bottom'};

async function open(panel: RestylePanel, apply = jest.fn(async () => null), close = jest.fn()) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<RestyleScreen panel={panel} apply={apply} close={close} />);
  });
  return {tree, apply, close};
}

const texts = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => typeof node.props.children === 'string' && typeof node.type === 'string').map(node => node.props.children);
/** The outermost node named `label` that acts: by its spoken label, or a tone segment by its text. */
const pressable = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    node =>
      typeof node.props.onPress === 'function' &&
      (node.props.accessibilityLabel === label ||
        (node.props.accessibilityRole === 'tab' &&
          node.findAll(inner => inner.props.children === label && inner.props.testID !== 'label-room').length > 0)),
  )[0];
const restyleAction = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => node.props.accessibilityLabel === copy['restyle.apply'] && node.props.accessibilityState)[0];
const selected = (tree: ReactTestRenderer, label: string) => pressable(tree, label).props.accessibilityState.selected;

test('the panel stands on its side of the screen, its groups named by what they change', async () => {
  const {tree} = await open(SHARED);
  const window = tree.root.find(node => node.props.nativeID === RESTYLE_PANEL_ID).parent!;
  expect(JSON.stringify(window.props.style)).toContain('flex-end');
  expect(texts(tree)).toEqual(expect.arrayContaining([copy['module.restyle'], copy['restyle.gray'], copy['restyle.width']]));
  const top = await open({...SHARED, side: 'top'});
  expect(JSON.stringify(top.tree.root.find(node => node.props.nativeID === RESTYLE_PANEL_ID).parent!.props.style)).toContain('flex-start');
});

test('the shared gray and width open chosen, and «Restyle» stays off until a choice changes something', async () => {
  const {tree, apply} = await open(SHARED);
  expect(selected(tree, copy['restyle.tone.black'])).toBe(true);
  expect(selected(tree, copy['restyle.widthSpoken'](400))).toBe(true);
  expect(restyleAction(tree).props.accessibilityState.disabled).toBe(true);
  expect(texts(tree)).toContain(copy['restyle.unchanged']);
  await act(async () => {
    pressable(tree, copy['restyle.tone.darkGray']).props.onPress();
  });
  expect(selected(tree, copy['restyle.tone.darkGray'])).toBe(true);
  expect(texts(tree)).toContain(copy['restyle.merges'](3));
  await act(async () => {
    pressable(tree, copy['restyle.apply']).props.onPress();
  });
  expect(apply).toHaveBeenCalledWith({tone: DARK, width: 400});
});

test('strokes that differ open with no cell chosen, and each group says so', async () => {
  const {tree} = await open({selection: {count: 1, pens: 1, tone: null, width: null}, side: 'top'});
  for (const tone of ['black', 'darkGray', 'lightGray', 'white'] as const) {
    expect(selected(tree, copy[`restyle.tone.${tone}`])).toBe(false);
  }
  expect(RESTYLE_WIDTHS.some(width => selected(tree, copy['restyle.widthSpoken'](width)))).toBe(false);
  expect(texts(tree)).toEqual(expect.arrayContaining([copy['restyle.mixedGray'], copy['restyle.mixedWidth']]));
  await act(async () => {
    pressable(tree, copy['restyle.widthSpoken'](800)).props.onPress();
  });
  expect(texts(tree)).toContain(copy['restyle.keeps']);
});

test('× and Back close the panel and change nothing', async () => {
  const back = catchBackKey();
  const {tree, close, apply} = await open(SHARED);
  await act(async () => {
    pressable(tree, CLOSE_TEXT).props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
  await act(async () => {
    back.press();
  });
  expect(close).toHaveBeenCalledTimes(2);
  expect(apply).not.toHaveBeenCalled();
  back.restore();
});
