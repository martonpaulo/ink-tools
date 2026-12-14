/**
 * The space Image Editing keeps on the tablet, for its Settings' Storage group (#645): in its working
 * folder, the undo history (`history.json` and the states it names) and the style choices
 * (`styles.json`), kept, and every other picture there, the previews an edit or the Styles grid
 * made, which Free removes; and the saved edit input of the debug switch in `.data/plugin/`, which
 * Free removes too. Lasso Actions' Storage group lists these places after its own, which hold the
 * shared folder's (src/storage.ts, #717). A history that cannot be read names nothing for sure, so the working folder is
 * then shown as not measured and Free leaves it, as the session sweep does (`orphans.ts`).
 */
import {
  freeRebuildable,
  measureWithPrivate,
  type StoragePlace,
  type StorageReport,
} from '@ink-tools/plugin-files';
import type {StoragePlaceLabel} from '@ink-tools/ui-kit';
import {fail, MODULE_CODE, type Result} from '@ink-tools/sn-adapter/official';
import {copy} from './copy';
import {DEBUG_DIR} from './debug';
import {DEVICE, historyPath} from './edit';
import type {RetouchNative} from './native';
import {namedIn} from './orphans';
import {stylesPath} from './styles';

export type StorageDeps = {
  workDir: () => Promise<Result<string>>;
  native: Pick<RetouchNative, 'readText' | 'listSizes' | 'deleteFile'>;
};

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const DEBUG: StoragePlace = {label: copy['storage.debug'], folder: DEBUG_DIR, rebuildable: true};

/** The place outside the working folder: the saved edit input. */
const OTHER: StoragePlace[] = [DEBUG];

/** The working folder's places, split by the names the history keeps. */
function workPlaces(work: string, named: ReadonlySet<string>): StoragePlace[] {
  const history = nameOf(historyPath(work));
  const styles = nameOf(stylesPath(work));
  return [
    {label: copy['storage.history'], folder: work, rebuildable: false, names: name => name === history || named.has(name)},
    {label: copy['storage.styles'], folder: work, rebuildable: false, names: name => name === styles},
    {label: copy['storage.previews'], folder: work, rebuildable: true, names: name => name.endsWith('.png') && !named.has(name)},
  ];
}

/** Every place's name, for the rows the group holds while it measures. */
export const IMAGE_PLACE_LABELS: StoragePlaceLabel[] = [...workPlaces('', new Set()), ...OTHER].map(({label, rebuildable}) => ({
  label,
  rebuildable,
}));

/** The working folder's places, or why they cannot be told apart. */
async function places(deps: StorageDeps): Promise<{own: StoragePlace[]; problem: string | null}> {
  const work = await deps.workDir();
  if (!work.ok) {
    return {own: [], problem: work.message};
  }
  const named = await namedIn(work.value, deps.native);
  return named
    ? {own: workPlaces(work.value, named), problem: null}
    : {own: [], problem: `${historyPath(work.value)} cannot be read as a history; the working folder is kept`};
}

const portOf = (native: StorageDeps['native']) => ({listSizes: native.listSizes, deleteFile: native.deleteFile});

/**
 * Each place's size; a working folder that cannot be read, or whose history cannot be, leaves each
 * of its places not measured, never 0 KB.
 */
export async function measureImageStorage(deps: StorageDeps = DEVICE): Promise<StorageReport> {
  const {own, problem} = await places(deps);
  const dir: Result<string> = problem === null ? {ok: true, value: ''} : fail(MODULE_CODE, problem);
  // Not read: the working folder's places by name only, each listed as not measured.
  return measureWithPrivate(dir, () => (problem === null ? own : workPlaces('', new Set())), OTHER, portOf(deps.native));
}

/** Removes the previews and the saved edit input; the undo history, the style choices and the shared folder stay. */
export async function freeImageStorage(deps: StorageDeps = DEVICE) {
  const {own, problem} = await places(deps);
  const freed = await freeRebuildable([...own, DEBUG], portOf(deps.native));
  if (problem !== null && freed.ok) {
    return fail(MODULE_CODE, `${problem} (freed ${freed.value.freedBytes} bytes of saved edit input)`);
  }
  return freed;
}
