import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Text} from 'react-native';
import {showToast} from '@ink-tools/ui-kit/toast';
import {confirm} from '@ink-tools/sn-adapter/official';
import {Button, ChoiceList, ConfirmedRow, knownFailureLine, shared, RowGroup, SplitSettings, StorageGroup, SwitchRow, useDeveloperTools, WORKING_TEXT} from '@ink-tools/ui-kit';
import type {ConfirmAsk, DeveloperToolsPort, NeedResult, SettingsSection, StorageFree, StorageMeasure} from '@ink-tools/ui-kit';
import {DEVELOPER_TOOLS} from './developerTools';
import {copy} from './copy';
import {Device} from './localsend/protocol';
import {Relay} from './native';
import {ALIAS, noteHost} from './run';
import {onBackgroundSwitch, setBackground} from './receive/background';
import {requestSettings} from './receive/session';
import {discoverDevices} from './send/sendPng';
import {INSERT_BUTTONS, syncInsertButtons, turnInsertSwitch} from './insert/buttons';
import {freeLinkStorage, LINK_PLACE_LABELS, measureLinkStorage} from './storage';
import {canSignIn, HandoverPorts, relayPorts} from './handover/handover';
import {HandoverView} from './handover/HandoverView';
import {checkLinkNeeds} from './needs';
import plugin from '../PluginConfig.json';
import {
  BACKGROUND_DEFAULT,
  forget,
  INSERT_DEFAULT,
  InsertSwitch,
  ownFingerprint,
  loadSettings,
  renamed,
  savedDevices,
  trusted,
  saveSettings,
  Settings,
} from './settings/device';

/** Why each insert switch was put back (#861); a switch with no problem has none. */
export type InsertProblems = Partial<Record<InsertSwitch, string>>;

/** Searches after the first one that opening Settings runs while it finds no receiver (#568). */
export const OPENING_RETRIES = 1;

/** Two receivers with one alias are told apart by their address (Plan › Review focus). */
export function deviceLabel(device: Device, all: Device[]): string {
  const twins = all.filter(other => other.alias === device.alias).length;
  return twins > 1 ? `${device.alias} · ${device.ip}` : device.alias;
}

/**
 * The devices a label is judged against: the saved and the found, one entry per fingerprint, so one
 * Mac reads the same in «Saved Devices» and in «Show First When Sending» (#670).
 */
export function labelPool(saved: Device[], found: Device[] | null): Device[] {
  const seen = new Set<string>();
  return [...saved, ...(found ?? [])].filter(device => {
    if (seen.has(device.fingerprint)) {
      return false;
    }
    seen.add(device.fingerprint);
    return true;
  });
}

/**
 * `afterEmptySend`: a send's own search found no receiver (#638, #639). The view says nothing was
 * sent and shows that result at once, with no second search; «Search Again» still searches.
 */
