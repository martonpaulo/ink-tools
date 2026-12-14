#!/usr/bin/env node
/**
 * Word Lookup's native code: plugin-files' file module and picture-search's image module with its
 * own `LookupFilesPackage`, which registers them as `LookupFiles` and `LookupImage` (#623); their
 * JVM tests run in the packages gate (#254). The Image Editing module's pixel code
 * (native/com/retouch/image, #717) registers as `LassoActionsRetouch`, and its pure JVM tests in
 * native-tests/ run here, `npm run test:native`. Built by the shared light native build,
 * packages/native-build/native-build.cjs (#231), which documents the commands.
 */
const path = require('node:path');
const {defineBuild} = require('../../../packages/native-build/native-build.cjs');
const hostTools = require('./host-tools.cjs');
// The native code lives in the shared picture-search package (#125, #142), on plugin-files' (#623).
const {nativeSources} = require('../../../packages/picture-search/plugin-config');
const pluginFiles = require('../../../packages/plugin-files/plugin-config').nativeSources;

const root = path.resolve(__dirname, '..');
/** The shared classes Image Editing's pure JVM tests need, by package: no Android or React type (#623). */
const PURE_SHARED = [
  [pluginFiles, ['Registry', 'SafePaths']],
  [nativeSources, ['EinkPixels', 'ThumbMeasures', 'Decolor', 'Contour']],
];
const retouch = name => path.join(root, `native/com/retouch/image/${name}.java`);

module.exports = defineBuild(
  {
    root,
    hostTools,
    packageClass: 'com.lookup.files.LookupFilesPackage',
    // sn-adapter's Java: the Back key module every plugin view registers (#300).
    sources: [pluginFiles, nativeSources, require('../../../packages/sn-adapter/plugin-config').nativeSources, path.join(root, 'native')],
    test: ({jvmTests}) =>
      jvmTests({
        prefix: 'retouch',
        files: [
          retouch('Retouch'),
          retouch('Png'),
          retouch('GraphCut'),
          ...PURE_SHARED.flatMap(([folder, names]) => names.map(name => path.join(folder, `com/inktools/files/${name}.java`))),
        ],
        tests: path.join(root, 'native-tests'),
      }),
  },
  require.main === module,
);
