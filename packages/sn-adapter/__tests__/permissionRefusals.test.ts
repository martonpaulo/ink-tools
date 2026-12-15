/** The permissions the host refused in this run (ink-tools#866). */
import {fail, ok, permissionRefusals} from '../src/official';

const notHeld = async () => ok(false);

test('a permission not yet asked stops nothing; a refused one does, until it is granted', async () => {
  const {noteRequest, grantedOrUnasked} = permissionRefusals();
  await expect(grantedOrUnasked('FILE:WRITE', notHeld)).resolves.toBe(true);
  noteRequest('FILE:WRITE', ok(0));
  await expect(grantedOrUnasked('FILE:WRITE', notHeld)).resolves.toBe(false);
  await expect(grantedOrUnasked('FILE:WRITE', async () => ok(true))).resolves.toBe(true);
  noteRequest('FILE:WRITE', ok(2));
  await expect(grantedOrUnasked('FILE:WRITE', notHeld)).resolves.toBe(true);
});

test('a failed request counts as refused; a host that cannot say throws; forget starts clean', async () => {
  const {noteRequest, forgetRequests, grantedOrUnasked} = permissionRefusals();
  noteRequest('FILE:READ', fail(-1, 'host busy'));
  await expect(grantedOrUnasked('FILE:READ', notHeld)).resolves.toBe(false);
  await expect(grantedOrUnasked('FILE:READ', async () => fail(-1, 'busy'))).rejects.toThrow('hasPermission FILE:READ: busy');
  forgetRequests();
  await expect(grantedOrUnasked('FILE:READ', notHeld)).resolves.toBe(true);
});
