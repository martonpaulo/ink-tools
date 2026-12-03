/**
 * The receivers one send can go to (#307, #670): one row per saved device, the last used first,
 * then «Other Devices…», with a chevron, since it opens the search's list; with none saved, one row
 * per LocalSend device found. One tap on a device sends, so its row has no chevron. Two receivers with one alias are told apart by their model and the
 * end of their fingerprint (Plan › Review focus).
 */
import React from 'react';
import {StyleSheet, Text, TextInput, View} from 'react-native';
import {
  Button,
  Chevron,
  ListRow,
  metrics,
  PagedList,
  RowGroup,
  shared,
  SwitchRow,
  TitleBar,
} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {Device} from './localsend/protocol';
import type {SendKind} from '@ink-tools/ink-core';

/** How many hex digits of a fingerprint tell two receivers with one alias apart. */
export const FINGERPRINT_TAIL = 6;

/**
 * The row's second line: the model, and for a twin alias the fingerprint's end too; none when the
 * model only repeats the alias.
 */
export function deviceSubtitle(device: Device, all: Device[]): string | undefined {
  const twins = all.filter(other => other.alias === device.alias).length > 1;
  if (!twins) {
    return device.deviceModel === device.alias ? undefined : device.deviceModel;
  }
  return copy.twinDevice(device.deviceModel, device.fingerprint.slice(-FINGERPRINT_TAIL));
}

export function PickDevice({
  devices,
  onPick,
  onOthers,
  searching = false,
  noOthers = false,
}: {
  devices: Device[];
  /** Absent while a send runs: the rows show, and a tap does nothing. */
  onPick?: (device: Device) => void;
  /** «Other Devices…», the last row under the saved devices (#670); absent for a search's list. */
  onOthers?: () => void;
  /** «Other Devices…» searches: its line shows in place of the rows (#670). */
  searching?: boolean;
  /** «Other Devices…» found no other device: a line says so under the saved ones (#670). */
  noOthers?: boolean;
}) {
  if (searching) {
    return (
      <Text accessibilityLiveRegion="polite" style={shared.text}>
        {copy.searching}
      </Text>
    );
  }
  // Any number of receivers: the rows page with the native pager, never run off the screen (#548).
  return (
    <PagedList caption={copy.devices} note={noOthers ? copy.noOtherDevices : undefined}>
      {devices.map(device => (
        <ListRow
          key={device.fingerprint}
          title={device.alias}
          subtitle={deviceSubtitle(device, devices)}
          onPress={onPick ? () => onPick(device) : undefined}
        />
      ))}
      {onOthers && (
        <ListRow key="others" title={copy.otherDevices} trailing={<Chevron />} onPress={onOthers} />
      )}
    </PagedList>
  );
}

/** «Send Page» and «Send Selection»'s own screen: the list, and × to close with nothing sent. */
export function PickView({
  title,
  devices,
  onPick,
  onOthers,
  searching,
  noOthers,
  onClose,
}: {
  title: string;
  devices: Device[];
  onPick: (device: Device) => void;
  onOthers?: () => void;
  searching?: boolean;
  noOthers?: boolean;
  onClose: () => void;
}) {
  return (
    <View style={shared.screen}>
      <TitleBar title={title} onClose={onClose} />
      <PickDevice devices={devices} onPick={onPick} onOthers={onOthers} searching={searching} noOthers={noOthers} />
    </View>
  );
}

/**
 * «Send Selection»'s choice (#307): the receiver, the «Send as Image» switch, which works at any
 * time, and, while it is off, the recognized text in an editable field with its hint under it, then
 * «Send». The title bar's Close, or Back, cancels: no second Cancel button beside it (#307).
 * `kind` null while the lasso is read: only the reading line shows.
 */
export function SelectionView({
  device,
  kind,
  text,
  onKind,
  onText,
  onSend,
  onCancel,
}: {
  device: Device;
  kind: SendKind | null;
  text: string;
  onKind: (kind: SendKind) => void;
  onText: (text: string) => void;
  onSend: () => void;
  onCancel: () => void;
}) {
  return (
    <View style={shared.screen}>
      <TitleBar title={copy.sendSelection} onClose={onCancel} />
      <Text style={shared.text}>{copy.sendTo(device.alias)}</Text>
      {kind === null ? (
        <Text accessibilityLiveRegion="polite" style={shared.text}>
          {copy.readingText}
        </Text>
      ) : (
        <>
          <RowGroup>
            <SwitchRow
              title={copy.asImage}
              subtitle={copy.asImageHint}
              value={kind === 'image'}
              onChange={on => onKind(on ? 'image' : 'text')}
            />
          </RowGroup>
          {kind === 'text' && (
            // The hint sits right under the field it explains, closer to it than to Send (#307).
            <View style={styles.field}>
              <TextInput
                accessibilityLabel={copy.textPreview}
                value={text}
                onChangeText={onText}
                placeholder={copy.textPreview}
                placeholderTextColor={metrics.placeholder}
                selectionColor={metrics.selection}
                multiline
                style={[shared.outline, shared.text, styles.preview]}
              />
              <Text style={shared.hint}>{copy.textPreviewHint}</Text>
            </View>
          )}
          <Button
            label={copy.send}
            kind="primary"
            disabled={kind === 'text' && text.trim() === ''}
            onPress={onSend}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: {
    minHeight: metrics.controlHeight * 2,
    paddingHorizontal: metrics.controlPadding,
    textAlignVertical: 'top',
  },
  field: {gap: metrics.controlGap},
});
