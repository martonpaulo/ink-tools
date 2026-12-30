/** An editor's segmented tabs (#719): one row of equal segments, the open one told by state and fill. */
import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {metrics, SEGMENTED_TABS_ID, SegmentedTabs} from '../src';

// Synthetic tab names, as long as Image Editing's four.
const ITEMS = [
  {key: 'adjust', label: 'Adjust'},
  {key: 'crop', label: 'Crop & Rotate'},
  {key: 'cut', label: 'Cut Out'},
  {key: 'style', label: 'Style'},
] as const;
type Key = (typeof ITEMS)[number]['key'];

function mount(openKey: Key, onOpen: (key: Key) => void = () => {}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<SegmentedTabs items={ITEMS} openKey={openKey} onOpen={onOpen} />);
  });
  return tree;
}

/** The labels people see, not the unseen room each tab reserves (#672). */
const seen = (node: {type: unknown; props: {testID?: string}}) => node.type === Text && node.props.testID !== 'label-room';

const tabs = (tree: ReactTestRenderer) => tree.root.findAll(node => node.type === Pressable && node.props.accessibilityRole === 'tab');

describe('SegmentedTabs (#719)', () => {
  it('draws one rounded row that never wraps, its corners clipping the open fill', () => {
    const group = StyleSheet.flatten(mount('adjust').root.find(node => node.type === View && node.props.nativeID === SEGMENTED_TABS_ID).props.style);
    expect(group.flexDirection).toBe('row');
    expect(group.flexWrap).toBeUndefined();
    expect(group.overflow).toBe('hidden');
    expect(group.borderRadius).toBe(metrics.selectionRadius);
    expect(group.borderWidth).toBe(metrics.border);
  });

  it('gives every segment one equal share of the row and a line before all but the first', () => {
    const styles = tabs(mount('adjust')).map(tab => StyleSheet.flatten(tab.props.style));
    expect(styles).toHaveLength(ITEMS.length);
    styles.forEach((style, index) => {
      expect(style.flex).toBe(1);
      expect(style.flexBasis).toBe(0);
      expect(style.minHeight).toBeGreaterThanOrEqual(metrics.touchTarget);
      expect(style.borderLeftWidth).toBe(index === 0 ? undefined : metrics.border);
    });
  });

  it('marks only the open tab: selected state, black fill, white bold label', () => {
    const tree = mount('crop');
    const found = tabs(tree);
    expect(found.map(tab => tab.props.accessibilityState.selected)).toEqual([false, true, false, false]);
    expect(found.map(tab => StyleSheet.flatten(tab.props.style).backgroundColor)).toEqual([undefined, metrics.ink, undefined, undefined]);
    const labels = tree.root.findAll(seen).map(node => StyleSheet.flatten(node.props.style));
    expect(labels[1]).toMatchObject({color: metrics.paper, fontWeight: 'bold'});
    expect(labels[0].fontWeight).toBeUndefined();
    expect(labels.every(label => label.textAlign === 'center')).toBe(true);
  });

  it('turns every tab off in a pen mode: no tap, the open fill kept, the others outlined grey (#719)', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SegmentedTabs items={ITEMS} openKey="crop" onOpen={() => {}} disabled />);
    });
    const found = tabs(tree);
    expect(found.map(tab => tab.props.disabled)).toEqual([true, true, true, true]);
    expect(found.map(tab => tab.props.accessibilityState.disabled)).toEqual([true, true, true, true]);
    expect(StyleSheet.flatten(found[1].props.style).backgroundColor).toBe(metrics.ink);
    expect(found.map(tab => tab.findAll(node => node.type === View && node.props.testID === 'off-outline').length)).toEqual([1, 1, 1, 1]);
    const colours = tree.root.findAll(seen).map(node => StyleSheet.flatten(node.props.style).color);
    expect(colours).toEqual([metrics.context, metrics.paper, metrics.context, metrics.context]);
  });

  // «Crop & Rotate» takes three lines in a Nomad segment: cut at two, it ended in «…» (#774's renders).
  it('never cuts a label, seen or the room it reserves: a long one wraps and the row grows', () => {
    const lines = mount('adjust').root.findAll(node => node.type === Text).map(node => node.props.numberOfLines);
    expect(lines).toEqual(Array(ITEMS.length * 2).fill(undefined));
  });

  it('opens the pressed tab and speaks each tab by its name', () => {
    const opened: Key[] = [];
    const found = tabs(mount('adjust', key => opened.push(key)));
    // The label is the tab's own text, which the screen reader speaks.
    expect(found.map(tab => tab.find(seen).props.children)).toEqual(ITEMS.map(item => item.label));
    act(() => found[3].props.onPress());
    expect(opened).toEqual(['style']);
  });
});

test('every tab reserves its label in the open bold, unseen and unheard, so the row never moves (#672)', () => {
  for (const open of ['adjust', 'crop'] as const) {
    const rooms = mount(open).root.findAll(node => node.type === Text && node.props.testID === 'label-room');
    expect(rooms.map(room => room.props.children)).toEqual(ITEMS.map(item => item.label));
    for (const room of rooms) {
      expect(StyleSheet.flatten(room.props.style)).toMatchObject({fontWeight: 'bold', opacity: 0});
      expect(room.props.importantForAccessibility).toBe('no-hide-descendants');
    }
  }
});

test('an off tab keeps its label clear of its dashed outline, and the room wraps as the label does (#672)', () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<SegmentedTabs items={ITEMS} openKey="cut" onOpen={() => {}} disabled />);
  });
  const crop = tabs(tree)[1];
  const segmentPad = StyleSheet.flatten(crop.props.style).paddingHorizontal as number;
  const outline = StyleSheet.flatten(crop.findByProps({testID: 'off-outline'}).props.style);
  const shown = StyleSheet.flatten(crop.find(node => node.type === View && node.props.pointerEvents === 'none').props.style);
  const room = StyleSheet.flatten(crop.findByProps({testID: 'label-room'}).props.style);
  // The label starts past the outline's margin and its border, with a gap left over.
  expect(shown.paddingHorizontal).toBeGreaterThan((outline.margin as number) + metrics.border);
  // The unseen room has the same width as the label people see, so the row reserves the right lines.
  expect(segmentPad + (room.paddingHorizontal as number)).toBe(shown.paddingHorizontal);
});

test('a disabled group marks its open tab off by a dashed paper outline, never by grey alone (#287)', () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<SegmentedTabs items={ITEMS} openKey="crop" onOpen={() => {}} disabled />);
  });
  const open = tabs(tree)[1];
  const outline = StyleSheet.flatten(open.find(node => node.type === View && node.props.testID === 'off-outline').props.style);
  expect(outline).toMatchObject({borderStyle: 'dashed', borderColor: metrics.paper});
  // Enabled, no tab draws an off outline.
  act(() => {
    tree.update(<SegmentedTabs items={ITEMS} openKey="crop" onOpen={() => {}} />);
  });
  expect(tree.root.findAll(node => node.type === View && node.props.testID === 'off-outline')).toHaveLength(0);
});
