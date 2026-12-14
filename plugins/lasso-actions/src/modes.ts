/**
 * Lookup's picture modes (#111): one lasso button each, chosen before the search, never a toggle
 * after it (AGENTS.md › Rules). This is the one owner of each mode's button id, name, Settings key
 * and search style, and of the translation buttons' ids; the button registration and Settings read
 * them from here. The names follow the wording of Supernote's own lasso menu («New Sticker»): a
 * verb and a noun in title case (owner, 2026-11-16, #167).
 */
import {
  ALL_DIRECTIONS,
  Direction,
  directionId,
  legacyDirectionId,
} from '@ink-tools/ink-core';
import type {PictureMode, SourceAdapter} from '@ink-tools/picture-search';
import {copy} from './copy';

/**
 * The first button id of Lookup: its own range since it was first installed beside the retired
 * picture plugin (owner D40, #288).
 */
export const FIRST_BUTTON_ID = 1000;

export type Mode = {
  kind: PictureMode;
  /** Its lasso button's id, or null for a mode only «Choose Image…» searches (#754). */
  buttonId: number | null;
  /** The lasso button's name, or the Choose tab's for a mode with no button; the log names it. */
  name: string;
  /** The Settings switch its runs follow: its own button's, else Choose's (#754). */
  settingKey: 'illustration' | 'choose';
  /**
   * The search's «Photos too» context (#70): false asks Commons for drawings first, true for every
   * picture at once.
   */
  photos: boolean;
  /** The sources this mode leaves out, by adapter name. */
  skipSources: readonly string[];
  /**
   * The picture goes in as a Supernote sticker, through the SDK's `insertSticker`, so it can be
   * used again; else as a picture (#35, owner D32 A).
   */
  sticker: boolean;
  /** Its lasso button's icon file in `assets/` (#107, `src/icons.ts`), or null with no button. */
  icon: string | null;
};

export const MODES: readonly Mode[] = [
  {
    // Drawings, engravings and OpenMoji: Ink2Pic's «Drawings» style, line art first.
    kind: 'illustration',
    buttonId: FIRST_BUTTON_ID,
    name: copy['button.sticker'],
    settingKey: 'illustration',
    photos: false,
    skipSources: [],
    sticker: true,
    icon: 'sticker.png',
  },
  {
    // Real photos: Commons with no drawings filter; clip art and symbols are no photos. Only
    // «Choose Image…» searches it: its «Insert Image» button is gone (owner, 2026-12-07, #754).
    kind: 'photo',
    buttonId: null,
    name: copy['choose.photo'],
    settingKey: 'choose',
    photos: true,
    skipSources: ['openclipart', 'openmoji'],
    sticker: false,
    icon: null,
  },
];

/** Headings' first id (#252), 1000 after Lookup's, clear of every Lookup id (src/headings/buttons.ts). */
export const FIRST_HEADING_ID = FIRST_BUTTON_ID + 1000;

/** The «Heading 1» to «Heading 4» rows of earlier builds (#252), replaced by «Make Heading…» (#820). */
export const RETIRED_HEADING_IDS: readonly number[] = [0, 1, 2, 3].map(index => FIRST_HEADING_ID + index);

/**
 * The lasso rows of earlier builds: «Insert Image», FIRST_BUTTON_ID + 1 (#754), and the four Heading
 * rows (#820). A tablet keeps a button by its id across updates, so start-up asks to remove each,
 * and no id is used again.
 */
export const RETIRED_BUTTON_IDS: readonly number[] = [FIRST_BUTTON_ID + 1, ...RETIRED_HEADING_IDS];

/** «Choose Image…»'s tabs in order, Photos first and open first (owner, 2026-12-07, #754). */
export const CHOOSE_MODES: readonly Mode[] = (['photo', 'illustration'] as const).map(
  kind => MODES.find(mode => mode.kind === kind) as Mode,
);

/** «Choose Image» (#156): after «Insert Definition», FIRST_BUTTON_ID + 2 (src/definition.ts). */
export const CHOOSE_BUTTON_ID = FIRST_BUTTON_ID + 3;
export const CHOOSE_BUTTON_NAME = copy['button.choose'];

/** One translation button: its direction, its Settings key and its id and name. */
export type Translation = {
  direction: Direction;
  /** Its key in the Settings' `directions` map. */
  key: string;
  buttonId: number;
  name: string;
  /** Its lasso button's icon file in `assets/`, one per direction (#107, `src/icons.ts`). */
  icon: string;
};

/**
 * One «Translate Español → Português» button per direction (#174), after «Choose Image»: the first id is #158's
 * «Insert translation», and each direction keeps its place in `ALL_DIRECTIONS`, so a new pair adds
 * ids after the others and never moves one.
 */
export const TRANSLATIONS: readonly Translation[] = ALL_DIRECTIONS.map(
  (direction, index) => ({
    direction,
    key: directionId(direction),
    buttonId: CHOOSE_BUTTON_ID + 1 + index,
    name: copy['button.translate'](direction),
    // The icon files keep the key before #500: `translate-es-pt.png`.
    icon: `translate-${legacyDirectionId(direction)}.png`,
  }),
);

/** The sources a mode searches, in the registry's order. */
export function modeAdapters(
  mode: Mode,
  adapters: readonly SourceAdapter[],
): SourceAdapter[] {
  return adapters.filter(adapter => !mode.skipSources.includes(adapter.name));
}
