/** The band and the problem views name Ink Tools and the plugin (#879, D209 B, D210 B, D211 A). */
import React from 'react';
import {Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {ErrorView} from '../src/ProblemView';
import {TitleBar, WORDMARK} from '../src/TitleBar';
import {setPluginName} from '../src/toast';

const render = (element: React.JSX.Element): ReactTestRenderer => {
  const made: ReactTestRenderer[] = [];
  act(() => {
    made.push(renderer.create(element));
  });
  return made[0];
};
const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => String(node.props.children));

afterEach(() => setPluginName(undefined));

describe('TitleBar identity', () => {
  it('shows the mark and the wordmark beside the ×, and keeps the title', () => {
    const tree = render(<TitleBar title="Sample" onClose={jest.fn()} />);
    expect(tree.root.findAllByProps({testID: 'ink-tools-mark'}).length).toBeGreaterThan(0);
    expect(texts(tree)).toContain(WORDMARK);
    expect(tree.root.findByProps({accessibilityRole: 'header'}).props.children).toBe('Sample');
  });

  it('keeps only the mark below the measured width', () => {
    const tree = render(<TitleBar title="Sample" onClose={jest.fn()} />);
    const band = tree.root.findByProps({testID: 'title-bar'});
    act(() => band.props.onLayout({nativeEvent: {layout: {width: 10}}}));
    expect(tree.root.findAllByProps({testID: 'ink-tools-mark'}).length).toBeGreaterThan(0);
    expect(texts(tree)).not.toContain(WORDMARK);
  });

  it('puts the wordmark in place of the pane title in the Settings band', () => {
    const tree = render(<TitleBar title="Page" paneTitle="Settings" onClose={jest.fn()} />);
    expect(texts(tree)).toContain(WORDMARK);
    expect(texts(tree)).not.toContain('Settings');
  });
});

describe('ProblemView speaker', () => {
  it('names the plugin and Ink Tools once the plugin said its name', () => {
    setPluginName('Puzzles');
    const tree = render(<ErrorView problem={{what: 'It failed.'}} onClose={jest.fn()} />);
    expect(tree.root.findByProps({testID: 'problem-speaker'}).props.children).toBe('Puzzles · Ink Tools');
  });
});
