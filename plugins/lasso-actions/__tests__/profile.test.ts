/**
 * Lookup's profile (#142): its own folder and native module names, the names its Java package
 * registers, and its settings file read with defaults and written back.
 */
import {readdirSync, readFileSync} from 'fs';
import {join} from 'path';
import {USER_AGENT} from '../src/dictionaries';
import {OLD_FOLDERS} from '../src/library';
import {LOOKUP_PROFILE, settingsPath} from '../src/profile';
import {
  defaultSettings,
  parseSettings,
  serializeSettings,
  SOURCE_NAMES,
  sourceOn,
  withSource,
} from '../src/settings';

test('Lookup keeps its own folder and module names', () => {
  expect(LOOKUP_PROFILE.folder).toBe('MyStyle/Lookup');
  expect(LOOKUP_PROFILE.filesModule).toBe('LookupFiles');
  expect(LOOKUP_PROFILE.imageModule).toBe('LookupImage');
  expect(LOOKUP_PROFILE.userAgent).toMatch(/^Lookup\/\S+ \(\+https:\/\//);
  // The dictionaries send the profile's User-Agent, never a copy of their own (#295).
  expect(USER_AGENT).toBe(LOOKUP_PROFILE.userAgent);
  // The search cache keeps only this build's answers (#210).
  expect(LOOKUP_PROFILE.build).toBe(require('../PluginConfig.json').versionCode);
  expect(settingsPath('/sdcard')).toBe('/sdcard/MyStyle/Lookup/settings.json');
});

test('the repository URL has one owner in Lookup, userAgent.ts (#295)', () => {
  const src = join(__dirname, '../src');
  const holders = readdirSync(src, {recursive: true, encoding: 'utf8'})
    .filter(file => /\.tsx?$/.test(file))
    .filter(file => readFileSync(join(src, file), 'utf8').includes('github.com/martonpaulo/ink-tools'));
  expect(holders).toEqual(['userAgent.ts']);
});

test('LookupFilesPackage registers the module names and the folder the profile uses', () => {
  const java = readFileSync(
    join(__dirname, '../native/com/lookup/files/LookupFilesPackage.java'),
    'utf8',
  );
  expect(java).toContain(
    `super("${LOOKUP_PROFILE.filesModule}", "${
      LOOKUP_PROFILE.imageModule
    }", SafePaths.Roots.plugin(PLUGIN_ID, "${LOOKUP_PROFILE.folder.replace(
      /^MyStyle\//,
      '',
    )}", RETIRED + "library", RETIRED + "symbols", ACTION_HOME, Registry.StorageSharedFolder.FOLDER, RETOUCH_FOLDER))`,
  );
  // Every old folder Settings counts is one the allowlist lets Lasso Actions read: the round
  // logged OUTSIDE_ROOTS for both of the retired picture plugin's folders and named them unreadable (#302).
  for (const folder of OLD_FOLDERS) {
    const [, owner, leaf] = folder.split('/');
    expect(
      `MyStyle/${owner}` === LOOKUP_PROFILE.folder ||
        java.includes(`"/${owner}/"`) && java.includes(`RETIRED + "${leaf}"`),
    ).toBe(true);
  }
  const build = readFileSync(
    join(__dirname, '../scripts/native-build.cjs'),
    'utf8',
  );
  expect(build).toContain("'com.lookup.files.LookupFilesPackage'");
});

describe('the settings file', () => {
  test('no file yet: the defaults, with no problem', () => {
    expect(parseSettings(null)).toEqual({
      settings: defaultSettings,
      problems: [],
    });
  });

  test('a saved «photo» switch of an earlier build is ignored, not a problem (#754)', () => {
    const read = parseSettings(JSON.stringify({illustration: false, photo: true}));
    expect(read.problems).toEqual([]);
    expect(read.settings).not.toHaveProperty('photo');
    expect(read.settings.illustration).toBe(false);
  });

  test('a saved file reads back as it was written', () => {
    const saved = {
      definition: true,
      summary: false,
      esperanto: false,
      illustration: false,
      choose: false,
      directions: {
        'es-ES>pt-BR': true,
        'pt-BR>es-ES': true,
        'zh-CN>pt-BR': false,
        'pt-BR>zh-CN': false,
      },
      sourcesOff: ['openmoji'],
      dataSaver: true,
    };
    expect(parseSettings(serializeSettings(saved)).settings).toEqual(saved);
  });

  test('picture options: unknown sources are left out, all off means all on, and each problem is named (#105)', () => {
    const odd = parseSettings(
      '{"sourcesOff": ["openmoji", "example-source", "openmoji"], "dataSaver": "yes"}',
    );
    expect(odd.settings.sourcesOff).toEqual(['openmoji']);
    expect(odd.settings.dataSaver).toBe(false);
    expect(odd.problems).toEqual([
      'settings: sourcesOff names an unknown source; it is left out',
      'settings: dataSaver is not true or false; the default is used',
    ]);
    const none = parseSettings(JSON.stringify({sourcesOff: [...SOURCE_NAMES]}));
    expect(none.settings.sourcesOff).toEqual([]);
    expect(none.problems).toEqual([
      'settings: sourcesOff turns every source off; every source is on',
    ]);
    expect(parseSettings(null).settings).toMatchObject({
      sourcesOff: [],
      dataSaver: false,
    });
  });

  test('the last source on cannot be turned off (#105)', () => {
    let settings = defaultSettings;
    for (const name of SOURCE_NAMES) {
      settings = withSource(settings, name, false);
    }
    expect(SOURCE_NAMES.filter(name => sourceOn(settings, name))).toHaveLength(
      1,
    );
    expect(
      withSource(settings, SOURCE_NAMES[0], true).sourcesOff,
    ).not.toContain(SOURCE_NAMES[0]);
  });

  test("a file of #158's single translation button: the owner's three directions on, the old keys not read (#174)", () => {
    const parsed = parseSettings(
      '{"version": 1, "definition": true, "translation": true, "pairs": {"es-pt": true, "zh-pt": false}}',
    );
    expect(parsed.settings.directions).toEqual({
      'es-ES>pt-BR': true,
      'pt-BR>es-ES': false,
      'zh-CN>pt-BR': true,
      'pt-BR>zh-CN': true,
    });
    expect(parsed.settings).not.toHaveProperty('pairs');
    expect(parsed.problems).toEqual([]);
  });

  test('a file written before #500 keeps each direction on or off under its new key', () => {
    const parsed = parseSettings(
      '{"directions": {"es-pt": false, "pt-es": true, "zh-pt": false, "pt-zh": true}}',
    );
    expect(parsed.settings.directions).toEqual({
      'es-ES>pt-BR': false,
      'pt-BR>es-ES': true,
      'zh-CN>pt-BR': false,
      'pt-BR>zh-CN': true,
    });
    expect(parsed.problems).toEqual([]);
    expect(JSON.parse(serializeSettings(parsed.settings)).directions).toEqual(parsed.settings.directions);
  });

  test('a direction that is not true or false takes its default and is named; an unknown one is dropped', () => {
    const parsed = parseSettings(
      '{"directions": {"es-pt": "yes", "pt-es": true, "en-pt": true}}',
    );
    expect(parsed.settings.directions).toEqual({
      'es-ES>pt-BR': true,
      'pt-BR>es-ES': true,
      'zh-CN>pt-BR': true,
      'pt-BR>zh-CN': true,
    });
    expect(parsed.problems).toEqual([
      'settings: directions.es-pt is not true or false; the default is used',
    ]);
    expect(parseSettings('{"directions": [true]}').problems).toEqual([
      'settings: directions is not an object; the defaults are used',
    ]);
  });

  test('a parsed file never shares its direction map with the defaults', () => {
    const parsed = parseSettings(null).settings;
    parsed.directions['pt-BR>es-ES'] = true;
    expect(defaultSettings.directions['pt-BR>es-ES']).toBe(false);
  });

  test('a switch that is not true or false takes its default and is named', () => {
    const parsed = parseSettings('{"choose": "yes", "definition": true}');
    expect(parsed.settings).toEqual({...defaultSettings, definition: true});
    expect(parsed.problems).toEqual([
      'settings: choose is not true or false; the default is used',
    ]);
  });

  test('a file that is not a JSON object gives the defaults', () => {
    expect(parseSettings('[1]').settings).toEqual(defaultSettings);
    expect(parseSettings('{').settings).toEqual(defaultSettings);
  });
});
