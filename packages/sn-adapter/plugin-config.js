/**
 * How a plugin reads `@ink-tools/sn-adapter` (#101), for its Metro and Jest configs, as
 * `ink-core/plugin-config.js` does: Metro bundles the package's TypeScript from this folder into the
 * .snplg, and its `sn-plugin-lib` import resolves from the plugin's node_modules (ui-kit's
 * `nodeModulesPaths`), so the plugin keeps one copy. The plugin's tsconfig.json maps the same names
 * by `paths`. Both tiers' own tests run in the packages gate, the official tier's against the SDK
 * mock and type stand-in in `testing/` (#142); the plugins that call it type-check it against the
 * real `sn-plugin-lib`. The Java in `native/` (the dry insert's
 * revert by row id, #213, whether an insert wrote a row, #217, and the timer that ticks with no view
 * open, `timer/TickModule.java`, #283, and the language registry's reader and the platform's language facts, `languages/`, #500, and the HTTP reading every listener shares, `http/HttpRequests.java`, #791) is compiled by Account Sync's, Device Link's and the Probe's `scripts/native-build.cjs`;
 * its JVM tests in `native-tests/` run in the packages gate (`jvmTests` below, #254).
 */
const path = require('path');

const NAME = '@ink-tools/sn-adapter';

/** The Java a plugin's native build compiles: the dry insert's revert by row id (#213). */
exports.nativeSources = path.join(__dirname, 'native');

/** The JVM tests of that Java, which need only a JDK. */
exports.nativeTests = path.join(__dirname, 'native-tests');

/**
 * The language registry's Java reader, its generated data, the platform facts' logic (#500), and the
 * My languages file's twin with its JSON reader (#727): the
 * plain-Java part of `native/com/inktools/languages/`. IcuPlatform (android.icu) and
 * LanguagesModule (React Native) need the plugin builds' class path, so a JDK-only or Android-only
 * build, such as Handwriting Language's, compiles this list, never the whole folder.
 */
exports.languageSources = ['LanguageData', 'Languages', 'LanguageFacts', 'Json', 'MyLanguages'].map(name =>
  path.join(exports.nativeSources, `com/inktools/languages/${name}.java`),
);

/**
 * What the packages gate's JVM tests compile and run (#254): the Android-free classes of
 * `native/` and the mains, with every test in `native-tests/`.
 */
exports.jvmTests = {
  prefix: 'sn-adapter',
  files: [
    ...['DryInsertRevert', 'InsertAnswer'].map(name => path.join(exports.nativeSources, `com/inktools/provider/${name}.java`)),
    ...exports.languageSources,
    path.join(exports.nativeSources, 'com/inktools/http/HttpRequests.java'),
  ],
};

/**
 * Adds the package to another Metro config part, such as ui-kit's: Metro's mergeConfig replaces
 * `watchFolders` and `extraNodeModules` rather than joining them. `/official` resolves to this
 * folder's `official.ts`, `/registry` to `registry.ts` (#294), `/actions` to `actions.ts` (#283), `/buttons` to
 * `buttons.ts`, `/elements` to `elements.ts` (#295) and `/digest` to `digest.ts` (#42).
 */
exports.metro = part => ({
  ...part,
  watchFolders: [...(part.watchFolders || []), __dirname],
  resolver: {
    ...part.resolver,
    extraNodeModules: {...(part.resolver || {}).extraNodeModules, [NAME]: __dirname},
  },
});

/** The Jest mock of `sn-plugin-lib`, which the packages gate maps too (#142). */
exports.jestSdkMock = path.join(__dirname, 'testing', 'sn-plugin-lib.ts');

/** The Jest moduleNameMapper part: the seven entries, to their source. */
exports.jestModuleNameMapper = {
  [`^${NAME}$`]: path.join(__dirname, 'src'),
  [`^${NAME}/official$`]: path.join(__dirname, 'src', 'official'),
  [`^${NAME}/registry$`]: path.join(__dirname, 'registry'),
  [`^${NAME}/actions$`]: path.join(__dirname, 'src', 'official', 'actions'),
  [`^${NAME}/buttons$`]: path.join(__dirname, 'src', 'official', 'buttonValues'),
  [`^${NAME}/elements$`]: path.join(__dirname, 'src', 'official', 'elementValues'),
  [`^${NAME}/digest$`]: path.join(__dirname, 'digest'),
};
