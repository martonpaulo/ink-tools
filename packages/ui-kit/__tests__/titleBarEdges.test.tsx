/** The title bar runs from edge to edge at the top, as NOTE's native band does (#309). */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {metrics, shared, TitleBar} from '../src';
import {BackMark} from '../src/marks';
import {BAR_ACTION_ID, BAR_CANCEL_ID, TITLE_BAR_ID} from '../src/TitleBar';
import {CLOSE_TEXT} from '../src/problem';
import {barBreaks, breaksOf, Box, Measured, missingBarBreaks} from '../renders/rules';

const SCREEN: Box = {left: 0, top: 0, right: 1024, bottom: 1365};
const pad = metrics.screenPadding;
const FULL: Box = {...SCREEN, bottom: metrics.titleBarHeight};
const INSET: Box = {
  left: pad,
  top: pad,
  right: SCREEN.right - pad,
  bottom: pad + metrics.titleBarHeight,
};
const bar = (box: Box) => ({name: 'the title bar', box});

describe('barBreaks (#309)', () => {
  it('passes a bar that touches the top, left and right edges', () => {
    expect(barBreaks({screen: SCREEN, bars: [bar(FULL)]})).toEqual([]);
  });

  it("holds a docked panel's bar to the left and right edges only (#877)", () => {
    const low = {...FULL, top: 900, bottom: 900 + metrics.titleBarHeight};
    expect(barBreaks({screen: SCREEN, bars: [bar(low)]}, true)).toEqual([]);
    expect(barBreaks({screen: SCREEN, bars: [bar(low)]})).toEqual(["the title bar does not touch the screen's top edge"]);
    expect(barBreaks({screen: SCREEN, bars: [bar({...low, left: pad})]}, true)).toEqual(["the title bar does not touch the screen's left edge"]);
  });

  it('fails a bar inset by the screen padding', () => {
    expect(barBreaks({screen: SCREEN, bars: [bar(INSET)]})).toEqual([
      "the title bar does not touch the screen's top, left, right edge",
    ]);
  });

  it('holds what sits in the bar to the edges, not the padding', () => {
    const close = {
      name: 'Close',
      width: metrics.touchTarget,
      height: metrics.titleBarHeight,
      box: {left: 0, top: 0, right: metrics.touchTarget, bottom: metrics.titleBarHeight},
      bar: true,
    };
    const measured: Measured = {screen: SCREEN, targets: [close], texts: [], scrolls: [], bars: [bar(FULL)], rows: [], captions: [], radioLists: []};
    expect(breaksOf(measured, metrics)).toEqual([]);
    expect(breaksOf({...measured, targets: [{...close, bar: false}]}, metrics)).toEqual([
      '«Close» reaches into the screen padding',
    ]);
  });
});

describe('missingBarBreaks (#311)', () => {
  it('passes a full view with a title bar and fails one without', () => {
    expect(missingBarBreaks({bars: [bar(FULL)]})).toEqual([]);
    expect(missingBarBreaks({bars: []})).toEqual([
      "has no title bar: a full view opens with ui-kit's TitleBar",
    ]);
  });
});

describe('TitleBar in a screen (#309)', () => {
  it('reaches back over the screen padding on the top and both sides', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <View style={shared.screen}>
          <TitleBar title="Sample" onClose={() => {}} />
        </View>,
      );
    });
    const band = tree.root.find(node => node.type === View && node.props.testID === TITLE_BAR_ID);
    const style = StyleSheet.flatten(band.props.style);
    const screen = StyleSheet.flatten(shared.screen);
    expect(style.marginTop).toBe(-(screen.padding as number));
    expect(style.marginHorizontal).toBe(-(screen.padding as number));
  });
});

