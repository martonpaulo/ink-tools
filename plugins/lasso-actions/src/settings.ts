/**
 * Lookup's Settings (#111, #142): one switch per lasso button, kept in the private folder's
 * `settings.json` by plugin-files' settings store (#22), so a switch survives a restart. The picture modes start on,
 * as the #111 Plan says, and «Choose Image» with them (#156); «Insert Definition» starts off, as
 * before (#115). Each translation direction has its own switch and button (#174, owner 2026-11-16:
 * no automatic direction); the owner's three directions start on, every other one off.
 */
import {ALL_DIRECTIONS, directionId, legacyDirectionId} from '@ink-tools/ink-core';
import {DEFAULT_ADAPTERS} from '@ink-tools/picture-search';
import type {SettingsCodec} from './profile';
import {MODULE_IDS, type ModuleId} from './moduleIds';
import {
  DEFAULT_HEADING_FORM,
  DEFAULT_HEADING_SIZE,
  HEADING_FORMS,
  HEADING_SIZES,
  type HeadingForm,
  type HeadingSize,
} from './headings/levels';

export const SETTINGS_VERSION = 1;

/** One switch per lasso button: the definition's, each picture mode's `settingKey`, and Choose's. */
export type LookupSettings = {
  definition: boolean;
  /** «Insert Summary», a 3-sentence bio or topic summary (#114). */
  summary: boolean;
  /** «Recognize as Esperanto» (#1043). */
  esperanto: boolean;
  illustration: boolean;
  /** «Choose Image», the button that opens the result list (#156, owner D19 A). */
  choose: boolean;
  /**
   * One «Translate Español → Português» button per direction of ink-core's `ALL_DIRECTIONS`, by its
   * `directionId`; every id has a key (#174). It replaces #158's `translation` switch and `pairs`
   * map, which are no longer read.
   */
  directions: Record<string, boolean>;
  /**
   * The picture sources turned off, by adapter name; a source not listed is on, so a new one is
   * on (#105, as Ink2Pic's `sourcesOff`). The last source on cannot be turned off.
   */
  sourcesOff: string[];
  /** Fewer and smaller pictures per search (#105, as Ink2Pic's data saver). */
  dataSaver: boolean;
};

/** The lasso buttons' switches: every key but the translation directions and the picture options. */
export type SwitchKey = Exclude<
  keyof LookupSettings,
  'directions' | 'sourcesOff' | 'dataSaver'
>;

/** Every picture source a Lookup search can ask, in the registry's order. */
export const SOURCE_NAMES: readonly string[] = DEFAULT_ADAPTERS.map(
  adapter => adapter.name,
);

export const sourceOn = (settings: LookupSettings, name: string): boolean =>
  !settings.sourcesOff.includes(name);

/**
 * The settings with `name` on or off. Turning off the last source on changes nothing: a search
 * with no source would only ever say «no picture found».
 */
export function withSource(
  settings: LookupSettings,
  name: string,
  on: boolean,
): LookupSettings {
  if (on) {
    return {
      ...settings,
      sourcesOff: settings.sourcesOff.filter(each => each !== name),
    };
  }
  const left = SOURCE_NAMES.filter(
    each => each !== name && sourceOn(settings, each),
  );
  return left.length === 0 || !sourceOn(settings, name)
    ? settings
    : {...settings, sourcesOff: [...settings.sourcesOff, name]};
}

export const SWITCH_KEYS: readonly SwitchKey[] = [
  'illustration',
  'choose',
  'definition',
  'summary',
  'esperanto',
];

/** The owner's directions, on in a new install (owner, 2026-11-16, #174), by their key before #500. */
const DIRECTIONS_ON_BEFORE: readonly string[] = ['es-pt', 'zh-pt', 'pt-zh'];
const DIRECTIONS_ON: readonly string[] = ALL_DIRECTIONS.filter(d =>
  DIRECTIONS_ON_BEFORE.includes(legacyDirectionId(d)),
).map(directionId);

