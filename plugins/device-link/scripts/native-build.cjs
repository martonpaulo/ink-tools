#!/usr/bin/env node
/**
 * Device Link's native code: the LocalSend v2 module in native/src, built by the shared light native build,
 * packages/native-build/native-build.cjs (#231), which documents the commands.
 */
const path = require('node:path');
const {defineBuild} = require('../../../packages/native-build/native-build.cjs');
const hostTools = require('./host-tools.cjs');

const root = path.resolve(__dirname, '..');
const snAdapter = require('../../../packages/sn-adapter/plugin-config');
const TESTED = ['BrowserLink', 'Discovery', 'Handover', 'Identity', 'PinnedClient', 'Protocol', 'Receiver', 'RelayPaths', 'TextFiles'];

module.exports = defineBuild(
  {
    root,
    hostTools,
    packageClass: 'com.relay.localsend.RelayPackage',
    // sn-adapter's native timer ticks the editor helper's action channel with no view open (#312).
    sources: [path.join(root, 'native/src'), snAdapter.nativeSources],
    test: ({jvmTests}) =>
      jvmTests({
        prefix: 'relay',
        files: [
          ...[...TESTED, 'Timeouts', 'PlainHttp', 'EditLimits'].map(name => path.join(root, `native/src/com/relay/localsend/${name}.java`)),
          // The registry's Java reader, where RelayPaths reads its roots (#302).
          path.join(snAdapter.nativeSources, 'com/inktools/registry/Registry.java'),
          // The HTTP reading every listener shares (#791).
          path.join(snAdapter.nativeSources, 'com/inktools/http/HttpRequests.java'),
        ],
        tests: path.join(root, 'native/tests'),
      }),
  },
  require.main === module,
);
