/**
 * The space Lasso Actions keeps on the tablet, for its Settings' Storage group (#645). Its private
 * folder holds the settings and picks, the downloads of an insert, the
 * search cache, and the saved images and thumbnails in their subfolders; the stickers it makes sit in
 * shared storage and the developer tool's requests in `.data/plugin/`, and the shared folder's pack
 * store and files, item by item. Free empties what comes back by itself or by a download (the saved
 * images, downloads, thumbnails, search cache and requests); the settings, the
 * stickers the person made and the shared folder, which other tools read, stay. The Image Editing
 * module's places follow (src/image-editing/storage.ts, #717); its saved edit input is a folder
 * inside the requests', so the requests place leaves it out.
 */
import {sharedFolderPlaces} from '@ink-tools/pack-store';
import {fail, type Result} from '@ink-tools/sn-adapter/official';
import type {StoragePlaceLabel} from '@ink-tools/ui-kit';
import {ACTION_HOME} from './actions';
import {DEBUG_FOLDER} from './image-editing/debug';
import {
  freeImageStorage,
  IMAGE_PLACE_LABELS,
  measureImageStorage,
} from './image-editing/storage';
import {copy} from './copy';
import {PICTURES_FOLDER} from './library';
import {
  forgetStoredThumbs,
  freeRebuildable,
  measureWithPrivate,
  pluginFolder,
  SEARCH_CACHE_FILE,
  stickersDir,
  TEMPORARY_PREFIX,
  thumbDir,
  type StoragePlace,
  type StoragePort,
  type StorageReport,
} from './profile';

const isSettings = (name: string) => name.endsWith('.json') && name !== SEARCH_CACHE_FILE;

/** The places in the private folder. */
function privatePlaces(privateDir: string): StoragePlace[] {
  return [
    {label: copy['storage.settings'], folder: privateDir, rebuildable: false, names: isSettings},
    {label: copy['settings.pictures'], folder: `${privateDir}/${PICTURES_FOLDER}`, rebuildable: true},
    {label: copy['storage.downloads'], folder: privateDir, rebuildable: true, names: name => name.startsWith(TEMPORARY_PREFIX)},
    {label: copy['storage.thumbnails'], folder: thumbDir(privateDir), rebuildable: true},
    {label: copy['storage.searchCache'], folder: privateDir, rebuildable: true, names: name => name === SEARCH_CACHE_FILE},
  ];
}

/** The places elsewhere: the stickers in shared storage, the developer tool's requests and the shared folder. */
function otherPlaces(): StoragePlace[] {
  const stickers = stickersDir();
  return [
    ...(stickers ? [{label: copy['storage.stickers'], folder: stickers, rebuildable: false}] : []),
    {label: copy['storage.requests'], folder: ACTION_HOME, rebuildable: true, names: name => name !== DEBUG_FOLDER},
    ...sharedFolderPlaces({packs: copy['storage.packs'], files: copy['storage.shared']}),
  ];
}

/** Every place's name, for the rows the group holds while it measures. */
export const lassoPlaceLabels = (): StoragePlaceLabel[] =>
  [...privatePlaces(''), ...otherPlaces()].map(({label, rebuildable}) => ({label, rebuildable}));

/** Each place's size; a private folder the host does not name leaves each private place not measured, never 0 KB. */
export async function measureLassoStorage(
  privateDir: () => Promise<Result<string>> = pluginFolder,
  port?: StoragePort,
): Promise<StorageReport> {
  return measureWithPrivate(await privateDir(), privatePlaces, otherPlaces(), port);
}

/** Empties the rebuildable places; the settings, the stickers and the shared folder stay. */
export async function freeLassoStorage(
  privateDir: () => Promise<Result<string>> = pluginFolder,
  port?: StoragePort,
) {
  const dir = await privateDir();
  const freed = await freeRebuildable([...(dir.ok ? privatePlaces(dir.value) : []), ...otherPlaces()], port);
  // The thumbnails it remembers are gone: the next grid lists the folder again.
  forgetStoredThumbs();
  return freed;
}

/** Every place of the Storage group: Lasso Actions' own, then the Image Editing module's (#717). */
export const allPlaceLabels = (): StoragePlaceLabel[] => [...lassoPlaceLabels(), ...IMAGE_PLACE_LABELS];

/** Both reports in one, in `allPlaceLabels`' order. */
export async function measureAllStorage(
  lasso: () => Promise<StorageReport> = () => measureLassoStorage(),
  image: () => Promise<StorageReport> = () => measureImageStorage(),
): Promise<StorageReport> {
  const own = await lasso();
  const images = await image();
  return {items: [...own.items, ...images.items], total: own.total + images.total, unread: own.unread + images.unread};
}

/** Frees Lasso Actions' places, then the module's; a failure names the bytes freed before it. */
export async function freeAllStorage(
  lasso: () => ReturnType<typeof freeLassoStorage> = () => freeLassoStorage(),
  image: () => ReturnType<typeof freeImageStorage> = () => freeImageStorage(),
): ReturnType<typeof freeLassoStorage> {
  const own = await lasso();
  if (!own.ok) {
    return own;
  }
  const images = await image();
  if (!images.ok) {
    return fail(images.code, `${images.message} (freed ${own.value.freedBytes} bytes before it)`);
  }
  return {ok: true, value: {freedBytes: own.value.freedBytes + images.value.freedBytes, removed: own.value.removed + images.value.removed}};
}
