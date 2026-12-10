/**
 * The durable store (#765): a save that stops at any step never leaves a half file where the reader
 * looks, a missing file is the empty value, and an unreadable one is an error that refuses writes.
 */
import {createDurableStore, DurableCodec, durableTempPath, readDurableText} from '../src/durable';
import {memoryFiles} from '../testing/durableFiles';

const PATH = '/private/state.json';
type Doc = {items: string[]};
const codec: DurableCodec<Doc> = {
  version: 2,
  empty: () => ({items: []}),
  encode: doc => doc,
  decode: (data, from) => {
    // Version 1 kept one item as a string; version 2 keeps a list.
    if (from === 1 && typeof data === 'string') {
      return {items: [data]};
    }
    const items = (data as {items?: unknown} | null)?.items;
    if (!Array.isArray(items) || !items.every(i => typeof i === 'string')) {
      throw new Error('items is not a list of strings');
    }
    return {items};
  },
};
const text = (version: number, data: unknown) => JSON.stringify({version, data});

test('no file yet reads as the empty value, the start of version 2', async () => {
  const store = createDurableStore(memoryFiles().port, PATH, codec);
  expect(await store.load()).toEqual({ok: true, value: {items: []}, from: 'none'});
});

test('a save writes the temporary file, then moves it in place, and reads back', async () => {
  const disk = memoryFiles();
  const store = createDurableStore(disk.port, PATH, codec);
  await store.save({items: ['a']});
  expect([...disk.files.keys()]).toEqual([PATH]);
  expect(disk.files.get(PATH)).toBe(text(2, {items: ['a']}));
  expect(await createDurableStore(disk.port, PATH, codec).load()).toEqual({ok: true, value: {items: ['a']}, from: 'file'});
});

test.each([
  ['the temporary write', 'write', ['a']],
  // The `.tmp` is the newer save, whole, so it wins over the file it did not replace yet (#815).
  ['the delete of the old file', 'move-delete', ['b']],
  ['the rename, after the old file was deleted', 'move-rename', ['b']],
] as const)('a save stopped at %s reads the newest whole version', async (_name, step, expected) => {
  const disk = memoryFiles();
  const store = createDurableStore(disk.port, PATH, codec);
  await store.save({items: ['a']});
  disk.crashAt(step);
  await expect(store.save({items: ['b']})).rejects.toThrow(`crashed at ${step}`);
  // A restart reads the whole temporary copy the move had not put in place yet, else the file.
  expect(await createDurableStore(disk.port, PATH, codec).load()).toMatchObject({ok: true, value: {items: expected}});
  // The file is in place again, so no later step can lose the only copy (#808).
  expect([...disk.files.keys()]).toContain(PATH);
});

test('a read takes the .tmp, the newer save, and moves it in place only when the file is missing (#808, #815)', async () => {
  const disk = memoryFiles({[durableTempPath(PATH)]: text(2, {items: ['b']})});
  expect(await readDurableText(disk.port, PATH)).toBe(text(2, {items: ['b']}));
  expect([...disk.files.entries()]).toEqual([[PATH, text(2, {items: ['b']})]]);
  disk.files.set(durableTempPath(PATH), text(2, {items: ['c']}));
  // A save between its write and its move, or one a crash stopped there: the `.tmp` wins, and stays
  // where it is, so a running move still finds it.
  expect(await readDurableText(disk.port, PATH)).toBe(text(2, {items: ['c']}));
  expect(disk.files.get(durableTempPath(PATH))).toBe(text(2, {items: ['c']}));
  expect(disk.files.get(PATH)).toBe(text(2, {items: ['b']}));
});

test('two overlapping saves to one file both complete, and the later one is kept (#811)', async () => {
  const disk = memoryFiles();
  const store = createDurableStore(disk.port, PATH, codec);
  // A second store of the same file, as a runner that asked for its folder twice at once would make.
  const twin = createDurableStore(disk.port, PATH, codec);
  await Promise.all([store.save({items: ['a']}), twin.save({items: ['b']}), store.save({items: ['c']})]);
  expect([...disk.files.keys()]).toEqual([PATH]);
  expect(await store.load()).toEqual({ok: true, value: {items: ['c']}, from: 'file'});
});

test('a failed save does not stop the next save to that file (#811)', async () => {
  const disk = memoryFiles();
  const store = createDurableStore(disk.port, PATH, codec);
  disk.crashAt('write');
  const [first, second] = await Promise.allSettled([store.save({items: ['a']}), store.save({items: ['b']})]);
  expect(first.status).toBe('rejected');
  expect(second.status).toBe('fulfilled');
  expect(await store.load()).toEqual({ok: true, value: {items: ['b']}, from: 'file'});
});

test('a version 1 file migrates on read', async () => {
  const disk = memoryFiles({[PATH]: text(1, 'old')});
  expect(await createDurableStore(disk.port, PATH, codec).load()).toEqual({ok: true, value: {items: ['old']}, from: 'file'});
});

test.each([
  ['not JSON', '{"version": 2, "data": {"ite', /is not JSON/],
  ['no version', JSON.stringify({items: []}), /no version and data/],
  ['a newer version', text(3, {items: []}), /version 3, written by a newer build than this one \(2\)/],
  ['version 0', text(0, {items: []}), /version 0 is not one this build reads/],
  ['a malformed field', text(2, {items: [1]}), /items is not a list of strings/],
])('a file with %s is an error, never the empty value, and refuses writes', async (_name, body, why) => {
  const disk = memoryFiles({[PATH]: body});
  const store = createDurableStore(disk.port, PATH, codec);
  const loaded = await store.load();
  expect(loaded.ok).toBe(false);
  expect(!loaded.ok && loaded.message).toMatch(why);
  await expect(store.save({items: []})).rejects.toThrow(/not saved/);
  expect(disk.files.get(PATH)).toBe(body);
});

test('a failed read is an error, never the empty value', async () => {
  const disk = memoryFiles();
  const store = createDurableStore({...disk.port, readText: async () => Promise.reject(new Error('IO: Permission denied'))}, PATH, codec);
  expect(await store.load()).toEqual({ok: false, message: `${PATH} does not read: IO: Permission denied`});
});

test('clear removes the file and its temporary copy, and allows writes again', async () => {
  // The `.tmp` is read first (#815), so a broken one stops the load.
  const disk = memoryFiles({[PATH]: text(2, {items: []}), [durableTempPath(PATH)]: 'broken'});
  const store = createDurableStore(disk.port, PATH, codec);
  expect((await store.load()).ok).toBe(false);
  await store.clear();
  expect(disk.files.size).toBe(0);
  await store.save({items: ['c']});
  expect((await store.load()).ok).toBe(true);
});
