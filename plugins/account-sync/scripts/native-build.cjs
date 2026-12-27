#!/usr/bin/env node
/**
 * Account Sync's native code: plugin-files' file module with its own `BridgeFilesPackage`, which
 * registers it as `BridgeFiles`, and no picture-search class (#623); Account Sync uses
 * only the small text reads and writes, for its Settings file. Their JVM tests run in the packages
 * gate (#254), built by the shared light native build,
 * packages/native-build/native-build.cjs (#231), which documents the commands.
 */
const path = require('node:path');
const {defineBuild} = require('../../../packages/native-build/native-build.cjs');
const hostTools = require('./host-tools.cjs');
const {nativeSources} = require('../../../packages/plugin-files/plugin-config');
// The insert answer check (ResolverTable, InsertAnswer) lives in sn-adapter, shared with the Probe (#213, #217).
const adapter = require('../../../packages/sn-adapter/plugin-config');

const root = path.resolve(__dirname, '..');

module.exports = defineBuild(
  {
    root,
    hostTools,
    packageClass: 'com.bridge.files.BridgeFilesPackage',
    sources: [nativeSources, adapter.nativeSources, path.join(root, 'native/com')],
    // The observer's debounce and echo guard (#296) and the phone's sign-in page with the shared HTTP
    // reading it serves through (#791): pure Java, no Android type.
    test: ({jvmTests}) =>
      jvmTests({
        prefix: 'account-sync',
        files: [
          path.join(root, 'native/com/bridge/providers/ChangeGate.java'),
          path.join(root, 'native/com/bridge/handover/Handover.java'),
          path.join(adapter.nativeSources, 'com/inktools/http/HttpRequests.java'),
        ],
        tests: path.join(root, 'native/tests'),
      }),
  },
  require.main === module,
);
