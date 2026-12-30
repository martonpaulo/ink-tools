/** The host's picture copies a read makes, and their removal (#641). */
import {
  fail,
  HOST_COPY_FOLDER,
  HOST_COPY_SLACK_MS,
  droppingHostCopies,
  holdsPicture,
  hostCopyTime,
  isHostCopy,
  listHostCopies,
  ok,
  PERMISSION_FILE_DELETE,
  removeHostCopiesSince,
  type HostCopyDeps,
} from '../src/official';

const READ_AT = 1795944772000;
const at = (ms: number) => `${HOST_COPY_FOLDER}${ms}.png`;

function deps(held: boolean, files: string[], removed: boolean = true) {
  const has = jest.fn(async (_: string) => ok(held));
  const list = jest.fn(async (_: string) => ok(files.map(path => ({path, folder: false}))));
  const remove = jest.fn(async (_: string) => ok(removed));
  return {has, list, remove, deps: {has, list, remove} as HostCopyDeps};
}

test('only a ms-named PNG straight in the folder is a host copy, and its name is its time', () => {
  expect(isHostCopy(at(1795941339642))).toBe(true);
  expect(hostCopyTime(at(1795941339642))).toBe(1795941339642);
  expect(hostCopyTime(`${HOST_COPY_FOLDER}/1795941339642.png`)).toBe(1795941339642);
  expect(isHostCopy(`${HOST_COPY_FOLDER}inktools-lasso-actions/1795941339642.png`)).toBe(false);
  expect(isHostCopy(`${HOST_COPY_FOLDER}1795941339642-invert.png`)).toBe(false);
  expect(isHostCopy(`${HOST_COPY_FOLDER}history.json`)).toBe(false);
  expect(isHostCopy('/storage/emulated/0/MyStyle/1795941339642.png')).toBe(false);
  expect(isHostCopy(undefined)).toBe(false);
});

test('only a read that holds a picture makes a copy', () => {
  expect(holdsPicture([{type: 0}, {type: 200, picture: {}}])).toBe(true);
  expect(holdsPicture([{type: 0}, null])).toBe(false);
});

test('the copies on disk since the first read are removed, not the path the element names', async () => {
  // Shift 33: the element named a path with no file, its delete answered true, and the four
  // copies the host wrote, under other names, all stayed (#641).
  const older = at(READ_AT - HOST_COPY_SLACK_MS - 1);
  const written = [at(READ_AT + 421), at(READ_AT + 741), at(READ_AT + 3416)];
  const fake = deps(true, [older, ...written, `${HOST_COPY_FOLDER}inktools-shared`, '/storage/emulated/0/Note/a.note']);
  const done = await removeHostCopiesSince(READ_AT, fake.deps);
  expect(done).toEqual({removed: 3, of: 3});
  expect(fake.has).toHaveBeenCalledWith(PERMISSION_FILE_DELETE);
  expect(fake.list).toHaveBeenCalledWith(HOST_COPY_FOLDER);
  expect(fake.remove.mock.calls.map(([path]) => path)).toEqual(written);
});

test('with an end time, a copy written after it stays (#865)', async () => {
  const kept = at(READ_AT + 5000 + HOST_COPY_SLACK_MS + 1);
  const fake = deps(true, [at(READ_AT + 421), kept]);
  expect(await removeHostCopiesSince(READ_AT, fake.deps, READ_AT + 5000)).toEqual({removed: 1, of: 1});
  expect(fake.remove.mock.calls.map(([path]) => path)).toEqual([at(READ_AT + 421)]);
});

test('without FILE:DELETE on Allow nothing is listed or deleted, so no press waits on a question', async () => {
  // «Ask Every Time» left the delete with no answer for 20 s on the Manta (#641).
  const fake = deps(false, [at(READ_AT)]);
  expect(await removeHostCopiesSince(READ_AT, fake.deps)).toEqual({removed: 0, of: 0, kept: 'FILE:DELETE is not on Allow'});
  expect(fake.list).not.toHaveBeenCalled();
  expect(fake.remove).not.toHaveBeenCalled();
});

test('a failed listing or delete is counted as kept, never thrown', async () => {
  const listless = deps(true, []);
  listless.list.mockResolvedValueOnce(fail(1, 'denied'));
  expect(await removeHostCopiesSince(READ_AT, listless.deps)).toEqual({removed: 0, of: 0, kept: 'list failed: denied'});
  const fake = deps(true, [at(READ_AT)], false);
  expect(await removeHostCopiesSince(READ_AT, fake.deps)).toEqual({removed: 0, of: 1, kept: 'a delete failed'});
});

test('the copies of one span are listed oldest first, and a later read is not one of them (#712)', async () => {
  const later = at(READ_AT + 60000);
  const fake = deps(true, [later, at(READ_AT + 300), at(READ_AT - 200), at(READ_AT - HOST_COPY_SLACK_MS - 1)]);
  expect(await listHostCopies(READ_AT, READ_AT + 500, fake.list)).toEqual(ok([at(READ_AT - 200), at(READ_AT + 300)]));
  fake.list.mockResolvedValueOnce(fail(1, 'denied'));
  expect((await listHostCopies(READ_AT, READ_AT + 500, fake.list)).ok).toBe(false);
});

test('a read that holds a picture removes the copies it made, and one that does not removes none (#1048)', async () => {
  const fake = deps(true, [at(READ_AT + 100), at(READ_AT - 60000)]);
  const clock = jest.fn().mockReturnValueOnce(READ_AT).mockReturnValue(READ_AT + 500);
  const withPicture = droppingHostCopies(async () => ok([{type: 200}]), els => els, fake.deps, clock);
  expect(await withPicture()).toEqual(ok([{type: 200}]));
  expect(fake.remove.mock.calls).toEqual([[at(READ_AT + 100)]]);

  const quiet = deps(true, [at(READ_AT + 100)]);
  const noPicture = droppingHostCopies(async () => ok([{type: 0}]), els => els, quiet.deps, () => READ_AT);
  await noPicture();
  expect(quiet.remove).not.toHaveBeenCalled();
  expect(quiet.list).not.toHaveBeenCalled();
});

test('without FILE:DELETE a read removes nothing and returns its answer (#1048)', async () => {
  const fake = deps(false, [at(READ_AT)]);
  const read = droppingHostCopies(async () => ok({type: 200}), el => [el], fake.deps, () => READ_AT);
  expect(await read()).toEqual(ok({type: 200}));
  expect(fake.remove).not.toHaveBeenCalled();
});
