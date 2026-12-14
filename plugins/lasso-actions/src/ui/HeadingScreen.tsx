/**
 * The Headings screen (#820, owner D199 A): «Make Heading…» opens it over the note, since a plugin
 * cannot show a small menu there (#667). «Typed Text» or «Ink» in ui-kit's segmented tabs, opened on
 * the form saved from the last heading; for a lasso with no strokes, a text box, one line says it
 * stays typed text instead. Then one row per level, «Heading 1» to «Heading 4», with the level's
 * «H1» to «H4» icon at a Settings row's icon size (a card's 400 x 280 frame would scale the 96 px icon
 * about four times, soft on e-ink): a tap makes the
 * heading and the view closes. The title bar's × and Back change nothing on the page (#204).
 * Sizes and colours come from ui-kit (#93).
 */
import React, {useState} from 'react';
import {Image, StyleSheet, View} from 'react-native';
import {
  ListRow,
  metrics,
  RowGroup,
  SegmentedTabs,
  shared,
  StatusLine,
  TitleBar,
  useBackKey,
} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {iconUri} from '../icons';
import {HEADING_FORMS, HEADING_LEVELS, type HeadingForm, type HeadingLevel} from '../headings/levels';
import {closeHeadings, makeHeading, type HeadingChoice} from '../headings/menu';

export type HeadingScreenProps = {
  choice: HeadingChoice;
  /** The tap's heading and the ×; tests pass fakes. */
  make?: (level: HeadingLevel, form: HeadingForm) => Promise<unknown>;
  close?: () => void;
};

export function HeadingScreen({
  choice,
  make = makeHeading,
  close = () => {
    closeHeadings();
  },
}: HeadingScreenProps): React.JSX.Element {
  const [form, setForm] = useState<HeadingForm>(choice.form);
  const [busy, setBusy] = useState(false);
  const cancel = () => {
    if (!busy) {
      close();
    }
  };
  useBackKey(cancel);

  const pick = (level: HeadingLevel) => {
    if (busy) {
      return;
    }
    setBusy(true);
    // A text box is titled as it is (#820): the form only applies to strokes.
    make(level, choice.strokes ? form : 'typed').finally(() => setBusy(false));
  };

  return (
    <View style={shared.screen}>
      <TitleBar title={copy['module.headings']} onClose={busy ? undefined : cancel} />
      <View style={styles.form}>
        {choice.strokes ? (
          <SegmentedTabs
            items={HEADING_FORMS.map(key => ({key, label: copy[`heading.${key}`]}))}
            openKey={form}
            onOpen={setForm}
            disabled={busy}
          />
        ) : (
          <StatusLine text={copy['heading.textBox']} />
        )}
      </View>
      <RowGroup caption={copy['heading.level']}>
        {HEADING_LEVELS.map(level => (
          <ListRow
            key={level}
            title={copy['button.heading'](level)}
            leading={<Image source={{uri: iconUri(`heading-${level}.png`)}} style={styles.icon} fadeDuration={0} />}
            onPress={() => pick(level)}
          />
        ))}
      </RowGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {marginTop: metrics.sectionGap},
  icon: {width: metrics.rowIcon, height: metrics.rowIcon},
});
