/**
 * The ICS feeds of the Calendar module (#30): a field for a new `https:` or `webcal:` address and
 * «Add Feed», first on the page so the open keyboard leaves them on the screen (#567); then one row
 * per feed, named by its place and the calendar name the feed gives, else its host (#433), never the
 * address, since a private feed's address is a secret, each with «Remove». A wrong address says why
 * in words and adds nothing; past the limit «Add Feed» is disabled and says why. Every change goes
 * through the sync-core rules, which own the address check and the limit.
 */
import React, {useState} from 'react';
import {StyleSheet, TextInput, View} from 'react-native';
import {ActionRow, Button, ListRow, metrics, Notice, RowGroup, shared} from '@ink-tools/ui-kit';
import {
  addIcsFeed,
  BridgeSettings,
  icsFeedLabel,
  MAX_ICS_FEEDS,
  removeIcsFeed,
} from '@ink-tools/sync-core/settings';
import {copy, format} from './copy';

export type IcsFeedsProps = {
  settings: BridgeSettings;
  onChange: (next: BridgeSettings) => void;
  /** False while the Calendar module or its ICS provider is off: the rows show, nothing acts. */
  enabled: boolean;
};

/** The address field, «Add Feed», and why either is off or refused. */
function AddFeed({settings, onChange, enabled}: IcsFeedsProps): React.JSX.Element {
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const full = settings.icsFeeds.length >= MAX_ICS_FEEDS;
  const add = () => {
    try {
      onChange(addIcsFeed(settings, draft));
      setDraft('');
      setProblem(null);
    } catch {
      setProblem(copy['ics.invalid']);
    }
  };
  // A disabled control says why, in words (interface rule 16, #233).
  const why = !enabled
    ? copy['ics.off']
    : full
    ? format('ics.full', {max: String(MAX_ICS_FEEDS)})
    : undefined;
  return (
    <View style={styles.add}>
      <View style={shared.row}>
        <TextInput
          accessibilityLabel={copy['ics.field']}
          value={draft}
          editable={enabled && !full}
          onChangeText={text => {
            setDraft(text);
            setProblem(null);
          }}
          onSubmitEditing={add}
          placeholder={copy['ics.field']}
          placeholderTextColor={metrics.placeholder}
          selectionColor={metrics.selection}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          style={[shared.outline, shared.text, styles.field]}
        />
        <Button
          label={copy['ics.add']}
          disabled={!enabled || full || draft.trim() === ''}
          onPress={add}
        />
      </View>
      {why !== undefined && <Notice text={why} />}
      {problem !== null && <Notice text={problem} error />}
    </View>
  );
}

/**
 * The page's one group, as the element itself and not a component around it, so the page's
 * `PagedColumn` pages it row by row (#548).
 */
export function icsFeeds({settings, onChange, enabled}: IcsFeedsProps): React.JSX.Element {
  return (
    // The page's bar already says «ICS Feeds», so the group has no caption (#715).
    <RowGroup>
      {/* First on the page, so the handwriting keyboard never covers «Add Feed» (#567). */}
      <AddFeed key="add" settings={settings} onChange={onChange} enabled={enabled} />
      {settings.icsFeeds.length === 0 ? (
        <ListRow title={copy['ics.empty']} />
      ) : (
        settings.icsFeeds.map((url, index) => {
          const name = icsFeedLabel(settings, url, index);
          return (
            <ActionRow
              key={url}
              title={name}
              action={{
                label: copy['ics.remove'],
                accessibilityLabel: format('ics.removeLabel', {name}),
                disabled: !enabled,
                onPress: () => onChange(removeIcsFeed(settings, url)),
              }}
            />
          );
        })
      )}
    </RowGroup>
  );
}

const styles = StyleSheet.create({
  // Clear of the dotted line above and the group's line below, as a row's text is.
  add: {paddingVertical: metrics.controlGap, gap: metrics.controlGap},
  field: {
    flex: 1,
    minHeight: metrics.controlHeight,
    paddingHorizontal: metrics.controlPadding,
    backgroundColor: metrics.paper,
  },
});
