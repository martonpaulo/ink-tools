/**
 * The native module names' one golden file, `native-modules.json` (#295): the TypeScript side reads
 * it, and the Java registers each module under the same name.
 */
import fs from 'fs';
import path from 'path';
import {HELPER_APP} from '@ink-tools/sn-adapter/official';
import nativeModules from '../native-modules.json';
const {unregisteredNames} = require('../../../packages/native-build/module-names.cjs');

test('the Java registers every module under its golden name', () => {
  const java = {
    files: 'native/com/bridge/files/BridgeFilesPackage.java',
    providers: 'native/com/bridge/providers/BridgeProvidersModule.java',
    apps: 'native/com/bridge/files/BridgeFilesPackage.java',
    handover: 'native/com/bridge/handover/HandoverModule.java',
  };
  expect(unregisteredNames(path.join(__dirname, '..'), nativeModules, java)).toEqual([]);
});

test("the apps module looks for Ink Tools Helper's package and service as the Helper build names them (#778)", () => {
  const build = fs.readFileSync(path.join(__dirname, '../../../apps/ink-tools-helper/scripts/build.cjs'), 'utf8');
  expect(build).toContain(`const PACKAGE = '${HELPER_APP.package}';`);
  expect(build).toContain(`<service android:name="${HELPER_APP.service.split('/')[1]}"`);
});
