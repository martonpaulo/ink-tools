/**
 * A small choice in a native popup anchored to its row (#777), as the tablet's own tool popups open
 * by their button (packages/ui-kit/native-catalog.md › Tool popup): a 2 px ink box with rounded
 * corners and no shadow, a title band, its caller's content, and a pointer, a dot and a line, from
 * the row to the box. A Settings row spans its pane, so the popup opens below the row, or above it
 * when it does not fit there, never over it.
 *
 * It is drawn in the `PopupSlot` of the view's `PopupLayer`, which `SplitSettings` holds, never in a
 * React Native `Modal`, whose display on PluginHost no device round has checked. A tap outside and
 * the Back key close it, and so may a choice; its caller owns whether it is open and `onClose`.
 */
import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore} from 'react';
import {AccessibilityInfo, findNodeHandle, Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent} from 'react-native';
import {useBackKey} from './backKey';
import {CLOSE_TEXT} from './problem';
import {metrics} from './metrics';
import {shared} from './styles';

/** A box in window units. */
export type AnchorBox = {x: number; y: number; width: number; height: number};

/** Where a popup stands by its row: its box, the side of the row it opens on, and its pointer's centre. */
export type Placement = {left: number; top: number; width: number; side: 'below' | 'above'; pointerX: number};

/** The `nativeID`s the renders and tests find the popup's parts by. */
export const TOOL_POPUP_ID = 'tool-popup';
export const POPUP_POINTER_ID = 'tool-popup-pointer';
export const POPUP_ANCHOR_ID = 'tool-popup-anchor';
export const POPUP_BACKDROP_ID = 'tool-popup-backdrop';

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * Places a popup of `height` by its row (#777): its trailing edge at the row's, inside the side
 * margin; below the row when it fits there, else above, else on the side with more room; its
 * pointer by the row's trailing control, off the box's rounded corners. The box never overlaps the
 * row; a content taller than either side is its caller's to shorten, and the renders fail it.
 */
export function placePopup(anchor: AnchorBox, height: number, window: {width: number; height: number}): Placement {
  const width = Math.min(metrics.popupWidth, window.width - 2 * metrics.sideMargin);
  const right = clamp(anchor.x + anchor.width, width + metrics.sideMargin, window.width - metrics.sideMargin);
  const left = right - width;
  const reach = metrics.pointerGap + metrics.pointerLength;
  const below = anchor.y + anchor.height + reach;
  const roomBelow = window.height - metrics.sideMargin - below;
  const roomAbove = anchor.y - reach - metrics.sideMargin;
  const side = height <= roomBelow ? 'below' : height <= roomAbove ? 'above' : roomBelow >= roomAbove ? 'below' : 'above';
  const corner = metrics.popupRadius + metrics.pointerDot / 2;
  const pointerX = clamp(right - metrics.sideMargin - metrics.pointerDot / 2, left + corner, right - corner);
  return {left, top: side === 'below' ? below : anchor.y - reach - height, width, side, pointerX};
}

/** One open popup at a time: the slot draws it, and only the slot redraws when it changes. */
type Slot = {set: (node: React.ReactNode) => void; subscribe: (listener: () => void) => () => void; get: () => React.ReactNode};

function createSlot(): Slot {
  let node: React.ReactNode = null;
  const listeners = new Set<() => void>();
  return {
    set: next => {
      node = next;
      listeners.forEach(listener => listener());
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => node,
  };
}

const SlotContext = createContext<Slot | null>(null);

/** Holds the popups of a view, which draws its `PopupSlot` last: `SplitSettings` holds one. */
export function PopupLayer({children}: {children: React.ReactNode}): React.JSX.Element {
  const slot = useMemo(createSlot, []);
  return <SlotContext.Provider value={slot}>{children}</SlotContext.Provider>;
}

/**
 * Where the open popup is drawn: the last child of the view's full-screen root, so the popup's
 * window units are the root's and it stands over everything else.
 */
export function PopupSlot(): React.JSX.Element | null {
  const slot = useContext(SlotContext);
  if (!slot) {
    throw new Error('PopupSlot: no PopupLayer above it (#777)');
  }
  return <>{useSyncExternalStore(slot.subscribe, slot.get)}</>;
}

/** A row a popup opens by: give the row's view its `ref` and `onLayout`. */
export type Anchor = {
  ref: React.RefObject<View | null>;
  onLayout: (event: LayoutChangeEvent) => void;
  /** The row's box in the window, once laid out. */
  box: AnchorBox | null;
  /** Measures the row again, as it may have moved since its layout, in a scrolled list. */
  measure: () => void;
};

/** True for a view drawn on a device; the test renderer's views have no native handle. */
const native = (view: View) => typeof findNodeHandle(view) === 'number';

/**
 * A row's anchor: its box in the window, from `measureInWindow`.
 * shortcut: the test renderer draws no native view to measure, so the box falls back to the layout
 * event, which the renders give in window units; upgrade if a device round shows the box off.
 */
export function useAnchor(): Anchor {
  const ref = useRef<View | null>(null);
  const [box, setBox] = useState<AnchorBox | null>(null);
  const measure = useCallback(() => {
    const view = ref.current;
    if (view && native(view)) {
      view.measureInWindow((x, y, width, height) => setBox({x, y, width, height}));
    }
  }, []);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const view = ref.current;
      if (view && native(view)) {
        measure();
      } else {
        setBox(event.nativeEvent.layout);
      }
    },
    [measure],
  );
  return {ref, onLayout, box, measure};
}

