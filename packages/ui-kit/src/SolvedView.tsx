/**
 * The full view of a solved result (#753, owner D184 A): the title bar with its title, such as
 * «Solved», a large ✓ under it, one line that says what was found, and the page picture smaller
 * under that, so a solved result differs from every other result at first sight. Static: each
 * frame of an animation costs an e-ink refresh. Back and × act as on the screen it replaces.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useBackKey} from './backKey';
import {SolvedMark} from './marks';
import {TopMediaFrame} from './MediaFrame';
import {metrics} from './metrics';
import {shared} from './styles';
import {TitleBar} from './TitleBar';

export const SOLVED_VIEW_ID = 'solved-view';

export type SolvedViewProps = {
  title: string;
  /** What was found, read with the title. */
  note: string;
  /** What the picture is, such as «The checked page», for a screen reader: never the note again. */
  pictureLabel: string;
  /** The page picture, such as a `data:image/png;base64,…` URI, and its own size. */
  uri: string;
  width: number;
  height: number;
  onBack: () => void;
  onClose: () => void;
};

export function SolvedView({title, note, pictureLabel, uri, width, height, onBack, onClose}: SolvedViewProps): React.JSX.Element {
  useBackKey(onBack);
  return (
    <View style={shared.screen} testID={SOLVED_VIEW_ID}>
      <TitleBar title={title} onBack={onBack} onClose={onClose} />
      <View style={styles.result} accessible accessibilityLabel={`${title}. ${note}`}>
        <SolvedMark />
        <Text style={shared.title}>{note}</Text>
      </View>
      {/* Fitted to the room under the line and placed at its top (#753 audit). */}
      <TopMediaFrame style={styles.picture} uri={uri} width={width} height={height} accessibilityLabel={pictureLabel} />
    </View>
  );
}

const styles = StyleSheet.create({
  result: {alignItems: 'center', gap: metrics.loadingMarkGap, paddingVertical: metrics.sectionGap},
  /** Three quarters of the screen's width at most, so the picture stays smaller than on a verdict that is not solved (D184 A) and the puzzle still reads (#819). */
  picture: {alignSelf: 'center', width: '75%', marginBottom: metrics.sectionGap},
});
