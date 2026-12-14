const uiKit = require('../../packages/ui-kit/plugin-config');
const inkCore = require('../../packages/ink-core/plugin-config');
const snAdapter = require('../../packages/sn-adapter/plugin-config');
const pictureSearch = require('../../packages/picture-search/plugin-config');
const packStore = require('../../packages/pack-store/plugin-config');

module.exports = {
  preset: 'react-native',
  ...uiKit.jest,
  // sn-adapter's official tier resolves sn-plugin-lib, and its mock, from this plugin (#101).
  moduleNameMapper: {
    ...uiKit.jest.moduleNameMapper,
    // ink-core's dictionary, lasso and placement (#115).
    ...inkCore.jestModuleNameMapper,
    // The CC-CEDICT pinyin index, «Insert translation»'s ZH input (#129, #158).
    ...inkCore.jestPinyinDataMapper,
    ...snAdapter.jestModuleNameMapper,
    // The shared picture search, for Lookup's picture buttons (#125).
    ...pictureSearch.jestModuleNameMapper,
    // The shared language pack store, which this plugin downloads into (#503).
    ...packStore.jestModuleNameMapper,
  },
  // The shared package's own tests run in Bridge's suite (#93).
  roots: ['<rootDir>'],
  // The Image Editing module's edit tests check page writes with sn-plugin-lib's own TypeScript schema (#170, #717).
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|sn-plugin-lib)/)',
  ],
  // The search lab (lab/, #63) runs on its own against the live sources, never in the gate. The
  // tests of its own logic (#288) run only with LAB_TESTS=1, `npm run test:lab`, the on-request
  // lab-tests gate a lab change selects, as they double this suite's time (#302).
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/.scratch/',
    '<rootDir>/lab/',
    ...(process.env.LAB_TESTS === '1' ? [] : ['<rootDir>/__tests__/lab[A-Z]']),
  ],
  modulePathIgnorePatterns: ['<rootDir>/.scratch/', '<rootDir>/lab/'],
};