/** Each direction's key before #500 (`es-pt`), by its key now (`es-ES>pt-BR`): a saved file is migrated. */
const LEGACY_KEYS: Readonly<Record<string, string>> = Object.fromEntries(
  ALL_DIRECTIONS.map(d => [directionId(d), legacyDirectionId(d)]),
);

export const defaultSettings: LookupSettings = {
  definition: false,
  // On: the owner wants the text insert more than a one-word definition (docs/plugin-scope.md).
  summary: true,
  // Off, as every action added since 2026-12-14 (docs/plugin-scope.md).
  esperanto: false,
  illustration: true,
  choose: true,
  directions: Object.fromEntries(
    ALL_DIRECTIONS.map(direction => {
      const id = directionId(direction);
      return [id, DIRECTIONS_ON.includes(id)];
    }),
  ),
  sourcesOff: [],
  dataSaver: false,
};

/** A copy with its own direction map, so a change never reaches the defaults. */
const fresh = (): LookupSettings => ({
  ...defaultSettings,
  directions: {...defaultSettings.directions},
  sourcesOff: [],
});

export function serializeSettings(settings: LookupSettings): string {
  return `${JSON.stringify(
    {version: SETTINGS_VERSION, ...settings},
    null,
    2,
  )}\n`;
}

/**
 * The settings in `text`: each switch that is missing or not a boolean takes its default, and
 * each such problem is named for the log. A missing file gives the defaults with no problem.
 */
export function parseSettings(text: string | null): {
  settings: LookupSettings;
  problems: string[];
} {
  if (text === null) {
    return {settings: fresh(), problems: []};
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {
      settings: fresh(),
      problems: ['settings: the file is not JSON; the defaults are used'],
    };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      settings: fresh(),
      problems: [
        'settings: the file is not a JSON object; the defaults are used',
      ],
    };
  }
  const values = raw as Record<string, unknown>;
  const settings = fresh();
  const problems: string[] = [];
  for (const key of SWITCH_KEYS) {
    const value = values[key];
    if (typeof value === 'boolean') {
      settings[key] = value;
    } else if (value !== undefined) {
      problems.push(
        `settings: ${key} is not true or false; the default is used`,
      );
    }
  }
  const directions = values.directions;
  if (
    directions !== null &&
    typeof directions === 'object' &&
    !Array.isArray(directions)
  ) {
    const saved = directions as Record<string, unknown>;
    for (const id of Object.keys(settings.directions)) {
      // A file written before #500 holds `es-pt`; the new key wins when both are there.
      const key = saved[id] === undefined ? LEGACY_KEYS[id] : id;
      const value = saved[key];
      if (typeof value === 'boolean') {
        settings.directions[id] = value;
      } else if (value !== undefined) {
        problems.push(
          `settings: directions.${key} is not true or false; the default is used`,
        );
      }
    }
  } else if (directions !== undefined) {
    problems.push(
      'settings: directions is not an object; the defaults are used',
    );
  }
  readPictureOptions(values, settings, problems);
  return {settings, problems};
}

/** `sourcesOff` and `dataSaver`, each wrong value named and replaced by its default (#105). */
function readPictureOptions(
  values: Record<string, unknown>,
  settings: LookupSettings,
  problems: string[],
): void {
  const off = values.sourcesOff;
  if (Array.isArray(off)) {
    const known = off.filter(
      (name): name is string =>
        typeof name === 'string' && SOURCE_NAMES.includes(name),
    );
    if (known.length !== off.length) {
      problems.push(
        'settings: sourcesOff names an unknown source; it is left out',
      );
    }
    const unique = [...new Set(known)];
    if (unique.length >= SOURCE_NAMES.length) {
      problems.push(
        'settings: sourcesOff turns every source off; every source is on',
      );
    } else {
      settings.sourcesOff = unique;
    }
  } else if (off !== undefined) {
    problems.push('settings: sourcesOff is not a list; every source is on');
  }
  if (typeof values.dataSaver === 'boolean') {
    settings.dataSaver = values.dataSaver;
  } else if (values.dataSaver !== undefined) {
    problems.push(
      'settings: dataSaver is not true or false; the default is used',
    );
  }
}

