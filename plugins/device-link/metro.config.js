const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');
const path = require('path');
const uiKit = require('../../packages/ui-kit/plugin-config');
const inkCore = require('../../packages/ink-core/plugin-config');
const snAdapter = require('../../packages/sn-adapter/plugin-config');
// plugin-files' Storage report, its measure and free over RelayLocalSend's listing (#645).
const pluginFiles = require('../../packages/plugin-files/plugin-config');
// The shared folder's places for the Storage group (#645).
const packStore = require('../../packages/pack-store/plugin-config');
/** sync-core's source, for the sign-in drop file the handover page writes (#714), as Jest and tsc map it. */
const SYNC_CORE = path.join(__dirname, '../../packages/sync-core/src');

/** The shared packages; mergeConfig replaces watchFolders and extraNodeModules, so join here. */
const shared = packStore.metro(pluginFiles.metro(snAdapter.metro(inkCore.metro(uiKit.metro(__dirname)))));

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [...shared.watchFolders, SYNC_CORE],
  resolver: {
    useWatchman: !process.env.CI,
    extraNodeModules: {
      ...shared.resolver.extraNodeModules,
      '@ink-tools/sync-core': SYNC_CORE,
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), shared, config);
