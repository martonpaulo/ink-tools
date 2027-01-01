/**
 * How a plugin reads `@ink-tools/puzzle-core` (#453), for its Metro and Jest configs, as
 * `ink-core/plugin-config.js` does: Metro bundles the package's TypeScript from this folder into the
 * .snplg, and Jest maps the name to its source. The package's own tests run in the packages gate.
 * The plugin's tsconfig.json maps the same name by `paths`.
 */
const path = require('path');

const NAME = '@ink-tools/puzzle-core';

/**
 * Adds the package to another Metro config part, such as ui-kit's: Metro's mergeConfig replaces
 * `watchFolders` and `extraNodeModules` rather than joining them.
 */
exports.metro = part => ({
  ...part,
  // ink-core's folder too: the page look reads the page bar's height from its `pageArea.ts` (#577);
  // and base64's, the one encoder the page index re-exports (#535).
  watchFolders: [
    ...(part.watchFolders || []),
    __dirname,
    path.join(__dirname, '..', 'ink-core'),
    path.join(__dirname, '..', 'base64'),
  ],
  resolver: {
    ...part.resolver,
    extraNodeModules: {...(part.resolver || {}).extraNodeModules, [NAME]: __dirname},
  },
});

/**
 * The Jest moduleNameMapper part: the package, to its source, `/word-lists`, the bundled word
 * lists the main entry leaves out (#385), to `src/words-data`, and `/pack`, the pack port a caller
 * that binds a pack host imports (#506), to `src/pack`; Metro reads `word-lists.ts` and `pack.ts` here.
 */
exports.jestModuleNameMapper = {
  [`^${NAME}$`]: path.join(__dirname, 'src'),
  [`^${NAME}/word-lists$`]: path.join(__dirname, 'src', 'words-data'),
  [`^${NAME}/pack$`]: path.join(__dirname, 'src', 'pack'),
};
