/**
 * The setting shapes every Settings page repeats, built from the native controls (#274), so a
 * plugin draws none by hand: a group of rows under its caption, an on/off setting as one `ListRow`
 * with a trailing `Switch`, and one value out of several as a group with one `ListRow` per value,
 * each with its `Radio`.
 */
import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {Button} from './Button';
import {CANCEL_TEXT} from './controlsCopy';
import {ListRow} from './ListRow';
import {metrics} from './metrics';
import {shared} from './styles';
import {SectionCaption} from './marks';
import {PagedList} from './PagedList';
import {Radio} from './Radio';
import {Switch} from './Switch';

export type RowGroupProps = {
  /** The group's name, the caption over its rows. */
  caption?: string;
  /** The rows; `false`, `null` and `undefined` are left out, so a row can be conditional. */
  children?: React.ReactNode;
  /** What explains the group, right under its last row: one paragraph each. */
  note?: string | readonly string[];
};

/**
 * Rows that belong together, as the native screens group them (owner, #275; #272): the caption at
 * the bottom of its box, then its rows with the light dotted line between two of them, and the
 * solid line after the last, as the native Page menu and Settings › Apps › Plugins draw them. A note
 * sits under the last row, above the solid line, as the native note of «Usage and Diagnostics». The
 * caption's box is the space above a group: it takes back the section gap its container puts above
 * it, and the group adds that gap under its solid line, so a first caption starts at the title bar's
 * bottom and plain text after a group keeps a gap (owner D91 A, #416).
 */
export function RowGroup({caption, children, note}: RowGroupProps): React.JSX.Element {
  const rows = React.Children.toArray(children);
  const notes = note === undefined ? [] : typeof note === 'string' ? [note] : note;
  return (
    <View style={styles.group}>
      {caption !== undefined && <SectionCaption>{caption}</SectionCaption>}
      {rows.map((row, index) => (
        <React.Fragment key={React.isValidElement(row) && row.key !== null ? row.key : index}>
          {index > 0 && <LightLine />}
          {row}
        </React.Fragment>
      ))}
      {notes.map(paragraph => (
        <Text key={paragraph} style={[shared.subtitle, styles.note]}>
          {paragraph}
        </Text>
      ))}
      <View testID="group-line" style={styles.separator} />
    </View>
  );
}

/**
 * The light dotted line: the top edge of a dashed box cut to the line's height, since React Native
 * dashes a border only when all four sides are drawn. shortcut: React Native draws 3 on, 3 off at
 * 1 px where the native line is 3 on, 4 off (`lightDash`, `lightGap`); Ink.java draws the native
 * pattern. Upgrade with a drawn line if the owner sees the difference.
 */
function LightLine(): React.JSX.Element {
  return (
    <View testID="row-light-line" style={styles.lightBox}>
      <View style={styles.lightDashes} />
    </View>
  );
}

export type SwitchRowProps = {
  title: string;
  /** A hint or the current state in words, under the title. */
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
};

/**
 * An on/off setting: a press anywhere on its row turns it, its title too, not only the switch at
 * its end, as a choice row chooses (#554); the row speaks as the switch, by its title.
 */
export function SwitchRow({
  title,
  subtitle,
  value,
  onChange,
  disabled,
}: SwitchRowProps): React.JSX.Element {
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      onPress={() => onChange(!value)}
      control={{role: 'switch', label: title, checked: value, disabled}}
      trailing={<Switch value={value} disabled={disabled} />}
    />
  );
}

/**
 * An on/off setting with no caption: its own group, so the solid line closes it and it never reads
 * as one more row of the group beside it (#272, #275).
 */
export function SwitchGroup(props: SwitchRowProps): React.JSX.Element {
  return (
    <RowGroup>
      <SwitchRow {...props} />
    </RowGroup>
  );
}

