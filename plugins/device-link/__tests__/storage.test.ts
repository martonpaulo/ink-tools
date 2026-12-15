/**
 * Device Link's Storage group (#645): its private folder, its received items and Ink Pages'
 * requests over a fake folder, item by item, and Free, which empties the requests and keeps the
 * settings, the pairing, the identity, the received items and the shared folder's pack store and files.
 */
import {PACK_CONFIG, PACK_STORE_FOLDER} from '@ink-tools/pack-store';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {fail} from '@ink-tools/sn-adapter/official';
import {EDITOR_FOLDER} from '../src/editor/operations';
import {freeLinkStorage, LINK_PLACE_LABELS, measureLinkStorage} from '../src/storage';
import {fakeRelay} from '../test-support/fakeRelay';

type Folders = Record<string, Record<string, number>>;

const PRIVATE = '/private/relay';
const EDITOR = EDITOR_FOLDER.replace(/\/+$/, '');

/** The shared folder: one chosen-languages file beside the pack store, whose folder is listed too. */
const SHARED = REGISTRY.storageSharedFolder.folder;
const sharedDisk = (): Folders => ({
  [SHARED]: {'languages.json': 200, [PACK_CONFIG.storeFolder]: 4096},
  [PACK_STORE_FOLDER]: {[PACK_CONFIG.catalogFile]: 500, 'de.pack': 9000},
});

const disk = (): Folders => ({
  [PRIVATE]: {'settings.json': 600, 'pairing.json': 200, 'relay-identity.p12': 2500},
  [`${PRIVATE}/tmp`]: {'pending.json': 100, 'received-1.png': 90000},
  [EDITOR]: {'action.json': 300, 'picture-1.png': 40000},
  ...sharedDisk(),
});

function folder(files: Folders) {
  return fakeRelay({
    listSizes: async path => (files[path] ? Object.entries(files[path]).map(([name, bytes]) => ({name, bytes})) : null),
    remove: async path => {
      const at = path.lastIndexOf('/');
      delete files[path.slice(0, at)]?.[path.slice(at + 1)];
      return true;
    },
  }).api;
}

test('measures the settings, the received items and Ink Pages requests, item by item', async () => {
  const report = await measureLinkStorage(folder(disk()), async () => ({ok: true, value: PRIVATE}));
  expect(report.items.map(item => [item.label, 'bytes' in item ? item.bytes : item.failure])).toEqual([
    ['Settings', 3300],
    ['Received Files', 90100],
    ['Ink Pages Requests', 40300],
    ['Language Packs', 9500],
    ['Shared Files', 200],
  ]);
  expect(report.total).toBe(143400);
});

test('a private folder the host does not name leaves each private place not measured, never 0 KB', async () => {
  const report = await measureLinkStorage(folder(disk()), async () => fail(-1, 'no plugin folder'));
  expect(report.items.map(item => [item.label, 'failure' in item ? item.failure : item.bytes])).toEqual([
    ['Settings', 'no plugin folder'],
    ['Received Files', 'no plugin folder'],
    ['Ink Pages Requests', 40300],
    ['Language Packs', 9500],
    ['Shared Files', 200],
  ]);
  expect(report.unread).toBe(2);
  expect(LINK_PLACE_LABELS.map(place => place.label)).toEqual(report.items.map(item => item.label));
});

test('Free empties Ink Pages requests; the settings, the identity, the received items and the shared folder stay', async () => {
  const files = disk();
  const freed = await freeLinkStorage(folder(files));
  expect(freed).toEqual({ok: true, value: {freedBytes: 40300, removed: 2}});
  expect(files[PRIVATE]).toEqual({'settings.json': 600, 'pairing.json': 200, 'relay-identity.p12': 2500});
  expect(files[`${PRIVATE}/tmp`]).toEqual({'pending.json': 100, 'received-1.png': 90000});
  expect(files[EDITOR]).toEqual({});
  expect({[SHARED]: files[SHARED], [PACK_STORE_FOLDER]: files[PACK_STORE_FOLDER]}).toEqual(sharedDisk());
});
