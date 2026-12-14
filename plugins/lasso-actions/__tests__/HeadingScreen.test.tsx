/** The Headings screen (#820): the form tabs for strokes, the text box line, four levels, × and Back. */
import React from 'react';
import {Image} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {CLOSE_TEXT} from '@ink-tools/ui-kit';
import {catchBackKey} from '@ink-tools/ui-kit/backKeyTest';
import {copy} from '../src/copy';
import {iconUri} from '../src/icons';
import type {HeadingChoice} from '../src/headings/menu';
import type {HeadingForm, HeadingLevel} from '../src/headings/levels';
import {HeadingScreen} from '../src/ui/HeadingScreen';

const RECT = {left: 600, top: 400, right: 800, bottom: 460};
const STROKES: HeadingChoice = {rect: RECT, strokes: true, form: 'typed'};

async function open(choice: HeadingChoice, make = jest.fn(async () => null), close = jest.fn()) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<HeadingScreen choice={choice} make={make} close={close} />);
  });
  return {tree, make, close};
}

const texts = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => typeof node.props.children === 'string' && typeof node.type === 'string').map(node => node.props.children);
/** Each tab once: the outermost node that acts, not the host view inside it. */
const tabs = (tree: ReactTestRenderer) =>
  tree.root.findAll(
    node =>
      node.props.accessibilityRole === 'tab' &&
      typeof node.props.onPress === 'function' &&
      node.parent?.props.accessibilityRole !== 'tab',
  );
const row = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function');

test('lassoed strokes show «Typed Text» and «Ink», the saved form open, and the four levels', async () => {
  const {tree} = await open({...STROKES, form: 'ink'});
  expect(texts(tree)).toEqual(expect.arrayContaining([copy['module.headings'], copy['heading.typed'], copy['heading.ink']]));
  expect(tabs(tree).map(tab => tab.props.accessibilityState.selected)).toEqual([false, true]);
  for (const level of [1, 2, 3, 4] as HeadingLevel[]) {
    expect(row(tree, copy['button.heading'](level))).toBeTruthy();
  }
});

test('each level row shows its «H1» to «H4» icon by URI, the form the render harness loads', async () => {
  const {tree} = await open(STROKES);
  const icons = tree.root.findAll(node => node.type === Image).map(node => node.props.source);
  expect(icons).toEqual([1, 2, 3, 4].map(level => ({uri: iconUri(`heading-${level}.png`)})));
});

test('a tap on a level makes that heading in the open form', async () => {
  const {tree, make} = await open(STROKES);
  await act(async () => {
    tabs(tree)[1].props.onPress();
  });
  await act(async () => {
    row(tree, copy['button.heading'](2)).props.onPress();
  });
  expect(make).toHaveBeenCalledWith(2, 'ink' satisfies HeadingForm);
});

test('a lassoed text box shows its line in place of the tabs and is made as typed text', async () => {
  const {tree, make} = await open({rect: RECT, strokes: false, form: 'ink'});
  expect(tabs(tree)).toEqual([]);
  expect(texts(tree)).toContain(copy['heading.textBox']);
  await act(async () => {
    row(tree, copy['button.heading'](4)).props.onPress();
  });
  expect(make).toHaveBeenCalledWith(4, 'typed');
});

test('a second tap while the heading runs is ignored, and the tabs and × are off', async () => {
  let finish: () => void = () => {};
  const make = jest.fn(() => new Promise<null>(resolve => (finish = () => resolve(null))));
  const {tree, close} = await open(STROKES, make);
  await act(async () => {
    row(tree, copy['button.heading'](1)).props.onPress();
  });
  await act(async () => {
    row(tree, copy['button.heading'](3)).props.onPress();
  });
  expect(make).toHaveBeenCalledTimes(1);
  expect(tabs(tree).every(tab => tab.props.disabled)).toBe(true);
  expect(tree.root.findAll(node => node.props.accessibilityLabel === CLOSE_TEXT && typeof node.props.onPress === 'function')).toEqual([]);
  expect(close).not.toHaveBeenCalled();
  await act(async () => finish());
});

test('× and Back close the screen with no heading made', async () => {
  const back = catchBackKey();
  const {tree, make, close} = await open(STROKES);
  await act(async () => {
    tree.root.find(node => node.props.accessibilityLabel === CLOSE_TEXT && typeof node.props.onPress === 'function').props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
  await act(async () => {
    expect(back.press()).toBe(true);
  });
  expect(close).toHaveBeenCalledTimes(2);
  expect(make).not.toHaveBeenCalled();
  back.restore();
});
