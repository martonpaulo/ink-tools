/**
 * The Java package registers each native module under the name src/native.ts calls (#142): the
 * plugin that hosts Image Editing chooses the edits module's name (#717), so a name typed twice
 * would leave every edit with no module.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import {BACK_MODULE, IMAGE_MODULE} from '../src/native';

const java = readFileSync(
  join(__dirname, '../native/src/com/retouch/image/RetouchPackage.java'),
  'utf8',
);

test('the edits module is registered under the name src/native.ts calls', () => {
  expect(java).toContain(`IMAGE_MODULE = "${IMAGE_MODULE}"`);
  expect(java).toContain('new RetouchModule(context, IMAGE_MODULE, roots())');
});

test('the Back key module is registered under the name the view arms', () => {
  expect(java).toContain(`BACK_MODULE = "${BACK_MODULE}"`);
});
