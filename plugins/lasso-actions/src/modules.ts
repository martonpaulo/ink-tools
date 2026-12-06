/**
 * Lasso Actions' modules (#306), one row each: its id, its title in Settings and its lasso buttons.
 * A module that is off registers no button. Lookup, Headings (#252), Collection (#249) and Merge (#712)
 * are built, and each other module adds a row here when it is built; the lasso «Convert to Text» was
 * removed for the tablet's own «Recognize as Text» (#609). A switch a newer build wrote for a module this build does not know is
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
import {COLLECTION_BUILT} from './collection/built';
import {COLLECTION_BUTTONS} from './collection/buttons';
import {HEADING_BUTTONS} from './headings/buttons';
import {MERGE_BUTTONS} from './merge/buttons';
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
    id: 'collection',
    title: copy['module.collection'],
    note: copy['module.collectionNote'],
    buttons: COLLECTION_BUTTONS,
  },
  {
    id: 'merge',
    title: copy['module.merge'],
    note: copy['module.mergeNote'],
    buttons: MERGE_BUTTONS,
  },
];

/** Whether this build has the module: Collection only in a build with it (#671), every other always. */
const isBuilt = (id: ModuleId, collectionBuilt: boolean): boolean =>
  id !== 'collection' || collectionBuilt;

/** The modules this build has, one Settings switch each (#671). */
export function builtModules(
  collectionBuilt: boolean = COLLECTION_BUILT,
): readonly ModuleRow[] {
  return MODULES.filter(row => isBuilt(row.id, collectionBuilt));
}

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
 * while the module is on; every other module's buttons follow the module's switch alone. A module
 * this build leaves out registers none, and removes the ones an earlier build registered (#671).
 */
export function moduleStates(
  settings: LassoSettings,
  collectionBuilt: boolean = COLLECTION_BUILT,
  languages: Listed = null,
): ButtonState[] {
  return MODULES.flatMap(row =>
    row.id === 'lookup'
      ? lookupStates(activeLookup(settings.modules, settings.lookup), languages)
      : row.buttons.map(button => ({
          button,
          on: settings.modules[row.id] && isBuilt(row.id, collectionBuilt),
        })),
  );
}

/** At start-up: every module's buttons follow the saved switches and My Languages (#726). */
export function syncModules(
  settings: LassoSettings,
  deps?: ButtonDeps,
  languages: Listed = null,
): Promise<void> {
  return syncStates(moduleStates(settings, undefined, languages), deps);
}

/** The Settings path: the buttons follow the switches, then each missing permission is asked. */
export function modulesChanged(
  settings: LassoSettings,
  deps?: ButtonDeps,
  languages: Listed = null,
): Promise<void> {
  return statesChanged(moduleStates(settings, undefined, languages), deps);
}
