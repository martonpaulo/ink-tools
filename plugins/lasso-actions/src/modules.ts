/**
 * Lasso Actions' modules (#306), one row each: its id, its title in Settings and its lasso buttons.
 * A module that is off registers no button. Lookup, Headings (#252), Merge (#712), Break Apart (#848), Restyle (#877) and Image Editing (#717, moved from its own plugin) are built, and
 * each other module adds a row here when it is built; the lasso «Convert to Text» was removed for
 * the tablet's own «Recognize as Text» (#609), and Collection was removed unshipped (#741). A switch a newer build wrote for a module this build does not know is
 * kept in the settings file (src/settings.ts), never dropped.
 */
import {
  BUTTONS,
  lookupStates,
  statesChanged,
  syncStates,
  type ButtonDeps,
  type ButtonState,
  type Listed,
  type PluginButton,
} from './buttons';
import {copy} from './copy';
import {HEADING_BUTTONS} from './headings/buttons';
import {IMAGE_EDITING_BUTTONS} from './image-editing/buttons';
import {BREAK_APART_BUTTONS} from './breakApart/buttons';
import {MERGE_BUTTONS} from './merge/buttons';
import {RESTYLE_BUTTONS} from './restyle/buttons';
import {SWITCH_KEYS, type LassoSettings, type LookupSettings} from './settings';

import type {ModuleId} from './moduleIds';

export {MODULE_IDS, type ModuleId} from './moduleIds';

export type ModuleRow = {
  id: ModuleId;
  title: string;
  note: string;
  buttons: readonly PluginButton[];
};

export const MODULES: readonly ModuleRow[] = [
  {
    id: 'lookup',
    title: copy['module.lookup'],
    note: copy['module.lookupNote'],
    buttons: BUTTONS,
  },
  {
    id: 'headings',
    title: copy['module.headings'],
    note: copy['module.headingsNote'],
    buttons: HEADING_BUTTONS,
  },
  {
    id: 'merge',
    title: copy['module.merge'],
    note: copy['module.mergeNote'],
    buttons: MERGE_BUTTONS,
  },
  {
    id: 'breakApart',
    // One copy value names the button and its module (#848).
    title: copy['button.breakApart'],
    note: copy['module.breakApartNote'],
    buttons: BREAK_APART_BUTTONS,
  },
  {
    id: 'restyle',
    title: copy['module.restyle'],
    note: copy['module.restyleNote'],
    buttons: RESTYLE_BUTTONS,
  },
  {
    id: 'imageEditing',
    title: copy['module.imageEditing'],
    note: copy['module.imageEditingNote'],
    buttons: IMAGE_EDITING_BUTTONS,
  },
];

/**
 * Lookup's settings as its buttons should follow them: as saved while the module is on, and with
 * every switch off while it is off, so turning the module off removes every one of its buttons and
 * turning it on again brings back the ones that were on.
 */
export function activeLookup(
  modules: Record<ModuleId, boolean>,
  lookup: LookupSettings,
): LookupSettings {
  if (modules.lookup) {
    return lookup;
  }
  return {
    ...lookup,
    ...Object.fromEntries(SWITCH_KEYS.map(key => [key, false])),
    directions: Object.fromEntries(
      Object.keys(lookup.directions).map(id => [id, false]),
    ),
  };
}

/**
 * Every module's buttons and whether each should be registered: Lookup's follow their own switches
 * while the module is on; every other module's buttons follow the module's switch alone.
 */
export function moduleStates(
  settings: LassoSettings,
  languages: Listed = null,
): ButtonState[] {
  return MODULES.flatMap(row =>
    row.id === 'lookup'
      ? lookupStates(activeLookup(settings.modules, settings.lookup), languages)
      : row.buttons.map(button => ({
          button,
          on: settings.modules[row.id],
        })),
  );
}

/** At start-up: every module's buttons follow the saved switches and My Languages (#726). */
export function syncModules(
  settings: LassoSettings,
  deps?: ButtonDeps,
  languages: Listed = null,
): Promise<void> {
  return syncStates(moduleStates(settings, languages), deps);
}

/** The Settings path: the buttons follow the switches, then each missing permission is asked. */
export function modulesChanged(
  settings: LassoSettings,
  deps?: ButtonDeps,
  languages: Listed = null,
): Promise<void> {
  return statesChanged(moduleStates(settings, languages), deps);
}