export type ActionRowProps = {
  title: string;
  /** The current state in words, such as «Signed in as …dd85», under the title. */
  subtitle?: string;
  /** The row's value before its action, such as the account a service row is connected as (#779). */
  value?: string;
  /** The row's action, at its trailing edge, as native Settings puts one (#411). */
  action: {label: string; onPress: () => void; accessibilityLabel?: string; disabled?: boolean};
  /** A second action before it, such as Cancel while the row asks to confirm. */
  secondAction?: {label: string; onPress: () => void; accessibilityLabel?: string; disabled?: boolean};
  /** An action between the second and the main one, such as Puzzles' «Hint» beside «Check» (#661). */
  nearAction?: {label: string; onPress: () => void};
};

/**
 * A setting with an action instead of a switch, such as an account and its «Log Out» (#411, #779): one
 * `ListRow` whose trailing control is a `row` button, so the actions of every row share a column
 * and no action stands apart from the row it belongs to.
 */
export function ActionRow({title, subtitle, value, action, secondAction, nearAction}: ActionRowProps): React.JSX.Element {
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      value={value}
      trailing={
        <View style={shared.row}>
          {secondAction && (
            <Button
              kind="row"
              label={secondAction.label}
              accessibilityLabel={secondAction.accessibilityLabel}
              disabled={secondAction.disabled}
              onPress={secondAction.onPress}
            />
          )}
          {nearAction && <Button kind="row" label={nearAction.label} onPress={nearAction.onPress} />}
          <Button
            kind="row"
            label={action.label}
            accessibilityLabel={action.accessibilityLabel}
            disabled={action.disabled}
            onPress={action.onPress}
          />
        </View>
      }
    />
  );
}

/**
 * Asks a destructive question in the host's confirm dialog: true for the action, false for Cancel,
 * and a failure when the dialog could not be shown. sn-adapter's `confirm` fits it; ui-kit imports
 * no adapter, so the plugin passes it in.
 */
export type ConfirmAsk = (
  question: string,
  action: string,
  cancel: string,
) => Promise<{ok: true; value: boolean} | {ok: false; code: number; message: string}>;

export type ConfirmedRowProps = {
  title: string;
  subtitle?: string;
  /** The row's value before its action (#779), as `ActionRow`'s. */
  value?: string;
  /** The row's action, such as «Remove». */
  label: string;
  accessibilityLabel?: string;
  question: string;
  /** The dialog's action, such as «Remove». */
  yes: string;
  onConfirm: () => void;
  ask: ConfirmAsk;
  /** Told when the dialog could not be shown, so the plugin logs it under its own prefix. */
  onAskFailed?: (detail: string) => void;
  /** Grey and not acting, such as a Free with nothing to free (#645). */
  disabled?: boolean;
};

/**
 * A destructive row action (#89, #90, #296; Device Link's saved devices, #670): one press asks in
 * the host's confirm dialog, and only its action does it; Cancel and Back do nothing. The row keeps
 * no «asking» state of its own while the dialog shows: Back gives no answer, and sn-adapter's
 * `confirm` settles that question as a Cancel at the next press, so the row stays pressable (#296).
 * When the dialog cannot be shown, the row asks itself, with Cancel beside the action, so the
 * action is never done unasked nor lost.
 */
export function ConfirmedRow({
  title,
  subtitle,
  value,
  label,
  accessibilityLabel,
  question,
  yes,
  onConfirm,
  ask,
  onAskFailed,
  disabled = false,
}: ConfirmedRowProps): React.JSX.Element {
  const [asking, setAsking] = useState(false);
  const press = async () => {
    const answer = await ask(question, yes, CANCEL_TEXT);
    if (!answer.ok) {
      onAskFailed?.(`${answer.code} ${answer.message}`);
      setAsking(true);
    } else if (answer.value) {
      onConfirm();
    }
  };
  if (!asking) {
    return (
      <ActionRow
        title={title}
        subtitle={subtitle}
        value={value}
        action={{
          label,
          accessibilityLabel,
          disabled,
          onPress: () => {
            press();
          },
        }}
      />
    );
  }
  return (
    <ActionRow
      title={title}
      subtitle={question}
      secondAction={{label: CANCEL_TEXT, onPress: () => setAsking(false)}}
      action={{
        label: yes,
        accessibilityLabel,
        onPress: () => {
          setAsking(false);
          onConfirm();
        },
      }}
    />
  );
}

