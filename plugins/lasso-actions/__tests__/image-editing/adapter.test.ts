/** sn-adapter's `modifyPageElements`, which Retouch is the first to call (#136). */
import {PluginCommAPI} from 'sn-plugin-lib';
import {modifyPageElements} from '@ink-tools/sn-adapter/official';

const modify = PluginCommAPI.modifyPageElements as jest.Mock;

test('answers the changed indices and passes the page and layer', async () => {
  modify.mockResolvedValueOnce({success: true, result: [3]});
  expect(await modifyPageElements([{type: 200}], 0, 1)).toEqual({ok: true, value: [3]});
  expect(modify).toHaveBeenCalledWith([{type: 200}], 0, 1);
});

test('a missing answer or an error is a failure, never a success', async () => {
  modify.mockResolvedValueOnce({success: true, result: null});
  expect((await modifyPageElements([], 0)).ok).toBe(false);
  modify.mockResolvedValueOnce({success: false, error: {code: 7, message: 'no'}});
  expect(await modifyPageElements([], 0)).toMatchObject({ok: false, code: 7});
  modify.mockRejectedValueOnce(new Error('gone'));
  expect(await modifyPageElements([], 0)).toMatchObject({ok: false, message: 'gone'});
});

/** The guide's delete (#556): the host refuses a batch with an empty insert list with 106. */
test('the guide is deleted by deletePageElements, never by an empty-insert batch', async () => {
  const {GUIDE_DEVICE} = require('../../src/image-editing/guide');
  const remove = PluginCommAPI.deletePageElements as jest.Mock;
  const batch = PluginCommAPI.batchUpdatePageElements as jest.Mock;
  remove.mockResolvedValueOnce({success: true, result: true});
  expect(await GUIDE_DEVICE.remove([2, 3, 4], 0)).toEqual({ok: true, value: true});
  expect(remove).toHaveBeenCalledWith([2, 3, 4], 0, null);
  expect(batch).not.toHaveBeenCalled();
});
