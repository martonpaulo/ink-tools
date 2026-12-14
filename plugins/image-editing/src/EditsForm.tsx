/**
 * Image Editing's Settings (#136): ui-kit's two panes (#719), by the editor's tabs (#672, design
 * 6.4): one section per tab with a toggle per edit it shows, the Style tab's with one per style of
 * the Styles grid too (#133), then the history pill's edits, each a ui-kit `SwitchRow` (#274),
 * the space it keeps (#645), About and, behind its switch, the Developer Tools, which hold the
 * debug switch that saves each edit's input (#134, #766), off by default. The view owns Back and
 * the ×.
 */
import React from 'react';
import {
  RowGroup,
  SplitSettings,
  useDeveloperTools,
  useStorageGroup,
  SwitchRow,
  type ConfirmAsk,
  type DeveloperToolsPort,
  type StorageFree,
  type StorageMeasure,
} from '@ink-tools/ui-kit';
import {DEVELOPER_TOOLS} from './developerTools';
import {confirm} from '@ink-tools/sn-adapter/official';
import plugin from '../PluginConfig.json';
import {
  EDITS,
  EditId,
  RetouchSettings,
  setEdit,
  setStyle,
  STYLES,
} from './edits';
import {EDITOR_TABS, HISTORY_EDITS} from './editor';
import {copy} from './copy';
import {setDebug} from './debug';
import {DEVICE} from './edit';
import {
  freeImageStorage,
  IMAGE_PLACE_LABELS,
  measureImageStorage,
} from './storage';

export type EditsFormProps = {
  settings: RetouchSettings;
  onChange: (next: RetouchSettings) => void;
  /** Closes the plugin view. */
  onClose: () => void;
  /** The native side of the debug switch (#134); the device's by default. */
  debugDeps?: Pick<typeof DEVICE, 'native' | 'log'>;
  /** The Storage group's measure, free and confirm dialog (#645); tests pass fakes. */
  measureStorage?: StorageMeasure;
  freeStorage?: StorageFree;
  ask?: ConfirmAsk;
  /** The Developer Tools' store, log and export (#766); tests pass ui-kit's in-memory one. */
  developer?: DeveloperToolsPort;
};

/**
 * The editor's sections of Settings (#136, #672): one per tab, with a switch per edit it shows (the
 * Style tab's with one per style too, #133), then the history pill's edits. A host's Settings lists
 * them as its own (#717).
 */
export function editSections(
  settings: RetouchSettings,
  onChange: (next: RetouchSettings) => void,
) {
  /** One switch per edit of `ids`, in the order the editor shows them. */
  const editRows = (ids: readonly EditId[]) =>
    ids.map(id => (
      <SwitchRow
        key={id}
        title={EDITS.find(edit => edit.id === id)?.name ?? id}
        value={settings.edits[id]}
        onChange={on => onChange(setEdit(settings, id, on))}
      />
    ));
  return [
    ...EDITOR_TABS.map(tab => ({
      key: tab.key,
      label: copy[`tab.${tab.key}`],
      icon: tab.key,
      content: (
        <RowGroup>
          {editRows(tab.edits)}
          {tab.key === 'style' &&
            STYLES.map(style => (
              <SwitchRow
                key={style.id}
                title={style.name}
                value={settings.styles[style.id]}
                onChange={on => onChange(setStyle(settings, style.id, on))}
              />
            ))}
        </RowGroup>
      ),
    })),
    {
      key: 'history',
      label: copy['settings.history'],
      icon: 'history' as const,
      content: <RowGroup>{editRows(HISTORY_EDITS)}</RowGroup>,
    },
  ];
}

/**
 * «Save Edit Input», a test option, so it lives in the Developer Tools and turns off with them
 * (#134, #766): its row and what turning the tools off does, for a host's `useDeveloperTools`.
 */
export function saveEditInput(
  settings: RetouchSettings,
  onChange: (next: RetouchSettings) => void,
  debugDeps: Pick<typeof DEVICE, 'native' | 'log'> = DEVICE,
) {
  const turnDebug = async (on: boolean) =>
    onChange(await setDebug(settings, on, debugDeps.native, debugDeps.log));
  return {
    row: <SwitchRow title={copy['settings.debugSave']} subtitle={copy['note.debugSave']} value={settings.debug} onChange={turnDebug} />,
    onTurnOff: () => {
      if (settings.debug) {
        turnDebug(false);
      }
    },
  };
}

export function EditsForm({
  settings,
  onChange,
  onClose,
  debugDeps = DEVICE,
  measureStorage = measureImageStorage,
  freeStorage = freeImageStorage,
  ask = confirm,
  developer = DEVELOPER_TOOLS,
}: EditsFormProps): React.JSX.Element {
  const debugSave = saveEditInput(settings, onChange, debugDeps);
  const developerSections = useDeveloperTools({
    config: plugin,
    tools: developer,
    log: debugDeps.log,
    rows: debugSave.row,
    onTurnOff: debugSave.onTurnOff,
  });
  // A RowGroup element, so the column splits its rows over pages (#645).
  const storage = useStorageGroup({
    tool: copy.title,
    measure: measureStorage,
    free: freeStorage,
    ask,
    places: IMAGE_PLACE_LABELS,
    log: debugDeps.log,
    // The section's bar says «Storage» (#705).
    captioned: false,
  });
  const sections = [
    ...editSections(settings, onChange),
    {key: 'storage', label: copy['settings.storage'], icon: 'storage' as const, content: storage},
    ...developerSections,
  ];
  // Two panes, as the tablet's own Settings (#668, #719); each section's page fits one screen (#715).
  return (
    <SplitSettings title={copy.title} sections={sections} onClose={onClose} />
  );
}
