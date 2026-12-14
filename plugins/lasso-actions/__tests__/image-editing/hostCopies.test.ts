/** The host copies Retouch's lasso reads make are removed when the press ends (#641). */
import {PluginCommAPI} from 'sn-plugin-lib';
import {ok} from '@ink-tools/sn-adapter/official';
import {dropHostCopies, noting} from '../../src/image-editing/hostCopies';

const picture = {type: 200, picture: {rect: {left: 0, top: 0, right: 9, bottom: 9}, picturePath: '/x.png'}};

const removeAll = () => jest.fn(async (_: number) => ({removed: 1, of: 1}));

afterEach(async () => {
  await dropHostCopies(() => {}, removeAll());
});

test('the drop removes from the first read that held a picture, once', async () => {
  const reads = [ok([{type: 0}]), ok([picture]), ok([picture])];
  const times = [100, 200, 300];
  const read = noting(async () => reads.shift()!, () => times.shift()!);
  await read();
  await read();
  await read();
  const remove = removeAll();
  const lines: string[] = [];
  await dropHostCopies(line => lines.push(line), remove);
  expect(remove).toHaveBeenCalledWith(200);
  expect(lines).toEqual(['host copies: removed 1 of 1']);
  const again = removeAll();
  await dropHostCopies(() => {}, again);
  expect(again).not.toHaveBeenCalled();
});

test('a failed read keeps nothing, and the line says why copies stayed', async () => {
  await noting(async () => ({ok: false, code: 904, message: 'no lasso'}) as never)();
  const remove = removeAll();
  await dropHostCopies(() => {}, remove);
  expect(remove).not.toHaveBeenCalled();
  await noting(async () => ok([picture]))();
  const lines: string[] = [];
  await dropHostCopies(line => lines.push(line), async () => ({removed: 0, of: 0, kept: 'FILE:DELETE is not on Allow'}));
  expect(lines).toEqual(['host copies: removed 0 of 0; kept: FILE:DELETE is not on Allow']);
});

test.each([
  ['the edit', () => require('../../src/image-editing/edit').DEVICE.lassoElements],
  ['the editor', () => require('../../src/image-editing/editor').EDITOR_DEVICE.lassoed],
  ['the guide', () => require('../../src/image-editing/guide').GUIDE_DEVICE.lassoed],
])('the device read of %s is kept for the drop', async (_, reader) => {
  (PluginCommAPI.getLassoElements as jest.Mock).mockResolvedValueOnce({success: true, result: [picture]});
  await reader()();
  const remove = removeAll();
  await dropHostCopies(() => {}, remove);
  expect(remove).toHaveBeenCalledTimes(1);
});
