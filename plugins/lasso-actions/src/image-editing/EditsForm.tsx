/**
 * Image Editing's parts of Lasso Actions' Settings (#136, #717), by the editor's tabs (#672, design
 * 6.4): one page per tab with a toggle per edit it shows, the Style tab's with one per style of
 * the Styles grid too (#133), then the history pill's edits, each a ui-kit `SwitchRow` (#274); and
 * the Developer Tools' debug switch that saves each edit's input (#134, #766), off by default.
 * Lasso Actions' App lists them; its Storage group holds the module's places (src/storage.ts).
 */
import React from 'react';
import {RowGroup, SwitchRow, type SettingsSubPage} from '@ink-tools/ui-kit';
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

/**
 * The editor's pages of Settings (#136, #672): one per tab, with a switch per edit it shows (the
 * Style tab's with one per style too, #133), then the history pill's edits. A host's Settings opens
 * them from its one Image Editing section, so its list of sections still fits the Nomad (#717, #738).
 */
export function editPages(
  settings: RetouchSettings,
  onChange: (next: RetouchSettings) => void,
): SettingsSubPage[] {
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
      label: copy[`settings.${tab.key}`],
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
