/**
 * Image Editing's Storage group (#645): the working folder and the saved edit input over a fake
 * folder, item by item, and Free, which removes the previews and the saved edit input and keeps the
 * undo history, the style choices and the shared folder's pack store and files, which Lasso Actions'
 * own places list (#717).
 */
import {PACK_CONFIG, PACK_STORE_FOLDER} from '@ink-tools/pack-store';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {fail, ok} from '@ink-tools/sn-adapter/official';
import {DEBUG_DIR} from '../../src/image-editing/debug';
import {freeImageStorage, IMAGE_PLACE_LABELS, measureImageStorage, type StorageDeps} from '../../src/image-editing/storage';
import {fakeStorageFolder, type FakeFolders} from '../../../../packages/plugin-files/testing/storage';

type Folders = FakeFolders;

/** The shared folder: one chosen-languages file beside the pack store, whose folder is listed too. */
const SHARED = REGISTRY.storageSharedFolder.folder;
const sharedDisk = (): FakeFolders => ({
  [SHARED]: {'languages.json': 200, [PACK_CONFIG.storeFolder]: 4096},
  [PACK_STORE_FOLDER]: {[PACK_CONFIG.catalogFile]: 500, 'de.pack': 9000},
});

const WORK = '/private/retouch/work';

const HISTORY = JSON.stringify({
  version: 1,
  entries: [{states: [{path: `${WORK}/100-original.png`}, {path: `${WORK}/100-enhance.png`}]}],
});

const disk = (): Folders => ({
  [WORK]: {
    'history.json': 300,
    'styles.json': 50,
    '100-original.png': 40000,
    '100-enhance.png': 30000,
    'preview-200.png': 20000,
    'style-200-line_art.png': 10000,
  },
  [DEBUG_DIR]: {'enhance-200-preview.png': 12000},
  ...sharedDisk(),
});

function fake(files: Folders, history: string | null = HISTORY, workDir = ok(WORK)): StorageDeps & {files: Folders} {
  return {
    files,
    workDir: async () => workDir,
    native: {readText: async () => ok(history), ...fakeStorageFolder(files)},
  };
}

test('measures the undo history, the style choices, the previews and the saved edit input', async () => {
  const report = await measureImageStorage(fake(disk()));
  expect(report.items.map(item => [item.label, 'bytes' in item ? item.bytes : item.failure])).toEqual([
    ['Undo History', 70300],
    ['Style Choices', 50],
    ['Previews', 30000],
    ['Saved Edit Input', 12000],
  ]);
  expect(report.total).toBe(112350);
});

test('Free removes the previews and the saved edit input; the undo history and the style choices stay', async () => {
  const deps = fake(disk());
  const freed = await freeImageStorage(deps);
  expect(freed).toEqual(ok({freedBytes: 42000, removed: 3}));
  expect(deps.files[WORK]).toEqual({
    'history.json': 300,
    'styles.json': 50,
    '100-original.png': 40000,
    '100-enhance.png': 30000,
  });
  expect(deps.files[DEBUG_DIR]).toEqual({});
  expect({[SHARED]: deps.files[SHARED], [PACK_STORE_FOLDER]: deps.files[PACK_STORE_FOLDER]}).toEqual(sharedDisk());
});

test('a history that cannot be read keeps the working folder and is shown as not measured, never 0 KB', async () => {
  const deps = fake(disk(), 'not a history');
  const report = await measureImageStorage(deps);
  expect(report.items.map(item => [item.label, 'failure' in item ? 'not measured' : item.bytes])).toEqual([
    ['Undo History', 'not measured'],
    ['Style Choices', 'not measured'],
    ['Previews', 'not measured'],
    ['Saved Edit Input', 12000],
  ]);
  expect(report.unread).toBe(3);
  const freed = await freeImageStorage(deps);
  expect(freed.ok).toBe(false);
  expect(Object.keys(deps.files[WORK])).toHaveLength(6);
});

test('a private folder the host does not name is not measured, never 0 KB', async () => {
  const report = await measureImageStorage(fake(disk(), HISTORY, fail(-1, 'no plugin folder')));
  expect(report.items.slice(0, 3).map(item => 'failure' in item && item.failure)).toEqual([
    'no plugin folder',
    'no plugin folder',
    'no plugin folder',
  ]);
  expect(report.unread).toBe(3);
  expect(IMAGE_PLACE_LABELS.map(place => place.label)).toEqual(report.items.map(item => item.label));
});
