#!/usr/bin/env node
/**
 * Light build of the Lingo app without Gradle (#157), the same pipeline as the plugins'
 * scripts/native-build.cjs (#59, #98): javac, D8 and aapt2 make the APK; zipalign and apksigner
 * finish it.
 *
 *   node scripts/build.cjs           build build/outputs/lingo-app-<version>.apk, signed and verified
 *   node scripts/build.cjs --test    run the JVM tests (needs only a JDK)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {jdkTool, JDK_MISSING} = require('../../../packages/native-build/host-tools.cjs');
const {licenseProblems, writeLicenseFiles} = require('../../../packages/native-build/license-files.cjs');
const {signingArgs} = require('../../../packages/native-build/signing.cjs');
const {versionName} = require('../../../scripts/plugin-version.cjs');
const androidTokens = require('../../../packages/ui-kit/android-tokens.cjs');

const root = path.resolve(__dirname, '..');
/**
 * The language registry's one Java reader and its data, in sn-adapter (#500): compiled here too, by
 * sn-adapter's own list of its plain-Java language files, never the whole folder, whose IcuPlatform
 * and LanguagesModule need the plugins' class path.
 */
const {languageSources: LANGUAGES} = require('../../../packages/sn-adapter/plugin-config.js');
const LANGUAGES_TEST = path.join(root, '../../packages/sn-adapter/native-tests/com/inktools/languages/LanguagesTest.java');
const CASES = path.join(root, '../../registry/languages/cases.json');
const build = path.join(root, 'build');
const PACKAGE = 'com.supernotetools.lingo';
/** The XML namespace of the manifest. */
const ANDROID_NS = 'http://schemas.android.com/apk/res/android';
/**
 * The tablet's API level, both minimum and target: registry item system.android (#295).
 * MANAGE_EXTERNAL_STORAGE starts at that level, Android 11.
 */
const TABLET_API = String(
  require('../../../registry/items/system.json').items.find(item => item.id === 'system.android').values.apiLevel,
);
const MIN_API = TABLET_API;
const TARGET_API = TABLET_API;
/** The classes with no Android import, which the JVM tests compile. */
const PURE = ['LanguageCycle', 'LanguageFiles', 'FileFailure', 'InternalFailure', 'Copy', 'Registry', 'RunLog', 'MyLanguagesFile'];
const TESTS = ['CopyTest', 'LanguageCycleTest', 'LanguageFilesTest', 'FileFailureTest', 'RegistryTest', 'RunLogTest', 'MyLanguagesFileTest'];
/** The native look's tokens, written from ui-kit's tokens.json before javac, never by hand (#275). */
const TOKENS_CLASS = 'Tokens';
/**
 * The release key (#494): the prerelease workflow sets INKTOOLS_LINGO_KEYSTORE and its _PASSWORD
 * from repository secrets, so every published APK updates the last one on the tablet. A local build
 * keeps a debug key in .toolchain/, outside Git and unique to each checkout; the tablet needs an
 * uninstall before an APK signed by the other key.
 */
const KEY_ALIAS = 'lingo-app-debug';
const KEY_PASS = 'android';
const STABLE_KEYSTORE_ENV = 'INKTOOLS_LINGO_KEYSTORE';
const STABLE_KEY_ALIAS = 'inktools-lingo';
/** apksigner's Conscrypt loads a native library; this flag keeps JDK 24 and later quiet about it. */
const NATIVE_ACCESS = '--enable-native-access=ALL-UNNAMED';

function run(binary, args, options = {}) {
  return execFileSync(binary, args, {cwd: root, stdio: 'inherit', ...options});
}

function app() {
  const {version, versionCode} = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  if (!/^[1-9]\d*$/.test(String(versionCode))) {
    throw Error(`app.json versionCode "${versionCode}" is not a positive integer`);
  }
  return {version, versionCode, versionName: versionName(version)};
}

