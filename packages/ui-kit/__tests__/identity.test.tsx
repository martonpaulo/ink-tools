/** The band and the problem views name the plugin that speaks (#879, D209 B, D210, D211 A). */
import React from 'react';
import {Dimensions, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {ErrorView} from '../src/ProblemView';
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
const marks = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => node.props.testID === 'ink-tools-mark' && typeof node.type === 'string');

beforeEach(() => setPluginName('Puzzles'));
afterEach(() => {
  setPluginName(undefined);
  jest.restoreAllMocks();
});

describe('TitleBar identity', () => {
  it('shows the mark, then the plugin name, and keeps the title', () => {
    on(MANTA);
    const tree = render(<TitleBar title="Sudoku" onClose={jest.fn()} />);
    expect(marks(tree)).toHaveLength(1);
    expect(texts(tree)).toEqual(['Puzzles', 'Sudoku']);
    expect(tree.root.findByProps({accessibilityRole: 'header'}).props.children).toBe('Sudoku');
  });

  it('keeps only the mark on a narrow window', () => {
    on(NOMAD);
    const tree = render(<TitleBar title="Sudoku" onClose={jest.fn()} />);
    expect(marks(tree)).toHaveLength(1);
    expect(texts(tree)).toEqual(['Sudoku']);
  });

  it('never says the name twice when the title says it', () => {
    on(MANTA);
    expect(texts(render(<TitleBar title="Puzzles" onClose={jest.fn()} />))).toEqual(['Puzzles']);
  });

  it('leaves the name out where its room would cut a long title, and still says it to the screen reader', () => {
    on(MANTA);
    setPluginName('Lasso Actions');
    const long = 'The heading was made, but it could not be moved to the margin.';
    const tree = render(<TitleBar title={long} onClose={jest.fn()} />);
    expect(texts(tree)).toEqual([long]);
    expect(tree.root.findByProps({testID: 'title-bar-identity', accessible: true}).props.accessibilityLabel).toBe('Ink Tools, Lasso Actions');
    expect(texts(render(<ErrorView problem={{what: long}} onClose={jest.fn()} />))).toEqual([long, 'Lasso Actions']);
  });

  it('puts the mark before the plugin name over the left pane, and never writes «Ink Tools» (D210)', () => {
    on(MANTA);
    const tree = render(<TitleBar title="Page" paneTitle="Puzzles" onClose={jest.fn()} />);
    expect(marks(tree)).toHaveLength(1);
    expect(texts(tree)).toEqual(['Puzzles', 'Page']);
  });
});

describe('ProblemView speaker', () => {
  const problem = {what: 'It failed.'};
  it('is named by the band on a wide window', () => {
    on(MANTA);
    expect(texts(render(<ErrorView problem={problem} onClose={jest.fn()} />))).toEqual(expect.arrayContaining(['Puzzles', 'It failed.']));
  });

  it('is named under the band where the band shows the mark alone', () => {
    on(NOMAD);
    const tree = render(<ErrorView problem={problem} onClose={jest.fn()} />);
    expect(tree.root.findByProps({testID: 'problem-speaker'}).props.children).toBe('Puzzles');
  });
});
