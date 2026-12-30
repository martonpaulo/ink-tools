/**
 * Segmented tabs over an editor's panel (#719, the Image Editing design's version 6.5): equal
 * segments in one rounded ink outline, a thin ink line between two segments, and the open segment
 * filled black with its label in white bold, the fill clipped to the outline's corners. A label that
 * does not fit wraps and the row grows with it, so every tab stays in one row on the Nomad. A label
 * is never cut, as `OptionCard`'s is not: «Crop & Rotate» takes three lines in a Nomad segment,
 * where a cut at two would end it in «…». So labels stay one or two short words. The open tab is
 * told by its `selected` state as well as by the fill, never by gray alone. A finger down shows the
 * press bar along the segment's bottom edge, as `Button` does (#287). The outlined `Tabs` that wrap
 * stay for screens whose tabs are buttons (#665). With `disabled`, as while a pen mode runs, no tab
 * takes a tap: the open one keeps its fill with a dashed paper outline inside it, the others show the
 * kit's dashed gray outline and gray word, so the off state is a dashed line on every tab, never gray
 * alone (#287's audit), and the screen reader hears each as disabled.
 */
import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {metrics} from './metrics';
import {segmentGroup} from './segmentGroup';
import {shared} from './styles';
import type {TabItem} from './Tabs';

export type SegmentedTabsProps<K extends string> = {
  items: readonly TabItem<K>[];
  openKey: K;
  onOpen: (key: K) => void;
  /** Every tab off, as while a pen mode runs (#719). */
  disabled?: boolean;
};

/** The `nativeID` of the group, which the render rules and tests find it by. */
export const SEGMENTED_TABS_ID = 'segmented-tabs';

/** From the off tab's dashed outline to its label: the outline's border and a small gap. */
const LABEL_GAP = metrics.controlPadding / 2;

export function SegmentedTabs<K extends string>({items, openKey, onOpen, disabled = false}: SegmentedTabsProps<K>): React.JSX.Element {
  return (
    <View accessibilityRole="tablist" nativeID={SEGMENTED_TABS_ID} style={[segmentGroup.group, styles.group]}>
      {items.map((item, index) => {
        const open = item.key === openKey;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{selected: open, disabled}}
            disabled={disabled}
            style={[segmentGroup.segment, styles.segment, index > 0 && segmentGroup.divider, open && styles.open]}
            onPress={() => onOpen(item.key)}>
            {({pressed}) => (
              <>
                {/* The label in the open tab's bold, unseen, sets every segment's lines, so the row
                    keeps its height whichever tab is open (#672's audit): a label that wraps only
                    in bold no longer moves what is under the tabs. */}
                <Text
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  testID="label-room"
                  style={[shared.text, segmentGroup.label, styles.openLabel, styles.room]}>
                  {item.label}
                </Text>
                <View style={styles.shown} pointerEvents="none">
                  <Text
                    style={[shared.text, segmentGroup.label, open && styles.openLabel, disabled && !open && shared.disabledText]}>
                    {item.label}
                  </Text>
                </View>
                {disabled && <View testID="off-outline" style={[segmentGroup.offOutline, open && styles.openOffOutline]} />}
                {pressed && <View testID="press-bar" style={[segmentGroup.pressBar, open && segmentGroup.pressBarOnInk]} />}
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The row takes its parent's width and never wraps.
  group: {alignSelf: 'stretch'},
  // Equal segments: each takes one share of the row, whatever its label's length.
  segment: {flex: 1, flexBasis: 0, paddingHorizontal: metrics.controlPadding / 2},
  open: {backgroundColor: metrics.ink},
  // The open tab's off outline, in paper on its ink fill (#287's audit).
  openOffOutline: {borderColor: metrics.paper},
  openLabel: {color: metrics.paper, fontWeight: 'bold'},
  // The bold label that only reserves room: never seen nor heard. It takes the same inset as the
  // label people see, so both wrap alike.
  room: {opacity: 0, paddingHorizontal: LABEL_GAP},
  // The label people see, centred over that room, past the off tab's dashed outline (which sits at
  // half the control padding) and its border, so a disabled label never touches it (#672's audit).
  shown: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: metrics.controlPadding / 2 + LABEL_GAP,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
