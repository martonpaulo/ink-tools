/** The band and the problem views name the plugin that speaks (#879, D210, D211 A), with no symbol (owner, 2026-12-31). */
import React from 'react';
import {Dimensions, StyleSheet, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {ErrorView} from '../src/ProblemView';
import {metrics} from '../src/metrics';
import {TitleBar} from '../src/TitleBar';
import {setPluginName} from '../src/toast';

const MANTA = {width: 1024, height: 1365};
const NOMAD = {width: 749, height: 998};
const on = (size: {width: number; height: number}) =>
  jest.spyOn(Dimensions, 'get').mockReturnValue({...size, scale: 1.875, fontScale: 1});
const render = (element: React.JSX.Element): ReactTestRenderer => {
  const made: ReactTestRenderer[] = [];
  act(() => {
    made.push(renderer.create(element));
  });
  return made[0];
};
const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => String(node.props.children));
/** Every view the bar draws, by its style, with its words and what the screen reader hears left out. */
const drawn = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => typeof node.type === 'string' && String(node.type) !== 'Text').map(node => StyleSheet.flatten(node.props.style));
const spoken = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => node.props.accessibilityLabel !== undefined).map(node => String(node.props.accessibilityLabel));
const band = (tree: ReactTestRenderer) => tree.root.findAll(node => node.props.testID === 'band-name' && typeof node.type === 'string');
const startOf = (tree: ReactTestRenderer) => StyleSheet.flatten(band(tree)[0].props.style).marginLeft;

beforeEach(() => setPluginName('Puzzles'));
afterEach(() => {
  setPluginName(undefined);
  jest.restoreAllMocks();
});

describe('TitleBar name', () => {
  it('shows the plugin name after the ×, and keeps the title', () => {
    on(MANTA);
    const tree = render(<TitleBar title="Sudoku" onClose={jest.fn()} />);
    expect(texts(tree)).toEqual(['Puzzles', 'Sudoku']);
    expect(tree.root.findByProps({accessibilityRole: 'header'}).props.children).toBe('Sudoku');
  });

  it.each([
    ['one level', undefined],
    ['the Settings band', 'Puzzles'],
  ])('draws nothing beside the name but the ×, and never says «Ink Tools»: %s', (_, paneTitle) => {
    on(MANTA);
    const named = render(<TitleBar title="Sudoku" paneTitle={paneTitle} onClose={jest.fn()} />);
    expect(band(named)).toHaveLength(1);
    // The same bar with its name in the title, or no pane name to draw, has the same views: a mark would add one.
    setPluginName(undefined);
    const plain = render(<TitleBar title="Sudoku" paneTitle={paneTitle === undefined ? undefined : ''} onClose={jest.fn()} />);
    expect(drawn(named)).toHaveLength(drawn(plain).length);
    // The band, its level and two slots, the × (its target, its box, its two strokes), and the pane over the left list.
    expect(drawn(named)).toHaveLength(paneTitle === undefined ? 8 : 9);
    expect([...texts(named), ...spoken(named)].join()).not.toContain('Ink Tools');
  });

  it('starts the name where the native pane title starts, in both bands', () => {
    on(MANTA);
    const closeEnd = Math.max(0, metrics.closeCentre - metrics.touchTarget / 2) + metrics.touchTarget;
    expect(closeEnd + Number(startOf(render(<TitleBar title="Sudoku" onClose={jest.fn()} />)))).toBe(metrics.paneTitleStart);
    expect(closeEnd + Number(startOf(render(<TitleBar title="Page" paneTitle="Puzzles" onClose={jest.fn()} />)))).toBe(metrics.paneTitleStart);
  });

  it('keeps the side margin before the name after Cancel, and where the bar has no way out', () => {
    on(MANTA);
    expect(startOf(render(<TitleBar title="Sudoku" cancel={{label: 'Cancel', onPress: jest.fn()}} />))).toBe(metrics.sideMargin);
    expect(startOf(render(<TitleBar title="Sudoku" />))).toBe(metrics.sideMargin);
  });

  it('writes the title alone on a narrow window, so the name never comes and goes between pages', () => {
    on(NOMAD);
    expect(texts(render(<TitleBar title="Sudoku" onClose={jest.fn()} />))).toEqual(['Sudoku']);
  });

  it('never says the name twice when the title says it', () => {
    on(MANTA);
    expect(texts(render(<TitleBar title="Puzzles" onClose={jest.fn()} />))).toEqual(['Puzzles']);
  });

  it('leaves the name out where a long title needs its room, and the problem view writes it below', () => {
    on(MANTA);
    setPluginName('Lasso Actions');
    const long = 'The heading was made, but it could not be moved to the margin.';
    expect(texts(render(<TitleBar title={long} onClose={jest.fn()} />))).toEqual([long]);
    expect(texts(render(<ErrorView problem={{what: long}} onClose={jest.fn()} />))).toEqual([long, 'Lasso Actions']);
  });

  it('puts the plugin name over the left pane, where the tablet says «Settings» (D210)', () => {
    on(MANTA);
    expect(texts(render(<TitleBar title="Page" paneTitle="Puzzles" onClose={jest.fn()} />))).toEqual(['Puzzles', 'Page']);
  });
});

describe('ProblemView speaker', () => {
  it('is named by the band where the title leaves room', () => {
    on(MANTA);
    const tree = render(<ErrorView problem={{what: 'It failed.'}} onClose={jest.fn()} />);
    expect(texts(tree)).toEqual(['Puzzles', 'It failed.']);
  });

  it('is named under the band, for the screen reader too, where the band does not name it', () => {
    on(NOMAD);
    const tree = render(<ErrorView problem={{what: 'It failed.'}} onClose={jest.fn()} />);
    const speaker = tree.root.findByProps({testID: 'problem-speaker'});
    expect(speaker.props.children).toBe('Puzzles');
    expect(speaker.props.importantForAccessibility).toBeUndefined();
  });
});
