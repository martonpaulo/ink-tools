/**
 * The tool popup (#777): placed below or above its row and never over it, closed by a tap outside
 * and by Back before the page, its chosen cell in the selection border and `selected`, and the
 * screen reader's focus moved into it and back to its row.
 */
import React, {useState} from 'react';
import {AccessibilityInfo, Dimensions, Pressable, StyleSheet, Text, View} from 'react-native';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';
import {useBackKey} from '../src/backKey';
import {catchBackKey} from '../src/backKeyTest';
import {metrics} from '../src/metrics';
import {
  placePopup,
  POPUP_BACKDROP_ID,
  POPUP_GRID_COLUMNS,
  PopupAction,
  PopupGrid,
  PopupLayer,
  PopupSlot,
  ToolPopup,
  TOOL_POPUP_ID,
  type Anchor,
  type AnchorBox,
} from '../src/ToolPopup';

/** The Manta's window, in layout units. */
const WINDOW = {width: 1024, height: 1365};
const row = (y: number): AnchorBox => ({x: 294, y, width: 697, height: metrics.rowHeight});
const overlaps = (anchor: AnchorBox, top: number, height: number) => top < anchor.y + anchor.height && top + height > anchor.y;

describe('placePopup (#777)', () => {
  it('opens below a top row and above a bottom row, its trailing edge at the row', () => {
    const top = placePopup(row(120), 500, WINDOW);
    expect(top.side).toBe('below');
    expect(top.left + top.width).toBe(294 + 697);
    const bottom = placePopup(row(1200), 500, WINDOW);
    expect(bottom.side).toBe('above');
    expect(bottom.top + 500).toBe(1200 - metrics.pointerGap - metrics.pointerLength);
  });

  it('never covers its row, whatever the row and the height', () => {
    for (const y of [80, 400, 640, 900, 1250]) {
      for (const height of [200, 600, 900, 1300]) {
        const placed = placePopup(row(y), height, WINDOW);
        expect(overlaps(row(y), placed.top, height)).toBe(false);
      }
    }
  });

  it('opens on the side with more room when it fits on neither', () => {
    expect(placePopup(row(300), 1100, WINDOW).side).toBe('below');
    expect(placePopup(row(1000), 1100, WINDOW).side).toBe('above');
  });

  it('stays inside a narrow window and keeps its pointer off the rounded corners', () => {
    const placed = placePopup({x: 0, y: 400, width: 300, height: metrics.rowHeight}, 300, {width: 749, height: 999});
    expect(placed.left).toBeGreaterThanOrEqual(metrics.sideMargin);
    expect(placed.pointerX).toBeGreaterThanOrEqual(placed.left + metrics.popupRadius);
    expect(placed.pointerX).toBeLessThanOrEqual(placed.left + placed.width - metrics.popupRadius);
  });

  it('holds four cells in a row of its grid, as the pen popover', () => {
    expect(POPUP_GRID_COLUMNS).toBe(4);
  });

  it('on a page, puts every cell in one wrapping row instead of rows of four (#779)', () => {
    const choices = 'abcdefg'.split('').map(key => ({key, label: key.toUpperCase()}));
    const tree = mount(<PopupGrid choices={choices} value="a" onChoose={() => {}} wrap />);
    const rows = tree.root.findAll(node => typeof node.type === 'string' && StyleSheet.flatten(node.props.style)?.flexDirection === 'row');
    expect(rows).toHaveLength(1);
    expect(StyleSheet.flatten(rows[0].props.style).flexWrap).toBe('wrap');
    expect(rows[0].findAll(node => node.props.accessibilityRole === 'button' && typeof node.type === 'string')).toHaveLength(7);
  });
});

/** A fixed anchor, as `useAnchor` gives once the row is laid out. */
const anchorAt = (box: AnchorBox, current: unknown = null): Anchor => ({
  ref: {current: current as View | null},
  onLayout: () => {},
  box,
  measure: () => {},
});
const ANCHOR = anchorAt(row(400));

/** A page with one row that opens a popup of three marks and a Restore Default. */
function Sample({onPageBack, opened = true}: {onPageBack: () => void; opened?: boolean}): React.JSX.Element {
  useBackKey(onPageBack);
  const [open, setOpen] = useState(opened);
  const [mark, setMark] = useState('b');
  return (
    <PopupLayer>
      <View>
        <Pressable accessibilityLabel="Open Repeats" onPress={() => setOpen(true)}>
          <Text>Repeats</Text>
        </Pressable>
        {open && (
          <ToolPopup title="Repeats" anchor={ANCHOR} onClose={() => setOpen(false)}>
            <PopupGrid
              choices={[
                {key: 'a', label: 'A'},
                {key: 'b', label: 'B'},
                {key: 'c', label: 'C', disabled: 'Already the comment mark'},
              ]}
              value={mark}
              onChoose={setMark}
            />
            <PopupAction label="Restore Default" onPress={() => setMark('a')} />
          </ToolPopup>
        )}
        <PopupSlot />
      </View>
    </PopupLayer>
  );
}