/** Moves the screen reader's focus to a drawn view. */
const focus = (view: React.ComponentRef<typeof View> | React.ComponentRef<typeof Text> | null | undefined) => {
  if (view) {
    AccessibilityInfo.sendAccessibilityEvent(view, 'focus');
  }
};

export type ToolPopupProps = {
  /** The popup's title: the opening row's label. */
  title: string;
  /** The opening row, from `useAnchor`: the popup waits for its box, and gives it the focus back. */
  anchor: Anchor;
  onClose: () => void;
  children: React.ReactNode;
};

/** An open popup: render it while it is open, drop it to close it. Needs a `PopupLayer` above it. */
export function ToolPopup({title, anchor, onClose, children}: ToolPopupProps): null {
  const slot = useContext(SlotContext);
  if (!slot) {
    throw new Error('ToolPopup: no PopupLayer above it; SplitSettings holds one (#777)');
  }
  const window = useWindowDimensions();
  const [height, setHeight] = useState<number | null>(null);
  useBackKey(onClose);
  // The row may have moved since its layout.
  const {measure, ref: row} = anchor;
  useEffect(measure, [measure]);
  // Focus moves into the popup once its title is drawn, and back to its row as it closes (#777).
  const focused = useRef(false);
  const focusTitle = useCallback((titleView: React.ComponentRef<typeof Text> | null) => {
    if (titleView && !focused.current) {
      focused.current = true;
      focus(titleView);
    }
  }, []);
  useEffect(() => () => focus(row.current), [row]);
  const box = anchor.box;
  const placed = box ? placePopup(box, height ?? 0, window) : null;
  useEffect(() => {
    slot.set(
      placed && box ? (
        <View style={StyleSheet.absoluteFill}>
          {/* A tap outside closes it; on paper, with no dim or shadow, as the native popups. */}
          <Pressable
            nativeID={POPUP_BACKDROP_ID}
            accessibilityRole="button"
            accessibilityLabel={CLOSE_TEXT}
            style={StyleSheet.absoluteFill}
            onPress={onClose}
          />
          <Pointer placed={placed} anchor={box} />
          <View
            nativeID={TOOL_POPUP_ID}
            accessibilityRole="menu"
            accessibilityLabel={title}
            onLayout={event => setHeight(event.nativeEvent.layout.height)}
            // Until its height is known it is drawn unseen, so it never shows in a wrong place.
            style={[styles.box, {left: placed.left, top: placed.top, width: placed.width}, height === null && styles.unseen]}>
            <View style={styles.titleBand}>
              <Text ref={focusTitle} accessibilityRole="header" style={[shared.text, styles.title]}>
                {title}
              </Text>
            </View>
            <View style={styles.content}>{children}</View>
          </View>
          {/* The row it opened by, for the render rule: never covered, always pointed at. */}
          <View
            nativeID={POPUP_ANCHOR_ID}
            pointerEvents="none"
            style={[styles.anchor, {left: box.x, top: box.y, width: box.width, height: box.height}]}
          />
        </View>
      ) : null,
    );
  });
  useEffect(() => () => slot.set(null), [slot]);
  return null;
}

