/**
 * Lasso Actions' Storage group (#645): each place over a fake folder, item by item, and the Free
 * action, which empties what is made again and keeps the settings, the stickers and the shared
 * folder's pack store and files.
 */
import {PACK_CONFIG, PACK_STORE_FOLDER} from '@ink-tools/pack-store';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {fail, ok} from '@ink-tools/sn-adapter/official';
import {fakeStorageFolder as fakeFolder, type FakeFolders} from '../../../packages/plugin-files/testing/storage';
import {ACTION_HOME} from '../src/actions';
import {stickersDir} from '../src/profile';
import {
  allPlaceLabels,
  freeAllStorage,
  freeLassoStorage,
  lassoPlaceLabels,
  measureAllStorage,
  measureLassoStorage,
} from '../src/storage';
import {IMAGE_PLACE_LABELS} from '../src/image-editing/storage';
import {DEBUG_FOLDER} from '../src/image-editing/debug';

const PRIVATE = '/private/lookup';
const STICKERS = stickersDir() ?? '';

/** The shared folder: one chosen-languages file beside the pack store, whose folder is listed too. */
const SHARED = REGISTRY.storageSharedFolder.folder;
const sharedDisk = (): FakeFolders => ({
  [SHARED]: {'languages.json': 200, [PACK_CONFIG.storeFolder]: 4096},
  [PACK_STORE_FOLDER]: {[PACK_CONFIG.catalogFile]: 500, 'de.pack': 9000},
});

const disk = (): FakeFolders => ({
  [PRIVATE]: {
    'settings.json': 400,
    'picks.json': 100,
    // A piece left by a build with the removed Collection (#741): never counted, never freed.
    'collection-1_0_0_10_10.sticker': 2000,
    'insert-abc.png': 30000,
    'search-cache.json': 8000,
    pictures: 4096,
    thumbs: 4096,
  },
  [`${PRIVATE}/pictures`]: {'abc.png': 50000, 'pictures.json': 200},
  [`${PRIVATE}/thumbs`]: {abc: 6000},
  [STICKERS]: {'cat.sticker': 3000},
  [ACTION_HOME]: {'action.json': 90},
  ...sharedDisk(),
});

test('the stickers go to a Sticker import folder', () => {
  expect(STICKERS).not.toBe('');
});

test('measures each place item by item; the subfolders are not counted twice', async () => {
  const report = await measureLassoStorage(async () => ok(PRIVATE), fakeFolder(disk()));
  expect(report.items.map(item => [item.label, 'bytes' in item ? item.bytes : item.failure])).toEqual([
    ['Settings', 500],
    ['Saved Images', 50200],
    ['Downloads', 30000],
    ['Thumbnails', 6000],
    ['Search Cache', 8000],
    ['Stickers', 3000],
    ['Developer Tool Requests', 90],
    ['Language Packs', 9500],
    ['Shared Files', 200],
  ]);
  expect(report.total).toBe(107490);
  expect(report.unread).toBe(0);
});

test('a private folder the host does not name leaves each private place not measured, never 0 KB', async () => {
  const report = await measureLassoStorage(async () => fail(-1, 'no plugin folder'), fakeFolder(disk()));
  expect(report.items.map(item => [item.label, 'failure' in item ? item.failure : item.bytes])).toEqual([
    ['Settings', 'no plugin folder'],
    ['Saved Images', 'no plugin folder'],
    ['Downloads', 'no plugin folder'],
    ['Thumbnails', 'no plugin folder'],
    ['Search Cache', 'no plugin folder'],
    ['Stickers', 3000],
    ['Developer Tool Requests', 90],
    ['Language Packs', 9500],
    ['Shared Files', 200],
  ]);
  expect(report.unread).toBe(5);
});

test('the rows held while it measures name every place, in the order measured', async () => {
  const report = await measureLassoStorage(async () => ok(PRIVATE), fakeFolder(disk()));
  expect(lassoPlaceLabels()).toEqual(report.items.map(({label, rebuildable}) => ({label, rebuildable})));
});

test('Free empties what is made again and keeps the settings, the stickers and an old Collection piece', async () => {
  const port = fakeFolder(disk());
  const freed = await freeLassoStorage(async () => ok(PRIVATE), port);
  expect(freed).toEqual(ok({freedBytes: 94290, removed: 6}));
  expect(port.files[PRIVATE]).toEqual({
    'settings.json': 400,
    'picks.json': 100,
    'collection-1_0_0_10_10.sticker': 2000,
    pictures: 4096,
    thumbs: 4096,
  });
  expect(port.files[STICKERS]).toEqual({'cat.sticker': 3000});
  expect({[SHARED]: port.files[SHARED], [PACK_STORE_FOLDER]: port.files[PACK_STORE_FOLDER]}).toEqual(sharedDisk());
});

describe('with the Image Editing module (#717)', () => {
  const report = (label: string, bytes: number, unread = 0) => ({
    items: [{label, folder: '/fake', rebuildable: true, bytes, files: 1}],
    total: bytes,
    unread,
  });

  test("the module's saved edit input, a folder beside the requests, is not counted as a request", async () => {
    const folders = disk();
    folders[ACTION_HOME] = {'action.json': 90, [DEBUG_FOLDER]: 4096};
    const measured = await measureLassoStorage(async () => ok(PRIVATE), fakeFolder(folders));
    expect(measured.items.find(item => item.label === 'Developer Tool Requests')).toMatchObject({bytes: 90});
  });

  test("the module's places follow Lasso Actions' own, in the rows and in the report", async () => {
    expect(allPlaceLabels()).toEqual([...lassoPlaceLabels(), ...IMAGE_PLACE_LABELS]);
    const both = await measureAllStorage(
      async () => report('Settings', 500, 1),
      async () => report('History', 70, 2),
    );
    expect(both.items.map(item => item.label)).toEqual(['Settings', 'History']);
    expect(both.total).toBe(570);
    expect(both.unread).toBe(3);
  });

  test('Free sums both; a failed module free names what Lasso Actions freed before it; a failed own free stops there', async () => {
    const own = async () => ok({freedBytes: 1000, removed: 2});
    const image = jest.fn(async () => ok({freedBytes: 300, removed: 1}));
    expect(await freeAllStorage(own, image)).toEqual(ok({freedBytes: 1300, removed: 3}));
    expect(await freeAllStorage(own, async () => fail(5, 'no work folder'))).toEqual(
      fail(5, 'no work folder (freed 1000 bytes before it)'),
    );
    image.mockClear();
    expect(await freeAllStorage(async () => fail(-1, 'no plugin folder'), image)).toEqual(fail(-1, 'no plugin folder'));
    expect(image).not.toHaveBeenCalled();
  });
});
