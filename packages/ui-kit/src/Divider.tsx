/**
 * The native lines (#275, #287; packages/ui-kit/native-catalog.md › Lines): `solid`, the 2 px ink
 * line after a group's last row and under a menu's title; `light`, the 1 px dotted line between two
 * rows of one group, as the native Page menu and Settings › Apps › Plugins draw them. `RowGroup`
 * draws its lines with it, so a screen that needs a line apart from a group draws the same one.
 */
import React from 'react';
import {StyleSheet, View} from 'react-native';
import {metrics} from './metrics';

export type DividerKind = 'solid' | 'light';

export type DividerProps = {kind?: DividerKind};

/** The `testID` of each kind, which tests and the renders find a line by. */
export const DIVIDER_IDS: Record<DividerKind, string> = {solid: 'group-line', light: 'row-light-line'};

/**
 * shortcut: React Native draws the light line 3 on, 3 off at 1 px where the native line is 3 on,
 * 4 off (`lightDash`, `lightGap`): it is the top edge of a dashed box cut to the line's height,
 * since React Native dashes a border only when all four sides are drawn; Ink.java draws the native
 * pattern. Upgrade with a drawn line if the owner sees the difference.
 */
export function Divider({kind = 'solid'}: DividerProps): React.JSX.Element {
  if (kind === 'solid') {
    return <View testID={DIVIDER_IDS.solid} style={styles.solid} />;
  }
  return (
    <View testID={DIVIDER_IDS.light} style={styles.lightBox}>
      <View style={styles.lightDashes} />
    </View>
  );
}

const styles = StyleSheet.create({
  solid: {height: metrics.separator, backgroundColor: metrics.ink},
  lightBox: {height: metrics.lightLine, overflow: 'hidden'},
  lightDashes: {
    // Any height over two borders: the box above shows only the top one.
    height: metrics.markStroke,
    borderWidth: metrics.lightLine,
    borderStyle: 'dashed',
    borderColor: metrics.ink,
  },
});