/**
 * The pointer: a dot `pointerGap` from the row and a line on to the box, `pointerLength` in all,
 * on the side the box opens toward, as the pen popover's between its two boxes.
 */
function Pointer({placed, anchor}: {placed: Placement; anchor: AnchorBox}): React.JSX.Element {
  const below = placed.side === 'below';
  const top = below ? anchor.y + anchor.height + metrics.pointerGap : anchor.y - metrics.pointerGap - metrics.pointerLength;
  const dot = <View style={styles.dot} />;
  const line = <View style={styles.line} />;
  return (
    <View nativeID={POPUP_POINTER_ID} pointerEvents="none" style={[styles.pointer, {top, left: placed.pointerX - metrics.pointerDot / 2}]}>
      {below ? dot : line}
      {below ? line : dot}
    </View>
  );
}

/** A choice of a popup's grid: its shown value, its spoken name, and why it cannot be chosen, if so. */
export type PopupChoice = {key: string; label: string; accessibilityLabel?: string; disabled?: string};

/** The cells in a grid's row: as many as the popup's width holds, one every `popupCellPitch`. */
export const POPUP_GRID_COLUMNS =
  Math.floor((metrics.popupWidth - 2 * metrics.popupInset - metrics.popupCell) / metrics.popupCellPitch) + 1;

/**
 * A grid of choices in a popup, as the pen popover's pen types (#777): a ring of `popupCell` per
 * choice, one every `popupCellPitch`, its touch target the whole pitch; the chosen one wears the
 * selection border and is `selected`; one that cannot be chosen is dashed and grey, its reason its
 * hint, and a tap on it shows that reason under the grid instead of choosing it (#779).
 */