/** The Lookup codec of a file with Lookup's settings alone, as Word Lookup wrote it. */
const LOOKUP_DESCRIBE = (settings: LookupSettings): string =>
  [
    ...SWITCH_KEYS.map(key => `${key} ${settings[key] ? 'on' : 'off'}`),
    ...Object.entries(settings.directions).map(
      ([id, on]) => `${id} ${on ? 'on' : 'off'}`,
    ),
    `sources off [${settings.sourcesOff.join(' ')}]`,
    `data saver ${settings.dataSaver ? 'on' : 'off'}`,
  ].join(', ');

/** The settings file's shape since Lasso Actions (#306); Word Lookup's was `lookup` alone. */
export const LASSO_SETTINGS_VERSION = 2;

/**
 * The modules of before 2026-12-14 start on: Lookup was the whole plugin before, and a new module's
 * buttons were wanted (#252). A module since starts off unless its issue records the owner turning
 * it on (docs/plugin-scope.md › lasso rows, owner D204): Break Apart (#848).
 */
export const DEFAULT_MODULES: Record<ModuleId, boolean> = {
  lookup: true,
  headings: true,
  merge: true,
  breakApart: false,
  imageEditing: true,
};

/**
 * Headings' own setting (owner D90): the size each press gives the heading. `moveFirstWaitMs` is a
 * measuring flag with no Settings row (#252): set by `inkctl plugin action lasso-actions settings`
 * (src/actions.ts, which takes the same bound), a press moves the
 * strokes first, waits that many ms, then titles them, so a device round can time that order
 * against the default title, lasso again, move.
 * shortcut: a change of «Heading Size» in Settings drops the flag; give it a row if the order wins.
 */
/** `form`: the Headings screen's last «Typed Text» or «Ink» choice, kept for the next press (#820). */
export type HeadingsSettings = {size: HeadingSize; form: HeadingForm; moveFirstWaitMs?: number};

/** The longest wait the move-first flag takes: the press's own 1 s limit, so a typo never stalls it. */
export const MOVE_FIRST_WAIT_MAX_MS = 1000;
/**
 * The default press order (#252): move first, then wait this long, then title. Measured on the Manta
 * (Lasso Actions c8a5a034), warm Heading 2 presses: 150 ms gave 573 to 603 ms, 300 ms 703 to 725 ms,
 * 600 ms 991 ms; 300 keeps a margin under the 1 s limit with a safer settle than 150.
 */
export const MOVE_FIRST_DEFAULT_WAIT_MS = (MOVE_FIRST_WAIT_MAX_MS * 3) / 10; // 300 ms

/** The wait of the move-first order: the settings file's override, else the default. */
export const moveFirstWait = (headings: HeadingsSettings): number => headings.moveFirstWaitMs ?? MOVE_FIRST_DEFAULT_WAIT_MS;

export type LassoSettings = {
  /** One switch per module; a module off registers no lasso button. */
  modules: Record<ModuleId, boolean>;
  lookup: LookupSettings;
  headings: HeadingsSettings;
  /** The switches of modules this build does not know, kept so a write never drops them. */
  otherModules: Record<string, unknown>;
  /** True when the file was read in Word Lookup's shape: index.js writes it once in the new one. */
  oldShape: boolean;
};

