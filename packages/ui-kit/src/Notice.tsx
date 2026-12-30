/**
 * An inline notice or error inside a screen (#287): the native ⓘ of the loading box beside one
 * paragraph in the row title's size. An error starts with the word «Error», so it never reads as a
 * notice by its look alone, and a screen reader hears it when it appears, as `ProblemView`'s problem;
 * a whole screen that failed is `ErrorView`, never this.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {ERROR_TEXT} from './controlsCopy';
import {InfoMark} from './marks';
import {metrics} from './metrics';
import {shared} from './styles';

export type NoticeProps = {
  text: string;
  error?: boolean;
};

/** The `nativeID` of the notice, which tests find it by. */
export const NOTICE_ID = 'notice';

export function Notice({text, error = false}: NoticeProps): React.JSX.Element {
  return (
    <View
      nativeID={NOTICE_ID}
      accessibilityRole={error ? 'alert' : undefined}
      accessibilityLiveRegion={error ? 'assertive' : undefined}
      style={styles.notice}>
      <InfoMark />
      <Text style={[shared.text, styles.text]}>
        {error && <Text style={styles.word}>{`${ERROR_TEXT}: `}</Text>}
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {flexDirection: 'row', alignItems: 'center', gap: metrics.loadingIconGap, paddingVertical: metrics.rowPadding},
  text: {flex: 1},
  word: {fontWeight: 'bold'},
});
