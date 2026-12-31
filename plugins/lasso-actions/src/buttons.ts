/**
 * Lookup's lasso buttons follow their Settings switches (#115, #111, #174): each button exists only while
 * its switch is on, as Lingo's direction buttons do (#128). At start-up the saved switches register
 * their buttons; turning one on in Settings also asks for each permission its press needs, while
 * the view is open to show the question.
 */
import {
  BUTTON_TYPE_LASSO,
  BUTTON_TYPE_SIDEBAR,
  EDIT_DATA_STROKES,
  hasPermission,
  lassoTypes,
  type LassoNeed,
  PERMISSION_FILE_READ,
  PERMISSION_FILE_WRITE,
  PERMISSION_INTERNET,
  registerButton,
  requestPermission,
  resultLine,
  SHOW_FULL_VIEW,
  SHOW_NO_VIEW,
  unregisterButton,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {languageTag} from '@ink-tools/ink-core/languages';
import {copy} from './copy';
import {DEFINE_BUTTON_ID} from './definition';
import {ESPERANTO_BUTTON_ID} from './esperanto';
import {iconUri} from './icons';
import {SUMMARY_BUTTON_ID} from './summary';
import {
  CHOOSE_BUTTON_ID,
  CHOOSE_BUTTON_NAME,
  MODES,
  RETIRED_BUTTON_IDS,
  TRANSLATIONS,
} from './modes';
import type {LookupSettings, SwitchKey} from './settings';

// sn-plugin-lib's button values, owned by sn-adapter (#295).
export {BUTTON_TYPE_LASSO, BUTTON_TYPE_SIDEBAR, EDIT_DATA_STROKES, SHOW_FULL_VIEW, SHOW_NO_VIEW};

export type Need = {permission: string; reason: string};

export const INTERNET: Need = {
  permission: PERMISSION_INTERNET,
  reason: copy['permission.internet'],
};
/** Without file read the host refuses the lasso calls with error 1503 (device round, 2026-11-16, #128). */
export const FILE_READ: Need = {
  permission: PERMISSION_FILE_READ,
  reason: copy['permission.files'],
};
/** Each picture goes in the note (#142); the settings live in the private folder (#22). */
export const FILE_WRITE: Need = {
  permission: PERMISSION_FILE_WRITE,
  reason: copy['permission.write'],
};

/**
 * Where a button's switch lives in the settings: a named switch, or one key of the `directions`
 * map (#174).
 */
export type SwitchRef = {key: SwitchKey} | {direction: string};

/** One button the plugin registers: its id and name, its icon and what its press needs. */
/** A lasso «⋯» row by default; `kind: 'sidebar'` is the NOTE toolbar's «Plugins» menu (#249). */
export type PluginButton = PluginButtonBase &
  (
    | {kind: 'sidebar'; lasso?: never}
    | {
        kind?: 'lasso';
        /** What the row's action works on, which sets the lasso types it is live for (#756). */
        lasso: LassoNeed;
      }
  );

type PluginButtonBase = {
  id: number;
  name: string;
  /** Its icon file in `assets/`, distinct for each button (#107). */
  icon: string;
  needs: readonly Need[];
  /** True when a press opens the plugin's view; a no-view press by default. */
  showView?: boolean;
  /** A no-view press that opens the plugin's view itself once it read the lasso, so its name ends with «…» (#666). */
  opensView?: boolean;
};

/** One of Lookup's lasso buttons: a plugin button with its Settings switch. */
export type LassoButton = PluginButton & {switch: SwitchRef};

/** A button and whether it should be registered now. */
export type ButtonState = {button: PluginButton; on: boolean};

/** Whether `button`'s switch is on in `settings`. */
export const isOn = (settings: LookupSettings, {switch: ref}: LassoButton) =>
  'key' in ref
    ? settings[ref.key]
    : settings.directions[ref.direction] === true;

/** `settings` with `button`'s switch set to `on`; the input is never changed. */
export const withSwitch = (
  settings: LookupSettings,
  {switch: ref}: LassoButton,
  on: boolean,
): LookupSettings =>
  'key' in ref
    ? {...settings, [ref.key]: on}
    : {...settings, directions: {...settings.directions, [ref.direction]: on}};

const TRANSLATE_NEEDS: readonly Need[] = [
  {...INTERNET, reason: copy['permission.translate']},
  FILE_READ,
];

export const BUTTONS: readonly LassoButton[] = [
  // A mode with no button of its own (#754) is searched only from «Choose Image…».
  ...MODES.flatMap((mode): LassoButton[] =>
    mode.buttonId === null || mode.icon === null
      ? []
      : [
          {
            switch: {key: mode.settingKey},
            id: mode.buttonId,
            name: mode.name,
            icon: mode.icon,
            lasso: 'handwriting',
            needs: [
              {...INTERNET, reason: copy['permission.pictures']},
              FILE_READ,
              FILE_WRITE,
            ],
          },
        ],
  ),
  {
    switch: {key: 'choose'},
    id: CHOOSE_BUTTON_ID,
    name: CHOOSE_BUTTON_NAME,
    icon: 'choose.png',
    lasso: 'handwriting',
    opensView: true,
    needs: [
      {...INTERNET, reason: copy['permission.pictures']},
      FILE_READ,
      FILE_WRITE,
    ],
  },
  {
    switch: {key: 'definition'},
    id: DEFINE_BUTTON_ID,
    name: copy['button.define'],
    icon: 'definition.png',
    lasso: 'handwriting',
    needs: [INTERNET, FILE_READ],
  },
  {
    switch: {key: 'summary'},
    id: SUMMARY_BUTTON_ID,
    name: copy['button.summary'],
    icon: 'summary.png',
    lasso: 'handwriting',
    needs: [{...INTERNET, reason: copy['permission.summary']}, FILE_READ],
  },
  {
    switch: {key: 'esperanto'},
    id: ESPERANTO_BUTTON_ID,
    name: copy['button.esperanto'],
    icon: 'esperanto.png',
    lasso: 'handwriting',
    needs: [FILE_READ],
  },
  ...TRANSLATIONS.map((translation): LassoButton => ({
    switch: {direction: translation.key},
    id: translation.buttonId,
    name: translation.name,
    icon: translation.icon,
    lasso: 'handwriting',
    needs: TRANSLATE_NEEDS,
  })),
];

export type ButtonDeps = {
  register: typeof registerButton;
  unregister: typeof unregisterButton;
  hasPermission: typeof hasPermission;
  requestPermission: typeof requestPermission;
  log: (line: string) => void;
};

const DEVICE: ButtonDeps = {
  register: registerButton,
  unregister: unregisterButton,
  hasPermission,
  requestPermission,
  log: line => console.log(`Lookup: ${line}`),
};

/** The buttons the host holds now, as this runtime registered them. */
const registered = new Set<number>();

const describe = resultLine;

/**
 * Each button follows its switch; a failed call is logged and leaves the state as it was, so the
 * next change tries again. Turning a switch off and on again leaves one button, never two.
 */
export function syncButtons(
  settings: LookupSettings,
  deps: ButtonDeps = DEVICE,
): Promise<void> {
  return syncStates(lookupStates(settings), deps);
}

/**
 * My Languages as the buttons read it (#726): the list in the person's order, or `null` when there is
 * none (no file, or a read that failed), so every direction follows its switch alone, as before.
 */
export type Listed = readonly string[] | null;

/**
 * Whether `button` is offered with My Languages `languages` (#726): a translation direction only while
 * both its languages are listed, every other button always. Its switch is kept either way, so
 * listing a language again brings its direction back as it was.
 */
export function isListed(button: LassoButton, languages: Listed): boolean {
  const ref = button.switch;
  if (languages === null || !('direction' in ref)) {
    return true;
  }
  const translation = TRANSLATIONS.find(each => each.key === ref.direction);
  return (
    translation === undefined ||
    [translation.direction.from, translation.direction.to].every(code =>
      languages.includes(languageTag(code)),
    )
  );
}

/** The list a read of My Languages gave, or `null` after a failure, which is logged (#726). */
export function listedOrAll(
  read: {ok: true; value: string[] | null} | {ok: false; message: string},
  log: (line: string) => void,
): Listed {
  if (read.ok) {
    return read.value;
  }
  log(`My Languages not read, so every direction follows its switch: ${read.message}`);
  return null;
}

/** Lookup's buttons, each on while its switch is and, for a direction, while My Languages lists it (#726). */
export const lookupStates = (
  settings: LookupSettings,
  languages: Listed = null,
): ButtonState[] =>
  BUTTONS.map(button => ({
    button,
    on: isOn(settings, button) && isListed(button, languages),
  }));

/** Each button in `states` follows its `on`, as `syncButtons` (any module's buttons, #306). */
export async function syncStates(
  states: readonly ButtonState[],
  deps: ButtonDeps = DEVICE,
): Promise<void> {
  for (const {button, on} of states) {
    if (on === registered.has(button.id)) {
      continue;
    }
    const sidebar = button.kind === 'sidebar';
    const result = on
      ? await deps.register(
          sidebar ? BUTTON_TYPE_SIDEBAR : BUTTON_TYPE_LASSO,
          ['NOTE'],
          {
            id: button.id,
            name: button.name,
            icon: iconUri(button.icon),
            ...(sidebar ? {} : {editDataTypes: lassoTypes(button.lasso)}),
            showType: button.showView ? SHOW_FULL_VIEW : SHOW_NO_VIEW,
          },
          ...(button.opensView ? [{opensView: true}] : []),
        )
      : await deps.unregister(button.id);
    deps.log(
      describe(`${on ? 'register' : 'unregister'} ${button.name}`, result),
    );
    if (result.ok) {
      if (on) {
        registered.add(button.id);
      } else {
        registered.delete(button.id);
      }
    }
  }
}

/**
 * Asks the host to remove the lasso rows of earlier builds (`RETIRED_BUTTON_IDS`, #754) without
 * waiting: an `unregisterButton` of an id the plugin does not hold never answers on this firmware
 * (`docs/supernote.md` › Plugins, #226), as Image Editing's legacy rows showed. A removal that does
 * answer is logged when it settles.
 */
export function removeRetiredButtons(
  deps: Pick<ButtonDeps, 'unregister' | 'log'> = DEVICE,
): void {
  for (const id of RETIRED_BUTTON_IDS) {
    deps
      .unregister(id)
      .then(removed => {
        if (removed.ok) {
          deps.log(`removed lasso row ${id} of an earlier build`);
        }
      })
      .catch(() => {});
  }
}

/** The permissions the buttons that are on need and the host has not granted, each once. */
export async function missingFor(
  buttons: readonly PluginButton[],
  deps: Pick<ButtonDeps, 'hasPermission'> = DEVICE,
): Promise<Need[]> {
  const missing: Need[] = [];
  for (const need of buttons.flatMap(button => button.needs)) {
    if (missing.some(known => known.permission === need.permission)) {
      continue;
    }
    const granted = await deps.hasPermission(need.permission);
    if (!(granted.ok && granted.value)) {
      missing.push(need);
    }
  }
  return missing;
}

/**
 * The Needs state of a press whose permissions the host does not grant now (#256): why each is
 * needed, and «Allow», which asks for each while the view shows, then runs `done`.
 */
export function permissionProblem(
  missing: readonly Need[],
  done: () => void,
  deps: Pick<ButtonDeps, 'requestPermission' | 'log'> = DEVICE,
): Problem {
  return {
    what: copy['needs.permission'],
    reason: missing.map(need => need.reason).join(' '),
    fix: {
      label: copy['needs.allow'],
      run: () => {
        askNeeds(missing, deps)
          .catch(error => deps.log(`request failed: ${error}`))
          .then(done);
      },
    },
  };
}

async function askNeeds(
  missing: readonly Need[],
  deps: Pick<ButtonDeps, 'requestPermission' | 'log'>,
): Promise<void> {
  for (const need of missing) {
    const asked = await deps.requestPermission(need.permission, need.reason);
    deps.log(describe(`request ${need.permission}`, asked));
  }
}

/** Asks for each permission a switched-on button needs and the host has not granted. */
export function askMissing(
  settings: LookupSettings,
  deps: ButtonDeps = DEVICE,
): Promise<void> {
  return askStates(lookupStates(settings), deps);
}

/** Asks for each permission a button that is on in `states` needs and the host has not granted. */
export async function askStates(
  states: readonly ButtonState[],
  deps: ButtonDeps = DEVICE,
): Promise<void> {
  const on = states.filter(state => state.on).map(state => state.button);
  await askNeeds(await missingFor(on, deps), deps);
}

/** The Settings path: the buttons follow the switches, then each missing permission is asked. */
export function settingsChanged(
  settings: LookupSettings,
  deps: ButtonDeps = DEVICE,
): Promise<void> {
  return statesChanged(lookupStates(settings), deps);
}

/** `settingsChanged` over any module's buttons (#306). */
export async function statesChanged(
  states: readonly ButtonState[],
  deps: ButtonDeps = DEVICE,
): Promise<void> {
  await syncStates(states, deps);
  await askStates(states, deps);
}

export function resetButtonsForTests(): void {
  registered.clear();
}