let back: ReturnType<typeof catchBackKey>;
let focus: jest.SpyInstance;
beforeEach(() => {
  back = catchBackKey();
  // A spy on this module's method keeps its calls past restoreAllMocks, so each test starts clear.
  focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
  focus.mockClear();
  jest.spyOn(Dimensions, 'get').mockReturnValue({...WINDOW, scale: 1.875, fontScale: 1});
});
const trees: ReactTestRenderer[] = [];
afterEach(() => {
  act(() => trees.splice(0).forEach(tree => tree.unmount()));
  back.restore();
  jest.restoreAllMocks();
});

const mount = (element: React.ReactElement): ReactTestRenderer => {
  let tree!: ReactTestRenderer;
  act(() => {
    // Each drawn view gets an instance, as on the device, so focus can move to it.
    tree = renderer.create(element, {createNodeMock: () => ({})});
  });
  trees.push(tree);
  return tree;
};
const popupOpen = (tree: ReactTestRenderer) => tree.root.findAll(node => node.props.nativeID === TOOL_POPUP_ID).length > 0;
const cell = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function');

describe('ToolPopup (#777)', () => {
  it('closes on a tap outside', () => {
    const tree = mount(<Sample onPageBack={jest.fn()} />);
    expect(popupOpen(tree)).toBe(true);
    const backdrop = tree.root.find(node => node.props.nativeID === POPUP_BACKDROP_ID && typeof node.props.onPress === 'function');
    act(() => backdrop.props.onPress());
    expect(popupOpen(tree)).toBe(false);
  });

  it('closes on Back before the page does', () => {
    const page = jest.fn();
    // The page is open before its row opens the popup, as on the device.
    const tree = mount(<Sample onPageBack={page} opened={false} />);
    act(() => cell(tree, 'Open Repeats').props.onPress());
    expect(popupOpen(tree)).toBe(true);
    act(() => {
      back.press();
    });
    expect(popupOpen(tree)).toBe(false);
    expect(page).not.toHaveBeenCalled();
  });

  it('marks the chosen cell with the selection border and selected, and a disabled one says why', () => {
    const tree = mount(<Sample onPageBack={jest.fn()} />);
    const border = (label: string) => cell(tree, label).findAll(node => node.props.testID === 'selection-border');
    expect(cell(tree, 'B').props.accessibilityState).toEqual({selected: true, disabled: false});
    expect(border('B').length).toBeGreaterThan(0);
    expect(border('A')).toEqual([]);
    act(() => cell(tree, 'A').props.onPress());
    expect(cell(tree, 'A').props.accessibilityState.selected).toBe(true);
    expect(border('B')).toEqual([]);
    const disabled = cell(tree, 'C');
    expect(disabled.props.accessibilityState.disabled).toBe(true);
    expect(disabled.props.accessibilityHint).toBe('Already the comment mark');
    // A tap on it shows the reason under the grid and chooses nothing (#779).
    const shown = () => tree.root.findAllByType(Text).filter(node => node.props.children === 'Already the comment mark');
    expect(shown()).toEqual([]);
    act(() => disabled.props.onPress());
    expect(shown().length).toBe(1);
    expect(cell(tree, 'A').props.accessibilityState.selected).toBe(true);
  });

  it('moves focus into the popup and back to its row on close', () => {
    const rowView = {};
    const anchor = anchorAt(row(400), rowView);
    function Focused({open}: {open: boolean}) {
      return (
        <PopupLayer>
          <View>
            {open && (
              <ToolPopup title="Repeats" anchor={anchor} onClose={jest.fn()}>
                <Text>Body</Text>
              </ToolPopup>
            )}
            <PopupSlot />
          </View>
        </PopupLayer>
      );
    }
    const tree = mount(<Focused open />);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenLastCalledWith(expect.anything(), 'focus');
    expect(focus.mock.calls[0][0]).not.toBe(rowView);
    act(() => tree.update(<Focused open={false} />));
    expect(focus).toHaveBeenCalledTimes(2);
    expect(focus).toHaveBeenLastCalledWith(rowView, 'focus');
  });

  it('refuses to open with no PopupLayer above it', () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      mount(
        <ToolPopup title="Repeats" anchor={ANCHOR} onClose={jest.fn()}>
          <Text>Body</Text>
        </ToolPopup>,
      ),
    ).toThrow(/no PopupLayer/);
  });
});