/** Paths printed by scripts/toolchain.sh, which installs what is missing. */
function tools() {
  const text = execFileSync('bash', [path.join(root, 'scripts/toolchain.sh')], {cwd: root, encoding: 'utf8'});
  const values = Object.fromEntries(
    text.split('\n').filter(line => line.startsWith('LINGO_APP_')).map(line => line.split('=')),
  );
  const bt = values.LINGO_APP_BUILD_TOOLS || '';
  const result = {
    androidJar: values.LINGO_APP_ANDROID_JAR,
    d8: path.join(bt, 'lib/d8.jar'),
    apksigner: path.join(bt, 'lib/apksigner.jar'),
    aapt2: path.join(bt, 'aapt2'),
    zipalign: path.join(bt, 'zipalign'),
  };
  for (const [name, file] of Object.entries(result)) {
    if (!file || !fs.existsSync(file)) {
      throw Error(`Missing ${name}: ${file}. Run scripts/toolchain.sh.`);
    }
  }
  return result;
}

function javaSources(folder) {
  return fs
    .readdirSync(folder, {withFileTypes: true})
    .flatMap(entry =>
      entry.isDirectory()
        ? javaSources(path.join(folder, entry.name))
        : entry.name.endsWith('.java')
        ? [path.join(folder, entry.name)]
        : [],
    );
}