export const defaultLassoSettings = (): LassoSettings => ({
  modules: {...DEFAULT_MODULES},
  lookup: fresh(),
  headings: {size: DEFAULT_HEADING_SIZE, form: DEFAULT_HEADING_FORM},
  otherModules: {},
  oldShape: false,
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The settings in `text`. A file with no `modules` key is Word Lookup's: all of it is Lookup's
 * settings and every module is on, and nothing is dropped. A corrupt or missing file gives the
 * defaults, every module on, and the problem for the log; nothing is thrown.
 */
export function parseLassoSettings(text: string | null): {
  settings: LassoSettings;
  problems: string[];
} {
  if (text === null) {
    return {settings: defaultLassoSettings(), problems: []};
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = undefined;
  }
  if (!isObject(raw) || !('modules' in raw)) {
    // Word Lookup's shape, or not an object: Lookup's own parser names the problem.
    const lookup = parseSettings(text);
    return {
      settings: {
        ...defaultLassoSettings(),
        lookup: lookup.settings,
        oldShape: isObject(raw),
      },
      problems: lookup.problems,
    };
  }
  const problems: string[] = [];
  const modules = isObject(raw.modules) ? raw.modules : {};
  if (!isObject(raw.modules)) {
    problems.push('settings: modules is not an object; every module is on');
  }
  const switches = {...DEFAULT_MODULES};
  for (const id of MODULE_IDS) {
    const value = modules[id];
    if (typeof value === 'boolean') {
      switches[id] = value;
    } else if (value !== undefined) {
      problems.push(`settings: modules.${id} is not true or false; it is on`);
    }
  }
  const lookup = parseSettings(
    isObject(raw.lookup) ? JSON.stringify(raw.lookup) : null,
  );
  // A `collection` key is from a build with the removed Collection module (#741): read as nothing.
  const headings: HeadingsSettings = {size: DEFAULT_HEADING_SIZE, form: DEFAULT_HEADING_FORM};
  // A missing `headings` is a file from before the size choice; anything else wrong is named.
  const size = isObject(raw.headings) ? raw.headings.size : raw.headings === undefined ? undefined : null;
  if (HEADING_SIZES.includes(size as HeadingSize)) {
    headings.size = size as HeadingSize;
  } else if (size !== undefined) {
    problems.push('settings: headings.size is not own or full; own size is used');
  }
  const form = isObject(raw.headings) ? raw.headings.form : undefined;
  if (HEADING_FORMS.includes(form as HeadingForm)) {
    headings.form = form as HeadingForm;
  } else if (form !== undefined) {
    problems.push('settings: headings.form is not typed or ink; typed text is used');
  }
  const wait = isObject(raw.headings) ? raw.headings.moveFirstWaitMs : undefined;
  if (typeof wait === 'number' && Number.isInteger(wait) && wait >= 0 && wait <= MOVE_FIRST_WAIT_MAX_MS) {
    headings.moveFirstWaitMs = wait;
  } else if (wait !== undefined) {
    problems.push(`settings: headings.moveFirstWaitMs is not a whole ms from 0 to ${MOVE_FIRST_WAIT_MAX_MS}; the title goes first`);
  }
  return {
    settings: {
      modules: switches,
      lookup: lookup.settings,
      headings,
      otherModules: Object.fromEntries(
        Object.entries(modules).filter(
          ([id]) => !MODULE_IDS.includes(id as ModuleId),
        ),
      ),
      oldShape: false,
    },
    problems: [...problems, ...lookup.problems],
  };
}

export function serializeLassoSettings(settings: LassoSettings): string {
  // Lookup's part is its own serialization, less the old file's version, which the new one carries.
  const lookup = JSON.parse(serializeSettings(settings.lookup)) as Record<
    string,
    unknown
  >;
  delete lookup.version;
  return `${JSON.stringify(
    {
      version: LASSO_SETTINGS_VERSION,
      modules: {...settings.otherModules, ...settings.modules},
      lookup,
      headings: settings.headings,
    },
    null,
    2,
  )}\n`;
}

export const LASSO_SETTINGS: SettingsCodec<LassoSettings> = {
  parse: text => parseLassoSettings(text),
  serialize: serializeLassoSettings,
  describe: settings =>
    [
      ...MODULE_IDS.map(id => `${id} ${settings.modules[id] ? 'on' : 'off'}`),
      LOOKUP_DESCRIBE(settings.lookup),
      `heading size ${settings.headings.size}`,
      `heading form ${settings.headings.form}`,
      ...(settings.headings.moveFirstWaitMs === undefined
        ? []
        : [`heading move first, wait ${settings.headings.moveFirstWaitMs} ms`]),
    ].join(', '),
};
