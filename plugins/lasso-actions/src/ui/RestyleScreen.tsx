/**
 * The Restyle panel (#877): «Restyle…» opens it over the note, since a plugin cannot show a small
 * menu there (#667), but only on the half of the screen away from the lasso: the rest of the view is
 * transparent, so the lassoed drawing stays in view while the person chooses (the plugin view is a
 * translucent full-screen window, docs/supernote.md › Plugins). Its options are grouped by what
 * they change: «Gray», the four tones as ui-kit's segments, and «Line Width», a grid of the tablet's
 * pen popover cells (`PopupGrid`, #777), each opened on what the selection already shares; a group whose strokes differ
 * opens with no cell chosen and says so. One line says whether the elements become one picture.
 * The title bar's «Restyle» stays off until a choice changes something; its tap writes under the
 * «Loading…» strip, whose end closes the view. × and Back change nothing on the page (#204).
 * Sizes and colors come from ui-kit (#93).
 */
import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {metrics, PopupGrid, RowGroup, SegmentedTabs, shared, StatusLine, TitleBar, useBackKey, type PopupChoice} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {
  RESTYLE_TONES,
  RESTYLE_WIDTHS,
  restyleChange,
  startChoice,
  toneName,
  type RestyleChoice,
} from '../restyle/restyle';
import {applyRestyle, closeRestyle, type RestylePanel} from '../restyle/run';

/** The `nativeID` of the panel, which the renders and tests find it by. */
export const RESTYLE_PANEL_ID = 'restyle-panel';

export type RestyleScreenProps = {
  panel: RestylePanel;
  /** The «Restyle» tap and the ×; tests pass fakes. */
  apply?: (choice: RestyleChoice) => Promise<unknown>;
  close?: () => void;
};

// The four tones in one row of segments: their two-word names do not fit a popover cell's ring.
const toneChoices = RESTYLE_TONES.map(tone => {
  const name = toneName(tone);
  return {key: String(tone), label: name ? copy[`restyle.tone.${name}`] : String(tone)};
});

const widthChoices: PopupChoice[] = RESTYLE_WIDTHS.map(width => ({
  key: String(width),
  label: copy['restyle.widthLabel'](width),
  accessibilityLabel: copy['restyle.widthSpoken'](width),
}));

/** A grid's value: the chosen cell's key, or none chosen. */
const cell = (value: number | null): string => (value === null ? '' : String(value));

export function RestyleScreen({
  panel,
  apply = applyRestyle,
  close = () => {
    closeRestyle();
  },
}: RestyleScreenProps): React.JSX.Element {
  const {selection, side} = panel;
  const [choice, setChoice] = useState<RestyleChoice>(() => startChoice(selection));
  const [busy, setBusy] = useState(false);
  const cancel = () => {
    if (!busy) {
      close();
    }
  };
  useBackKey(cancel);
  const change = restyleChange(selection, choice);
  const restyle = () => {
    if (busy || !change) {
      return;
    }
    setBusy(true);
    apply(choice).finally(() => setBusy(false));
  };

  return (
    <View style={[styles.window, side === 'top' ? styles.atTop : styles.atBottom]}>
      <View nativeID={RESTYLE_PANEL_ID} style={[shared.screen, styles.panel, side === 'top' ? styles.edgeBelow : styles.edgeAbove]}>
        <TitleBar
          title={copy['module.restyle']}
          onClose={busy ? undefined : cancel}
          action={{label: copy['restyle.apply'], onPress: restyle, disabled: busy || !change}}
        />
          <RowGroup caption={copy['restyle.gray']} note={selection.tone === null ? copy['restyle.mixedGray'] : undefined}>
            <SegmentedTabs
              items={toneChoices}
              openKey={cell(choice.tone)}
              onOpen={key => setChoice(now => ({...now, tone: Number(key)}))}
              disabled={busy}
            />
          </RowGroup>
          <RowGroup caption={copy['restyle.width']} note={selection.width === null ? copy['restyle.mixedWidth'] : undefined}>
            <PopupGrid
              choices={widthChoices}
              value={cell(choice.width)}
              onChoose={key => setChoice(now => ({...now, width: Number(key)}))}
              wrap
            />
          </RowGroup>
          <StatusLine
            text={
              change
                ? selection.count > 1
                  ? copy['restyle.merges'](selection.count)
                  : copy['restyle.keeps']
                : copy['restyle.unchanged']
            }
          />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The rest of the window shows the note under it (#877).
  window: {flex: 1, backgroundColor: 'transparent'},
  atTop: {justifyContent: 'flex-start'},
  atBottom: {justifyContent: 'flex-end'},
  // At most half the window, so the lasso's side stays clear.
  panel: {flex: 0, maxHeight: '50%'},
  edgeAbove: {borderTopWidth: metrics.border, borderColor: metrics.ink},
  edgeBelow: {borderBottomWidth: metrics.border, borderColor: metrics.ink},
});