export function SettingsView({
  native,
  close,
  afterEmptySend = false,
  ask = confirm,
  checkNeeds = checkLinkNeeds,
}: {
  native: Relay;
  close: () => void;
  afterEmptySend?: boolean;
  /** The confirm dialog of «Remove»: the host's, unless a test passes its own (#670). */
  ask?: ConfirmAsk;
  /** What «Receive in the Background» needs (#866), checked as the view opens; tests pass a fake. */
  checkNeeds?: () => Promise<NeedResult[]>;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(afterEmptySend ? [] : null);
  // Why an insert switch could not be turned, in its own row until it is turned again (#861).
  const [insertProblems, setInsertProblems] = useState<InsertProblems>({});
  // One function per native, so the Storage group measures once, not on each render (#645).
  const measureStorage = useCallback(() => measureLinkStorage(native), [native]);
  const freeStorage = useCallback(() => freeLinkStorage(native), [native]);
  // One set of ports per native, so an open handover page is not started again on each render (#714).
  const handover = useMemo(() => relayPorts(native), [native]);
  // The background receive's needs as the view opened (#866): a refused one is its switch's status line.
  const [receiveNeeds, setReceiveNeeds] = useState<NeedResult[]>([]);
  useEffect(() => {
    let live = true;
    checkNeeds().then(
      answer => live && setReceiveNeeds(answer),
      error => console.log(`Relay: settings: needs: ${String(error)}`),
    );
    return () => {
      live = false;
    };
  }, [checkNeeds]);

  const search = useCallback(
    async (current: Settings, retries = 0) => {
      setDevices(null);
      const sender = {alias: ALIAS, fingerprint: await ownFingerprint(native, current)};
      let found = await discoverDevices(native, sender);
      // The first search on opening found no receiver that «Search Again» found at once (#568):
      // it searches once more before «No LocalSend device found».
      // Only an empty answer is searched again; a failed search shows its failure at once.
      for (let left = retries; left > 0 && found.ok && found.value.length === 0; left--) {
        found = await discoverDevices(native, sender);
      }
      setDevices(found.ok ? found.value : []);
      // The chosen receiver, renamed since, is named as it is now (#98); read again first, so a
      // switch turned meanwhile is kept.
      const fresh = found.ok ? renamed(await loadSettings(native), found.value) : null;
      if (fresh !== null) {
        // The saved list too, so a saved device that is not the last pick shows its new alias at once (#98).
        setSettings(shown => (shown === null ? shown : {...shown, pins: fresh.pins, saved: fresh.saved, last: fresh.last}));
        saveSettings(native, fresh);
      }
    },
    [native],
  );

  useEffect(() => {
    loadSettings(native).then(loaded => {
      setSettings(loaded);
      if (!afterEmptySend) {
        search(loaded, OPENING_RETRIES);
      }
    });
  }, [native, search, afterEmptySend]);

  // A background receive that ended («Stop», or a receiver that could not start) reads off here too.
  useEffect(
    () =>
      onBackgroundSwitch(on =>
        setSettings(current => (current === null ? current : {...current, background: on})),
      ),
    [],
  );

  const choose = (device: Device) => {
    if (settings === null) {
      return;
    }
    const next = trusted(settings, device);
    setSettings(next);
    saveSettings(native, next);
  };

  // «Remove» on a saved device, once confirmed (#670): read again first, so a switch turned
  // meanwhile is kept.
  const remove = async (device: Device) => {
    const next = forget(await loadSettings(native), device);
    setSettings(shown => (shown === null ? shown : {...shown, pins: next.pins, saved: next.saved, last: next.last}));
    saveSettings(native, next);
  };

  // «Receive in the Background» (#289): saved, then the receiver starts or stops at once.
  const switchBackground = (on: boolean) => {
    if (settings === null) {
      return;
    }
    setSettings({...settings, background: on});
    // The switch is turned in Settings, so Settings stays in front of the receive it starts, also
    // when this view followed a tap's receive and no Settings press is held (#559).
    if (on) {
      requestSettings();
    }
    const onItem = showToast;
    setBackground({native, host: noteHost, alias: ALIAS, onItem}, on).then(saved => {
      if (!saved) {
        // Not saved: the switch shows what is saved.
        setSettings(current => (current === null ? current : {...current, background: !on}));
      } else if (on) {
        // Turning it on asks the permissions: a refusal is its status line now, not at the next opening (#866).
        checkNeeds().then(setReceiveNeeds, error => console.log(`Relay: settings: needs: ${String(error)}`));
      }
    });
  };

  // An insert button's switch (#710): the button follows it at once; a failure puts the switch
  // back to what the tablet holds and says why in its own row, never only in a toast that leaves (#861).
  const switchInsert = async (key: InsertSwitch, on: boolean) => {
    setInsertProblems(current => ({...current, [key]: undefined}));
    setSettings(shown => (shown === null ? shown : {...shown, [key]: on}));
    const shown = await turnInsertSwitch(key, on, {
      load: () => loadSettings(native),
      save: next => saveSettings(native, next),
      sync: syncInsertButtons,
    });
    if (shown.problem !== null) {
      setSettings(current => (current === null ? current : {...current, [key]: shown.on}));
      const problem = shown.problem;
      setInsertProblems(current => ({...current, [key]: problem}));
    }
  };

  return (
    <SettingsForm
      settings={settings}
      devices={devices}
      nothingSent={afterEmptySend}
      onChoose={choose}
      onRemove={remove}
      ask={ask}
      measureStorage={measureStorage}
      freeStorage={freeStorage}
      handover={handover}
      onSearch={() => settings !== null && search(settings)}
      onBackground={switchBackground}
      onInsert={switchInsert}
      insertProblems={insertProblems}
      receiveNeeds={receiveNeeds}
      onClose={close}
    />
  );
}

/**
 * Settings (#307, #289) in ui-kit's two panes, one section per kind (#715, #710): Devices, the saved
 * devices a send lists, each with «Remove» behind a confirm (#670), then the receivers found, the one
 * listed first on the next send chosen, named as its row is, and «Search Again»; Receiving, with
 * «Receive in the Background» and its note; Toolbar Buttons; Connect an Account, whose
 * page sends a token from the phone (#714); Storage; About. Until the saved values are read
 * (`settings` null) the whole form shows, the switch at its default, off, grey and not acting, as
 * every plugin's settings do (owner D101 A, D152 A, #528); `devices` is null while the search runs.
 */
export function SettingsForm({
  settings,
  devices,
  nothingSent = false,
  onChoose,
  onRemove,
  ask = confirm,
  measureStorage,
  freeStorage,
  handover,
  onSearch,
  onBackground,
  onInsert,
  insertProblems = {},
  receiveNeeds = [],
  onClose,
  developer = DEVELOPER_TOOLS,
}: {
  /** The Developer Tools' store, log and export (#766); tests pass ui-kit's in-memory one. */
  developer?: DeveloperToolsPort;
  settings: Settings | null;
  devices: Device[] | null;
  /** A send found no receiver: the empty result says that nothing was sent (#638). */
  nothingSent?: boolean;
  onChoose: (device: Device) => void;
  /** A saved device's «Remove», once confirmed (#670). */
  onRemove: (device: Device) => void;
  /** The confirm dialog of «Remove»: the host's, unless a test passes its own (#670). */
  ask?: ConfirmAsk;
  /** The Storage group's measure and free (#645); without them, as in a test of the other rows, it is left out. */
  measureStorage?: StorageMeasure;
  freeStorage?: StorageFree;
  /** «Connect an Account»'s page on the Wi-Fi (#714); without it, as in a test of the other rows, it is left out. */
  handover?: HandoverPorts;
  onSearch: () => void;
  onBackground: (on: boolean) => void;
  /** An insert button's switch turned (#710). */
  onInsert: (key: InsertSwitch, on: boolean) => void;
  /** Why an insert switch was put back, shown in its row until it is turned again (#861). */
  insertProblems?: InsertProblems;
  /** The background receive's needs (#866): a missing one is the switch's status line while it is on. */
  receiveNeeds?: readonly NeedResult[];
  onClose: () => void;
}) {
  // Not read yet: every row in its place at once, the switch at its default and grey, so nothing
  // moves on e-ink when the file is read and a press never writes over it (D101 A, D152 A).
  const chosen = settings?.last ?? null;
  // About and the Developer Tools behind its switch, last (#766).
  const developerSections = useDeveloperTools({config: plugin, tools: developer, log: line => console.log(`Relay: settings: ${line}`)});
  const pool = labelPool(settings === null ? [] : savedDevices(settings), devices);
  // One section per kind of setting, each fitting one screen, never paging (#715, #710): the
  // devices first, as a send's empty search opens them; they grow with the receivers found.
  const sections: SettingsSection[] = [
    {
      key: 'devices',
      label: copy.devicesSection,
      icon: 'devices',
      grows: true,
      content: (
        <>
          {settings === null ? (
            // In its place before the file is read, so nothing below it moves (D101 A, D152 A).
            <RowGroup caption={copy.savedHeading}>
              <Text style={shared.text}>{WORKING_TEXT}</Text>
            </RowGroup>
          ) : (
            <SavedDevices saved={savedDevices(settings)} pool={pool} onRemove={onRemove} ask={ask} />
          )}
          {devices === null ? (
            <RowGroup caption={copy.searchHeading}>
              <Text style={shared.text}>{copy.searching}</Text>
            </RowGroup>
          ) : devices.length === 0 ? (
            // No receiver: read out when it replaces «Searching»; after a send it is there from the start (#636, #639).
            <RowGroup caption={copy.searchHeading}>
              <Text style={shared.text} accessibilityLiveRegion="polite">
                {nothingSent ? copy.noDeviceNothingSent : copy.noDevice}
              </Text>
            </RowGroup>
          ) : (
            <ChoiceList
              // Any number of receivers: their rows page with the section (#548).
              title={copy.listedFirst}
              choices={devices.map(device => ({
                value: device.fingerprint,
                label: deviceLabel(device, pool),
              }))}
              value={chosen?.fingerprint ?? null}
              note={chosen === null ? undefined : copy.chosen(deviceLabel(chosen, pool))}
              onChange={fingerprint => {
                const device = devices.find(
                  each => each.fingerprint === fingerprint,
                );
                if (device) {
                  onChoose(device);
                }
              }}
            />
          )}
          <Button
            label={copy.searchAgain}
            // Not while the search runs, nor before the settings are read: the press needs them (#528).
            disabled={devices === null || settings === null}
            onPress={onSearch}
          />
        </>
      ),
    },
    {
      key: 'receive',
      label: copy.receiveSection,
      icon: 'receive',
      content: (
        <RowGroup note={copy.receiveInBackgroundNote}>
          <SwitchRow
            title={copy.receiveInBackground}
            subtitle={(settings?.background ? knownFailureLine(receiveNeeds) : null) ?? copy.receiveInBackgroundHint}
            value={settings?.background ?? BACKGROUND_DEFAULT}
            onChange={onBackground}
            disabled={settings === null}
          />
        </RowGroup>
      ),
    },
    {
      // The bar names the page, so its group has no caption of its own (#715).
      key: 'buttons',
      label: copy.insertHeading,
      icon: 'buttons',
      content: (
        // Each insert button exists only while its switch is on (#710); at its default, on, until the file is read.
        <RowGroup note={copy.insertNote}>
          {INSERT_BUTTONS.map(button => (
            <SwitchRow
              key={button.key}
              title={button.name}
              subtitle={insertProblems[button.key]}
              value={settings?.[button.key] ?? INSERT_DEFAULT}
              onChange={on => onInsert(button.key, on)}
              disabled={settings === null}
            />
          ))}
        </RowGroup>
      ),
    },
    // A token pasted on the phone reaches Account Sync with no typing on the tablet (#714, owner D173 B).
    ...(handover
      ? [
          {
            key: 'connect',
            label: copy.connectSection,
            icon: 'connect' as const,
            content: <RowGroup note={copy.connectNote}>{null}</RowGroup>,
            pages: [
              {key: 'todoist', label: copy.connectTodoist, content: <HandoverView ports={handover} provider="todoist" />},
              {
                key: 'google',
                label: copy.connectGoogle,
                // A build without the Google client says so, with no code to scan (#788).
                content: canSignIn('google') ? (
                  <HandoverView ports={handover} provider="google" />
                ) : (
                  <RowGroup note={copy.googleUnavailable}>{null}</RowGroup>
                ),
              },
            ],
          },
        ]
      : []),
    // Without a measure, as in a test of the other rows, the Storage section is left out (#645).
    ...(measureStorage && freeStorage
      ? [
          {
            key: 'storage',
            label: copy.storageSection,
            icon: 'storage' as const,
            content: (
              <StorageGroup
                tool={copy.title}
                measure={measureStorage}
                free={freeStorage}
                ask={ask}
                places={LINK_PLACE_LABELS}
                log={line => console.log(`Relay: settings: ${line}`)}
                captioned={false}
              />
            ),
          },
        ]
      : []),
    ...developerSections,
  ];
  return (
    <SplitSettings
      title={copy.title}
      sections={sections}
      onClose={onClose}
      initial={nothingSent ? 'devices' : undefined}
    />
  );
}

/**
 * The saved devices a send lists (#670), each with «Remove» behind the host's confirm; removing one
 * drops its pin, so its next send is a first send. With none, the line says how one is saved.
 */
function SavedDevices({
  saved,
  pool,
  onRemove,
  ask,
}: {
  saved: Device[];
  /** The saved and the found devices, which a row's label is judged against. */
  pool: Device[];
  onRemove: (device: Device) => void;
  ask: ConfirmAsk;
}) {
  if (saved.length === 0) {
    return (
      <RowGroup caption={copy.savedHeading}>
        <Text style={shared.text}>{copy.noSaved}</Text>
      </RowGroup>
    );
  }
  return (
    <RowGroup caption={copy.savedHeading}>
      {saved.map(device => (
        <ConfirmedRow
          key={device.fingerprint}
          title={deviceLabel(device, pool)}
          label={copy.remove}
          accessibilityLabel={copy.removeLabel(deviceLabel(device, pool))}
          question={copy.removeQuestion(deviceLabel(device, pool))}
          yes={copy.remove}
          onConfirm={() => onRemove(device)}
          ask={ask}
          onAskFailed={detail => console.log(`Relay: settings: confirm failed: ${detail}; asked in the view`)}
        />
      ))}
    </RowGroup>
  );
}
