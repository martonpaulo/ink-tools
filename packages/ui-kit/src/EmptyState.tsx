/**
 * A list with nothing in it yet (#287; packages/ui-kit/native-catalog.md › Component table, «Empty
 * state», as Digest's «No Digests Yet»): a large mark over one bold line, centered in the space the
 * list would take, an optional hint under it and an optional action that adds the first item.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {Button} from './Button';
import {InfoMark} from './marks';
import {metrics} from './metrics';
import {shared} from './styles';

export type EmptyStateProps = {
  /** What is missing, as a short title: «No Feeds Yet». */
  title: string;
  /** How the first item comes, one sentence. */
  hint?: string;
  action?: {label: string; onPress: () => void};
};

/** The `nativeID` of the empty state, which tests find it by. */
export const EMPTY_STATE_ID = 'empty-state';

export function EmptyState({title, hint, action}: EmptyStateProps): React.JSX.Element {
  return (
    <View nativeID={EMPTY_STATE_ID} style={styles.box}>
      <InfoMark />
      <Text accessibilityRole="header" style={[shared.subtitle, styles.title]}>
        {title}
      </Text>
      {hint !== undefined && <Text style={[shared.hint, styles.center]}>{hint}</Text>}
      {action && (
        // Its own box, so the button keeps its width and stands centered under the words.
        <View>
          <Button kind="primary" label={action.label} onPress={action.onPress} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {flex: 1, justifyContent: 'center', alignItems: 'center', gap: metrics.controlGap, padding: metrics.screenPadding},
  title: {fontWeight: 'bold', textAlign: 'center'},
  center: {textAlign: 'center'},
});
