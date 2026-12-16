/**
 * The space Device Link keeps on the tablet, for its Settings' Storage group (#645): in its private
 * folder, the settings, the pairing, its own identity and the ledger of edit ids (#888), kept; in
 * `tmp`, the items received and not placed yet, the last picture placed and a send's PNG while it runs, kept, as a pending item is
 * the person's own; and Ink Pages' requests in `.data/plugin/` (`EDITOR_FOLDER`), which Free
 * empties, as Ink Pages writes each request again; and the shared folder's pack store and files,
 * item by item, kept, as other tools read them. Each folder is listed by `RelayLocalSend`'s
 * `listSizes`, files only, so `tmp` is never counted in the private folder.
 */
import {sharedFolderPlaces} from '@ink-tools/pack-store';
import {freeRebuildable, measureWithPrivate, type StoragePlace, type StorageReport} from '@ink-tools/plugin-files';
import type {StoragePlaceLabel} from '@ink-tools/ui-kit';
import {getPluginDirPath, type Result} from '@ink-tools/sn-adapter/official';
import {copy} from './copy';
import {EDITOR_FOLDER} from './editor/operations';
import type {Relay} from './native';
import {tempDir} from './send/sendPng';

const EDITOR: StoragePlace = {label: copy.storageEditor, folder: EDITOR_FOLDER.replace(/\/+$/, ''), rebuildable: true};

/** The places outside the private folder: Ink Pages' requests and the shared folder. */
const OTHER: StoragePlace[] = [EDITOR, ...sharedFolderPlaces({packs: copy.storagePacks, files: copy.storageShared})];

/** The places in the private folder. */
function privatePlaces(privateDir: string): StoragePlace[] {
  return [
    {label: copy.storageSettings, folder: privateDir, rebuildable: false},
    {label: copy.storageReceived, folder: tempDir(privateDir), rebuildable: false},
  ];
}

/** Every place's name, for the rows the group holds while it measures. */
export const LINK_PLACE_LABELS: StoragePlaceLabel[] = [...privatePlaces(''), ...OTHER].map(({label, rebuildable}) => ({label, rebuildable}));

const portOf = (native: Relay) => ({listSizes: native.listSizes, deleteFile: native.remove});

/** Each place's size; a private folder the host does not name leaves each private place not measured, never 0 KB. */
export async function measureLinkStorage(
  native: Relay,
  privateDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<StorageReport> {
  return measureWithPrivate(await privateDir(), privatePlaces, OTHER, portOf(native));
}

/** Empties Ink Pages' requests; the settings, the pairing, the received items and the shared folder stay. */
export function freeLinkStorage(native: Relay) {
  return freeRebuildable(OTHER, portOf(native));
}
