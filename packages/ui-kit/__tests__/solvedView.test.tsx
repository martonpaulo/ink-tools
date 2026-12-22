/** The solved view (#753): «Solved», a large ✓ drawn as strokes, its line, the picture, and Back. */
import React from 'react';
import {StyleSheet, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {catchBackKey} from '../src/backKeyTest';
import {MediaFrame} from '../src/MediaFrame';
import {SOLVED_VIEW_ID, SolvedView} from '../src/SolvedView';
import {TitleBar} from '../src/TitleBar';

const render = (element: React.JSX.Element): ReactTestRenderer => {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = renderer.create(element);
  });
  return tree!;
};

/** Lays out the room under the line at 600 x 1000 and returns it. */
const layOut = (tree: ReactTestRenderer) => {
  const room = tree.root.find(node => typeof node.props.onLayout === 'function' && node.props.testID === undefined && typeof node.type === 'string');
  act(() => room.props.onLayout({nativeEvent: {layout: {x: 0, y: 0, width: 600, height: 1000}}}));
  return room;
};

const PICTURE = {uri: 'data:image/png;base64,', width: 3, height: 4, pictureLabel: 'The checked page'};

describe('SolvedView (#753)', () => {
  it('shows the title, the ✓ as strokes with no glyph, the line and the picture', () => {
    const tree = render(<SolvedView title="Solved" note="Nothing is wrong." {...PICTURE} onBack={jest.fn()} onClose={jest.fn()} />);
    expect(tree.root.findAllByType(TitleBar)[0].props.title).toBe('Solved');
    expect(tree.root.findAll(node => node.props.testID === SOLVED_VIEW_ID && typeof node.type === 'string')).toHaveLength(1);
    expect(tree.root.findAll(node => node.props.testID === 'solved-mark' && typeof node.type === 'string')).toHaveLength(1);
    expect(tree.root.findAllByType(Text).filter(n => n.props.testID !== 'wordmark').map(node => String(node.props.children))).toEqual(['Solved', 'Nothing is wrong.']);
    const {pictureLabel, ...picture} = PICTURE;
    // The note is read once, with the title; the picture is named as the page (#753 audit).
    expect(tree.root.findAllByType(MediaFrame)).toHaveLength(0); // nothing drawn before the room is known
    layOut(tree);
    expect(tree.root.findByType(MediaFrame).props).toMatchObject({...picture, accessibilityLabel: pictureLabel});
  });

  it('fits the page to the room under the line, at its top, in a box of the picture’s own size', () => {
    const tree = render(<SolvedView title="Solved" note="Nothing is wrong." {...PICTURE} onBack={jest.fn()} onClose={jest.fn()} />);
    const room = layOut(tree);
    // 3 x 4 in 600 x 1000: as wide as the room, 800 tall, its box at the room's top.
    expect(tree.root.findByType(MediaFrame).parent?.props.style).toEqual({width: 600, height: 800});
    expect(StyleSheet.flatten(room.props.style)).not.toHaveProperty('justifyContent');
  });

  it('goes back with the Back key, as the screen it replaces', () => {
    const back = catchBackKey();
    const [onBack, onClose] = [jest.fn(), jest.fn()];
    render(<SolvedView title="Solved" note="Nothing is wrong." {...PICTURE} onBack={onBack} onClose={onClose} />);
    expect(back.press()).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    back.restore();
  });
});