export function PopupGrid({
  choices,
  value,
  onChoose,
  wrap = false,
}: {
  choices: PopupChoice[];
  value: string;
  onChoose: (key: string) => void;
  /**
   * On a page rather than in a popup: the cells fill the page's width and wrap, one every touch
   * target, so a page of three grids fits one screen on the Nomad (#779).
   */
  wrap?: boolean;
}): React.JSX.Element {
  const [reason, setReason] = useState<string>();
  const rows: PopupChoice[][] = [];
  choices.forEach((choice, index) => {
    if (wrap ? index === 0 : index % POPUP_GRID_COLUMNS === 0) {
      rows.push([]);
    }
    rows[rows.length - 1].push(choice);
  });
  return (
    <View style={wrap ? styles.pageGrid : styles.grid}>
      {rows.map(row => (
        <View key={row[0].key} style={[styles.gridRow, wrap && styles.gridWrap]}>
          {row.map(choice => {
            const chosen = choice.key === value;
            const disabled = choice.disabled !== undefined;
            return (
              <Pressable
                key={choice.key}
                accessibilityRole="button"
                accessibilityLabel={choice.accessibilityLabel ?? choice.label}
                accessibilityHint={choice.disabled}
                accessibilityState={{selected: chosen, disabled}}
                style={wrap ? styles.pageCellTarget : styles.cellTarget}
                onPress={() => (disabled ? setReason(choice.disabled) : onChoose(choice.key))}>
                <View style={[styles.cell, disabled && shared.disabledOutline]}>
                  <Text style={[shared.text, disabled && shared.disabledText]}>{choice.label}</Text>
                  {chosen && <View testID="selection-border" style={styles.chosen} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      {reason !== undefined && <Text style={[shared.text, !wrap && styles.gridReason]}>{reason}</Text>}
    </View>
  );
}

/** A popup's row action, such as «Restore Default»: its label centred under a line, as the pen popover's «Restore Defaults». */
export function PopupAction({label, accessibilityLabel, disabled, onPress}: {label: string; accessibilityLabel?: string; disabled?: string; onPress: () => void}): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={disabled}
      accessibilityState={{disabled: disabled !== undefined}}
      disabled={disabled !== undefined}
      style={styles.action}
      onPress={onPress}>
      <Text style={[shared.text, disabled !== undefined && shared.disabledText]}>{label}</Text>
    </Pressable>
  );
}

/** Half the room a cell's touch target takes past its ring on each side. */
const CELL_SPILL = (metrics.popupCellPitch - metrics.popupCell) / 2;
/** The same on a page, whose cells come one every touch target (#779). */
const PAGE_CELL_SPILL = (metrics.touchTarget - metrics.popupCell) / 2;

const styles = StyleSheet.create({
  anchor: {position: 'absolute'},
  unseen: {opacity: 0},
  box: {
    position: 'absolute',
    backgroundColor: metrics.paper,
    borderWidth: metrics.border,
    borderColor: metrics.ink,
    borderRadius: metrics.popupRadius,
    overflow: 'hidden',
  },
  titleBand: {
    height: metrics.popupTitleHeight,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: metrics.lightLine,
    borderColor: metrics.ink,
  },
  title: {textAlign: 'center'},
  // The inset is measured from the box's outer edge, its border included.
  content: {paddingHorizontal: metrics.popupInset - metrics.border},
  grid: {marginHorizontal: -CELL_SPILL, paddingVertical: CELL_SPILL},
  gridRow: {flexDirection: 'row'},
  gridWrap: {flexWrap: 'wrap'},
  // Back inside the popup's inset, which the grid's spill steps past.
  gridReason: {marginHorizontal: CELL_SPILL},
  cellTarget: {width: metrics.popupCellPitch, height: metrics.popupCellPitch, alignItems: 'center', justifyContent: 'center'},
  // Inside the screen padding: an edge cell's target never reaches into it (#779).
  pageGrid: {paddingVertical: PAGE_CELL_SPILL},
  pageCellTarget: {width: metrics.touchTarget, height: metrics.touchTarget, alignItems: 'center', justifyContent: 'center'},
  cell: {
    width: metrics.popupCell,
    height: metrics.popupCell,
    borderRadius: metrics.popupCell / 2,
    borderWidth: metrics.lightLine,
    borderColor: metrics.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Over the cell's own ring, so choosing a cell never moves it.
  chosen: {
    position: 'absolute',
    top: -metrics.lightLine,
    left: -metrics.lightLine,
    right: -metrics.lightLine,
    bottom: -metrics.lightLine,
    borderWidth: metrics.selectionStroke,
    borderRadius: metrics.popupCell / 2,
    borderColor: metrics.ink,
  },
  action: {
    height: metrics.popupActionHeight,
    marginHorizontal: -(metrics.popupInset - metrics.border),
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: metrics.lightLine,
    borderColor: metrics.ink,
  },
  pointer: {position: 'absolute', width: metrics.pointerDot, height: metrics.pointerLength, alignItems: 'center'},
  dot: {width: metrics.pointerDot, height: metrics.pointerDot, borderRadius: metrics.pointerDot / 2, backgroundColor: metrics.ink},
  line: {flex: 1, width: metrics.markStroke, backgroundColor: metrics.ink},
});
