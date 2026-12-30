/** The components the sheet added (#287): the native lines, the plain field, an inline notice and an empty list. */
import React from 'react';
import {StyleSheet, Text, TextInput, View} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {Button, Divider, DIVIDER_IDS, EmptyState, metrics, Notice, RowGroup, ListRow, TextField, TEXT_FIELD_ID} from '../src';

function mount(element: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(element);
  });
  return tree;
}

const textOf = (tree: ReactTestRenderer) =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().filter(part => typeof part === 'string').join(''))
    .join(' ');

describe('Divider (#287)', () => {
  it('draws the solid line in ink at the native separator height', () => {
    const line = mount(<Divider />).root.findByProps({testID: DIVIDER_IDS.solid});
    expect(StyleSheet.flatten(line.props.style)).toMatchObject({height: metrics.separator, backgroundColor: metrics.ink});
  });

  it('draws the light line dotted, cut to the native light line height', () => {
    const line = mount(<Divider kind="light" />).root.findByProps({testID: DIVIDER_IDS.light});
    expect(StyleSheet.flatten(line.props.style).height).toBe(metrics.lightLine);
    const dashes = line.findAllByType(View).find(node => StyleSheet.flatten(node.props.style)?.borderStyle === 'dashed');
    expect(dashes).toBeDefined();
  });

  it('is what RowGroup draws: light between two rows, solid after the last', () => {
    const tree = mount(
      <RowGroup>
        <ListRow key="a" title="Sample one" />
        <ListRow key="b" title="Sample two" />
      </RowGroup>,
    );
    expect(tree.root.findAll(node => node.type === Divider && node.props.kind === 'light')).toHaveLength(1);
    expect(tree.root.findAll(node => node.type === Divider && node.props.kind === undefined)).toHaveLength(1);
  });
});

describe('TextField (#287)', () => {
  it('is an underline with no box, as the native field', () => {
    const field = mount(<TextField value="" onChangeText={() => {}} placeholder="Feed address" />).root.find(
      node => node.type === View && node.props.nativeID === TEXT_FIELD_ID,
    );
    const style = StyleSheet.flatten(field.props.style);
    expect(style.borderBottomWidth).toBe(metrics.border);
    expect(style.borderWidth).toBeUndefined();
    expect(style.minHeight).toBe(metrics.controlHeight);
  });

  it('passes typed text to its caller and speaks by its placeholder', () => {
    const typed: string[] = [];
    const input = mount(<TextField value="" onChangeText={text => typed.push(text)} placeholder="Feed address" />).root.findByType(TextInput);
    act(() => input.props.onChangeText('https://example.com/feed.ics'));
    expect(typed).toEqual(['https://example.com/feed.ics']);
    expect(input.props.accessibilityLabel).toBe('Feed address');
  });

  it('refuses input when disabled, says so to a screen reader and draws the dashed outline of a control that cannot act', () => {
    const tree = mount(<TextField value="" onChangeText={() => {}} placeholder="Feed address" disabled />);
    const input = tree.root.findByType(TextInput);
    expect(input.props.editable).toBe(false);
    expect(input.props.accessibilityState).toEqual({disabled: true});
    const outline = tree.root.find(node => node.type === View && node.props.testID === 'off-outline');
    // A box where the enabled field has only an underline: a disabled field with text never reads as an empty one.
    expect(StyleSheet.flatten(outline.props.style)).toMatchObject({borderStyle: 'dashed', borderWidth: metrics.border, borderColor: metrics.context});
  });

  it('keeps its text where the enabled field puts it when disabled', () => {
    const fieldStyle = (disabled: boolean) =>
      StyleSheet.flatten(
        mount(<TextField value="x" onChangeText={() => {}} placeholder="Feed address" disabled={disabled} />).root.find(
          node => node.type === View && node.props.nativeID === TEXT_FIELD_ID,
        ).props.style,
      );
    expect(fieldStyle(true).paddingHorizontal).toBe(fieldStyle(false).paddingHorizontal);
    expect(fieldStyle(true).borderWidth).toBeUndefined();
  });
});

describe('Notice (#287)', () => {
  it('shows its text beside the ⓘ', () => {
    expect(textOf(mount(<Notice text="Sync runs every hour." />))).toBe('Sync runs every hour.');
  });

  it('names an error in words and as an alert, never by its look alone', () => {
    const tree = mount(<Notice text="The feed did not load." error />);
    expect(textOf(tree)).toContain('Error: ');
    expect(tree.root.findAllByProps({accessibilityRole: 'alert'}).length).toBeGreaterThan(0);
    // Heard when it appears, as ProblemView's problem, not only when the reader reaches it.
    expect(tree.root.findAllByProps({accessibilityLiveRegion: 'assertive'}).length).toBeGreaterThan(0);
  });

  it('never interrupts the screen reader for a plain notice', () => {
    expect(mount(<Notice text="Sync runs every hour." />).root.findAllByProps({accessibilityLiveRegion: 'assertive'})).toHaveLength(0);
  });
});

describe('EmptyState (#287)', () => {
  it('shows a bold title as a header and its hint', () => {
    const tree = mount(<EmptyState title="No Feeds Yet" hint="Add a calendar feed by its address." />);
    const title = tree.root.findByProps({accessibilityRole: 'header'});
    expect(StyleSheet.flatten(title.props.style).fontWeight).toBe('bold');
    expect(textOf(tree)).toContain('Add a calendar feed by its address.');
  });

  it('offers its action as a primary button', () => {
    const pressed: string[] = [];
    const tree = mount(<EmptyState title="No Feeds Yet" action={{label: 'Add Feed', onPress: () => pressed.push('add')}} />);
    const button = tree.root.findByType(Button);
    expect(button.props).toMatchObject({kind: 'primary', label: 'Add Feed'});
    act(() => button.props.onPress());
    expect(pressed).toEqual(['add']);
  });

  it('shows no button without an action', () => {
    expect(mount(<EmptyState title="No Feeds Yet" />).root.findAllByType(Button)).toHaveLength(0);
  });
});