describe('TitleBar with Cancel and Done (#719)', () => {
  it('puts Cancel at the leading edge and Done at the trailing one, in slots of one width', () => {
    const pressed: string[] = [];
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <TitleBar
          title="Sample Editor"
          cancel={{label: 'Cancel', onPress: () => pressed.push('cancel')}}
          action={{label: 'Done', onPress: () => pressed.push('done')}}
        />,
      );
    });
    const cancel = tree.root.find(node => node.props.nativeID === BAR_CANCEL_ID && node.props.accessibilityRole === 'button');
    const done = tree.root.find(node => node.props.nativeID === BAR_ACTION_ID && node.props.accessibilityRole === 'button');
    expect(cancel.props.accessibilityLabel).toBe('Cancel');
    expect(StyleSheet.flatten(cancel.props.style).alignItems).toBe('flex-start');
    expect(StyleSheet.flatten(done.props.style).alignItems).toBe('flex-end');
    act(() => {
      cancel.props.onPress();
      done.props.onPress();
    });
    expect(pressed).toEqual(['cancel', 'done']);
    // The title stays centred: the slot before it and the one after it have the same width.
    const slots = tree.root.findAll(node => node.type === View && typeof StyleSheet.flatten(node.props.style)?.width === 'number' && StyleSheet.flatten(node.props.style)?.flexDirection === 'row');
    expect(slots.map(node => StyleSheet.flatten(node.props.style).width)).toEqual([expect.any(Number), StyleSheet.flatten(slots[0].props.style).width]);
    expect(StyleSheet.flatten(slots[0].props.style).width).toBeGreaterThan(0);
  });

  it('sets Done in bold beside Cancel, as the one primary, and a lone action in regular weight', () => {
    const weight = (element: React.ReactElement) => {
      let tree!: ReactTestRenderer;
      act(() => {
        tree = renderer.create(element);
      });
      const done = tree.root.find(node => node.props.nativeID === BAR_ACTION_ID && node.props.accessibilityRole === 'button');
      return StyleSheet.flatten(done.findByType(Text).props.style).fontWeight;
    };
    expect(weight(<TitleBar title="Sample Editor" cancel={{label: 'Cancel', onPress: () => {}}} action={{label: 'Done', onPress: () => {}}} />)).toBe('bold');
    expect(weight(<TitleBar title="Sample" onClose={() => {}} action={{label: 'Sync Now', onPress: () => {}}} />)).toBeUndefined();
  });

  it('draws no × beside Cancel in the two-level bar either', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<TitleBar title="Page" paneTitle="Settings" onClose={() => {}} cancel={{label: 'Cancel', onPress: () => {}}} />);
    });
    expect(tree.root.findAll(node => node.props.accessibilityLabel === CLOSE_TEXT)).toHaveLength(0);
  });

  it('draws Cancel in place of the ×, never both', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<TitleBar title="Sample Editor" onClose={() => {}} cancel={{label: 'Cancel', onPress: () => {}}} />);
    });
    expect(tree.root.findAll(node => node.props.accessibilityLabel === CLOSE_TEXT)).toHaveLength(0);
    expect(tree.root.findAll(node => node.props.nativeID === BAR_CANCEL_ID && node.props.accessibilityRole === 'button')).not.toHaveLength(0);
  });

  it('draws an off Cancel and Done in the off grey, takes no tap and says they are disabled (#672)', () => {
    let tree!: ReactTestRenderer;
    const pressed: string[] = [];
    act(() => {
      tree = renderer.create(
        <TitleBar
          title="Sample Editor"
          cancel={{label: 'Cancel', onPress: () => pressed.push('cancel'), disabled: true}}
          action={{label: 'Done', onPress: () => pressed.push('done'), disabled: true}}
        />,
      );
    });
    for (const word of ['Cancel', 'Done']) {
      const button = tree.root.find(node => node.type === View && node.props.accessibilityLabel === word);
      expect(button.props.accessibilityRole).toBe('button');
      expect(button.props.accessibilityState).toEqual({disabled: true});
      expect(button.props.onPress).toBeUndefined();
      const text = tree.root.find(node => node.type === Text && node.props.children === word);
      expect(StyleSheet.flatten(text.props.style).color).toBe(metrics.offOnInk);
    }
    expect(pressed).toEqual([]);
  });
});

describe('the back mark (#599)', () => {
  it('is not clipped by its box, so both arms end in the same angle', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<BackMark />);
    });
    const box = tree.root.findAllByType(View)[0];
    expect(StyleSheet.flatten(box.props.style).overflow).not.toBe('hidden');
  });
});