/**
 * One value of a `ChoiceList`. With `unavailable`, the reason it cannot be picked, such as «No word
 * list is installed»: its row shows greyed out with the reason under it and does not act (#398).
 * An empty reason greys the row with no line under it, for a list whose note already says why (#862).
 */
export type Choice<V> = {value: V; label: string; unavailable?: string};

export type ChoiceListProps<V> = {
  /** The setting's name, the caption over its values. */
  title: string;
  choices: readonly Choice<V>[];
  value: V;
  onChange: (value: V) => void;
  /** What explains the choice, under its last value (`RowGroup`'s note). */
  note?: string;
  /**
   * The list takes the space its parent leaves and pages its values with the native pager, so a
   * long list never scrolls or ends inside a row (#548); for a screen whose one list is this one.
   */
  paged?: boolean;
  /** Every value greyed and not acting, such as a setting whose feature is unavailable (#270). */
  disabled?: boolean;
  /**
   * `false` leaves the caption out, for a Settings section whose bar already names the setting; the
   * radios still speak the title (#715).
   */
  captioned?: boolean;
};

/** The `nativeID` of a list of radio rows, which the render rules find it by (#299). */
export const RADIO_LIST_ID = 'radio-list';

/**
 * One value out of several; each radio speaks «<title>: <value>». The list ends further from the
 * screen's edge than other rows, as the native list of radio rows does (#299).
 */
export function ChoiceList<V>(props: ChoiceListProps<V>): React.JSX.Element {
  const {title, note, paged, captioned = true} = props;
  const caption = captioned ? title : undefined;
  const rows = choiceRows(props);
  return (
    <View nativeID={RADIO_LIST_ID} style={[styles.radioList, paged && styles.pagedList]}>
      {paged ? (
        <PagedList caption={caption} note={note}>
          {rows}
        </PagedList>
      ) : (
        <RowGroup caption={caption} note={note}>
          {rows}
        </RowGroup>
      )}
    </View>
  );
}

/**
 * The rows of a `ChoiceList`, one radio row per value. A `PagedColumn` takes them from here to page
 * a list among the screen's other parts row by row, instead of placing it whole (#594).
 */
export function choiceRows<V>({title, choices, value, onChange, disabled}: ChoiceListProps<V>): React.JSX.Element[] {
  return choices.map(choice => {
    // A whole list off (#270), or one value that cannot be picked, with its reason under it (#398).
    const off = disabled === true || choice.unavailable !== undefined;
    return (
      <ListRow
        key={choice.label}
        title={choice.label}
        subtitle={choice.unavailable || undefined}
        // The whole row chooses, its label too, not only the radio at its end (#554).
        onPress={() => onChange(choice.value)}
        control={{role: 'radio', label: `${title}: ${choice.label}`, checked: choice.value === value, ...(off ? {disabled: true} : {})}}
        trailing={<Radio checked={choice.value === value} disabled={off} />}
      />
    );
  });
}

/** The box a list of radio rows sits in, which a `PagedColumn` draws round a `ChoiceList`'s rows too (#299, #594). */
export function RadioListBox({children}: {children: React.ReactNode}): React.JSX.Element {
  return (
    <View nativeID={RADIO_LIST_ID} style={styles.radioList}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {marginBottom: metrics.sectionGap},
  radioList: {marginRight: metrics.radioListTrailingMargin - metrics.sideMargin},
  pagedList: {flex: 1},
  separator: {height: metrics.separator, backgroundColor: metrics.ink},
  lightBox: {height: metrics.lightLine, overflow: 'hidden'},
  lightDashes: {
    // Any height over two borders: the box above shows only the top one.
    height: metrics.markStroke,
    borderWidth: metrics.lightLine,
    borderStyle: 'dashed',
    borderColor: metrics.ink,
  },
  note: {paddingBottom: metrics.rowPadding},
});
