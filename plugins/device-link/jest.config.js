const uiKit = require('../../packages/ui-kit/plugin-config');
const inkCore = require('../../packages/ink-core/plugin-config');
const snAdapter = require('../../packages/sn-adapter/plugin-config');
const pluginFiles = require('../../packages/plugin-files/plugin-config');
const packStore = require('../../packages/pack-store/plugin-config');

module.exports = {
  preset: 'react-native',
  ...uiKit.jest,
  // sn-adapter's official tier resolves sn-plugin-lib, and its mock, from this plugin (#101).
  moduleNameMapper: {
    ...uiKit.jest.moduleNameMapper,
    // ink-core's lasso reading, for «Send Text» (#99).
    ...inkCore.jestModuleNameMapper,
    ...snAdapter.jestModuleNameMapper,
    // plugin-files' Storage report, its measure and free over RelayLocalSend's listing (#645).
    ...pluginFiles.jestModuleNameMapper,
    // The shared folder's places for the Storage group (#645).
    ...packStore.jestModuleNameMapper,
  },
  // The shared package's own tests run in Bridge's suite (#93).
  roots: ['<rootDir>'],
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/.scratch/'],
};