/** The manifest text, from app.json so the versions cannot drift. */
function manifestText({versionCode, versionName: name}) {
  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="${ANDROID_NS}"
    package="${PACKAGE}"
    android:versionCode="${versionCode}"
    android:versionName="${name}">
  <uses-sdk android:minSdkVersion="${MIN_API}" android:targetSdkVersion="${TARGET_API}" />
  <uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />
  <application android:label="Handwriting Language" android:icon="@drawable/ic_launcher"
      android:allowBackup="false" android:hasCode="true">
    <activity android:name=".SettingsActivity" android:label="Handwriting Language" android:exported="true"
        android:theme="@android:style/Theme.Material.Light.NoActionBar" android:launchMode="singleTask">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
      <intent-filter>
        <action android:name="android.intent.action.APPLICATION_PREFERENCES" />
        <category android:name="android.intent.category.DEFAULT" />
      </intent-filter>
    </activity>
    <!-- The cycle page (#793), the About page and its Logs page (#766): opened only from the app's own screen. -->
    <activity android:name=".CycleActivity" android:label="Languages in the Cycle" android:exported="false"
        android:theme="@android:style/Theme.Material.Light.NoActionBar" />
    <!-- My Languages and its Add Language page (#727): opened only from the app's own screen. -->
    <activity android:name=".MyLanguagesActivity" android:label="My Languages" android:exported="false"
        android:theme="@android:style/Theme.Material.Light.NoActionBar" />
    <activity android:name=".AddLanguageActivity" android:label="Add Language" android:exported="false"
        android:theme="@android:style/Theme.Material.Light.NoActionBar" />
    <activity android:name=".AboutActivity" android:label="About" android:exported="false"
        android:theme="@android:style/Theme.Material.Light.NoActionBar" />
    <activity android:name=".LogsActivity" android:label="Logs" android:exported="false"
        android:theme="@android:style/Theme.Material.Light.NoActionBar" />
  </application>
</manifest>
`;
}

/** The one resource: the icon, res/drawable/ic_launcher.xml (#246); the views stay in code. */
function resources(work, aapt2) {
  const compiled = path.join(work, 'compiled');
  fs.mkdirSync(compiled);
  run(aapt2, ['compile', '-o', compiled, path.join(root, 'res', 'drawable', 'ic_launcher.xml')]);
  return fs.readdirSync(compiled).map(name => path.join(compiled, name));
}

/**
 * What is wrong with the APK's `aapt2 dump badging` output (#246): the app needs its icon, since
 * Customize Sidebar lists every app package with it, and `launchers` launcher entries: one here,
 * since the sidebar lists one entry per app (#160); none for Ink Tools Helper, which has no screen
 * (#260).
 */
function badgingProblems(badging, launchers = 1) {
  const problems = [];
  if (!/^application-icon-\d+:'[^']+'$/m.test(badging) && !/^application: .*icon='[^']+'/m.test(badging)) {
    problems.push('no application icon');
  }
  const found = (badging.match(/^launchable-activity:/gm) || []).length;
  if (found !== launchers) {
    problems.push(`${found} launcher entries, not ${launchers}`);
  }
  return problems;
}

function debugKey() {
  const store = path.join(root, '.toolchain', 'lingo-app-debug.keystore');
  if (!fs.existsSync(store)) {
    fs.mkdirSync(path.dirname(store), {recursive: true});
    run(jdkTool('keytool'), [
      '-genkeypair', '-noprompt', '-keystore', store, '-storetype', 'PKCS12', '-alias', KEY_ALIAS,
      '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Lingo debug',
      '-storepass', KEY_PASS, '-keypass', KEY_PASS,
    ]);
  }
  return store;
}

/** This app's keys for `signing.cjs`. */
const KEY = {keystoreEnv: STABLE_KEYSTORE_ENV, stableAlias: STABLE_KEY_ALIAS, debugAlias: KEY_ALIAS, debugPass: KEY_PASS, debugStore: debugKey};

function buildApk() {
  const t = tools();
  const info = app();
  const work = path.join(build, 'work');
  fs.rmSync(work, {recursive: true, force: true});
  const classes = path.join(work, 'classes');
  fs.mkdirSync(classes, {recursive: true});
  run(jdkTool('javac'), [
    // -Werror: a new javac warning fails the build, as in the plugins (#32).
    '--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-Werror',
    '-cp', t.androidJar, '-d', classes, ...javaSources(path.join(root, 'src')), ...LANGUAGES,
    tokensSource(work),
  ]);
  const jar = path.join(work, 'classes.jar');
  run(jdkTool('jar'), ['cf', jar, '-C', classes, '.']);
  const dex = path.join(work, 'dex');
  fs.mkdirSync(dex);
  run(jdkTool('java'), [
    '-cp', t.d8, 'com.android.tools.r8.D8', '--release', '--min-api', MIN_API,
    '--lib', t.androidJar, '--output', dex, jar,
  ]);
  const manifestFile = path.join(work, 'AndroidManifest.xml');
  fs.writeFileSync(manifestFile, manifestText(info));
  const unsigned = path.join(work, 'unsigned.apk');
  run(t.aapt2, [
    'link', '--manifest', manifestFile, '-I', t.androidJar,
    '--min-sdk-version', MIN_API, '--target-sdk-version', TARGET_API, '-o', unsigned,
    ...resources(work, t.aapt2),
  ]);
  run('zip', ['-q', '-j', unsigned, path.join(dex, 'classes.dex'), ...writeLicenseFiles(root, path.join(work, 'licenses'))]);
  const aligned = path.join(work, 'aligned.apk');
  run(t.zipalign, ['-f', '-p', '4', unsigned, aligned]);
  const outputs = path.join(build, 'outputs');
  fs.mkdirSync(outputs, {recursive: true});
  const apk = path.join(outputs, `lingo-app-${info.version}.apk`);
  fs.rmSync(apk, {force: true});
  run(jdkTool('java'), [
    NATIVE_ACCESS, '-jar', t.apksigner, 'sign', ...signingArgs(KEY).args, '--out', apk, aligned,
  ]);
  run(jdkTool('java'), [NATIVE_ACCESS, '-jar', t.apksigner, 'verify', apk]);
  const badging = execFileSync(t.aapt2, ['dump', 'badging', apk], {cwd: root, encoding: 'utf8'});
  process.stdout.write(badging);
  const problems = [...badgingProblems(badging), ...licenseProblems(apk)];
  if (problems.length > 0) {
    throw new Error(`lingo-app: ${problems.join('; ')}`);
  }
  fs.rmSync(work, {recursive: true, force: true});
  console.log(`lingo-app: ${path.relative(root, apk)} ${fs.statSync(apk).size} bytes, ${info.versionName} (${info.versionCode})`);
  return apk;
}

/** Write `Tokens.java` under `work`, and with `propertiesFile` the values its test reads; its path. */
function tokensSource(work, propertiesFile) {
  const file = path.join(work, 'gen', ...PACKAGE.split('.'), `${TOKENS_CLASS}.java`);
  androidTokens.write(PACKAGE, file, propertiesFile);
  return file;
}

function test() {
  // A temporary folder: the gate may run as another user than the one that owns build/.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lingo-app-tests-'));
  const classes = path.join(work, 'classes');
  const tokens = path.join(work, 'tokens.properties');
  try {
    run(process.execPath, ['--test', androidTokens.TEST, path.join(__dirname, '../../../packages/native-build/signing.test.cjs')]);
    run(jdkTool('javac'), [
      '--release', '8', '-encoding', 'UTF-8', '-Xlint:-options', '-Werror', '-d', classes,
      ...PURE.map(name => path.join(root, `src/com/supernotetools/lingo/${name}.java`)),
      tokensSource(work, tokens),
      ...javaSources(path.join(root, 'tests')),
      ...LANGUAGES, LANGUAGES_TEST,
    ]);
    for (const name of TESTS) {
      run(jdkTool('java'), ['-cp', classes, `com.supernotetools.lingo.${name}`]);
    }
    run(jdkTool('java'), ['-cp', classes, `com.supernotetools.lingo.${TOKENS_CLASS}Test`, tokens]);
    // The language reader this app compiles passes the case table every reader runs (#500).
    run(jdkTool('java'), ['-cp', classes, 'com.inktools.languages.LanguagesTest', CASES]);
    run(jdkTool('java'), ['-cp', classes, 'com.supernotetools.lingo.ProblemStatesTest', root]);
    run(jdkTool('java'), ['-cp', classes, 'com.supernotetools.lingo.DeveloperCopyTest', root]);
    run(jdkTool('java'), ['-cp', classes, 'com.supernotetools.lingo.MyLanguagesCopyTest', root]);
    require('./look-check.cjs').test(path.join(work, 'look'));
    testBadging();
    testManifest();
  } finally {
    fs.rmSync(work, {recursive: true, force: true});
  }
}

/** The badging rule over synthetic `aapt2 dump badging` lines (#246). */
function testBadging() {
  const app = "application: label='Handwriting Language' icon='res/drawable/ic_launcher.xml'";
  const launcher = "launchable-activity: name='com.supernotetools.lingo.SettingsActivity'";
  const cases = [
    [[app, launcher], []],
    [["application: label='Handwriting Language'", launcher], ['no application icon']],
    [[app, launcher, launcher], ['2 launcher entries, not 1']],
    [[app], ['0 launcher entries, not 1']],
  ];
  for (const [lines, expected] of cases) {
    const found = badgingProblems(lines.join('\n'));
    if (JSON.stringify(found) !== JSON.stringify(expected)) {
      throw new Error(`badging rule: ${JSON.stringify(lines)} gave ${JSON.stringify(found)}`);
    }
  }
  console.log('badging rule ok');
}

/** The manifest asks for all-files access and the launcher screen only: no overlay, boot or accessibility part (#740). */
function testManifest() {
  const text = manifestText({versionCode: 1, versionName: '0.0.0'});
  const gone = ['SYSTEM_ALERT_WINDOW', 'FOREGROUND_SERVICE', 'RECEIVE_BOOT_COMPLETED', 'AccessibilityService', 'BIND_ACCESSIBILITY_SERVICE', '<service', '<receiver'];
  for (const part of gone) {
    if (text.includes(part)) {
      throw new Error(`manifest: it holds ${part}`);
    }
  }
  if (!text.includes('MANAGE_EXTERNAL_STORAGE') || !text.includes('.SettingsActivity')) {
    throw new Error('manifest: the files permission or the launcher screen is missing');
  }
  // The second pages open only from the app's own screen (#766, #793).
  for (const page of ['CycleActivity', 'MyLanguagesActivity', 'AddLanguageActivity', 'AboutActivity', 'LogsActivity']) {
    if (!text.includes(`android:name=".${page}" android:label="`) || !new RegExp(`\\.${page}"[^>]*android:exported="false"`).test(text)) {
      throw new Error(`manifest: ${page} is missing or exported`);
    }
  }
  console.log('manifest rule ok');
}

// Before the main block: scripts/look-check.cjs, which the test below loads, reads these.
module.exports = {NATIVE_ACCESS, app, failOnMissingJdk, badgingProblems, buildApk, javaSources, manifestText, test, tokensSource, tools};

/** A missing JDK is one line saying what to install, not a stack trace (#78); any other error is thrown on. */
function failOnMissingJdk(error) {
  if (error.message !== JDK_MISSING) {
    throw error;
  }
  console.error(`lingo-app: ${error.message}`);
  process.exit(1);
}

if (require.main === module) {
  try {
    if (process.argv.includes('--test')) {
      test();
    } else {
      buildApk();
    }
  } catch (error) {
    failOnMissingJdk(error);
  }
}

