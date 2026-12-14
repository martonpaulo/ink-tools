/**
 * Retouch's edits (#136): each one is a button of the editor view and a switch in Settings. A new
 * edit is one entry appended to the registry item `image-editing.styles` (#356); the editor and
 * the Settings view follow it. The lasso menu holds one «Image Editing» row, which opens the
 * editor (#226).
 */
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {copy} from './copy';
import type {StyleId} from './native';

/** Every edit's id, in `ORDER`; the registry item `image-editing.styles` owns the list (#356). */
export type EditId = (typeof REGISTRY.imageEditingStyles.edits)[number];

export type EditDefinition = {
  id: EditId;
  name: string;
};

/** The one lasso button, «Image Editing», which opens the editor view (#226). */
export const EDITOR_BUTTON_ID = 300;

/** The toolbar button «Image Editing», which the owner can pin; the same editor (#248). */
export const EDITOR_TOOLBAR_ID = 301;

/** The edits in their order, as the registry list holds them (#131, #134, #137). */
const ORDER: readonly EditId[] = REGISTRY.imageEditingStyles.edits;

export const EDITS: readonly EditDefinition[] = ORDER.map(id => ({
  id,
  name: copy[`edit.${id}`],
}));

/** The grid's styles in their default order (#133); each is a switch in Settings. */
export const STYLE_ORDER: readonly StyleId[] = REGISTRY.imageEditingStyles.styles;

export type StyleDefinition = {id: StyleId; name: string};

export const STYLES: readonly StyleDefinition[] = STYLE_ORDER.map(id => ({
  id,
  name: copy[`style.${id}`],
}));

export type RetouchSettings = {
  edits: Record<EditId, boolean>;
  styles: Record<StyleId, boolean>;
  /** Saves each edit's input and mask as PNGs for the Mac to pull (#134); off by default. */
  debug: boolean;
};

const allOn = <K extends string>(ids: readonly K[]) =>
  Object.fromEntries(ids.map(id => [id, true])) as Record<K, boolean>;

/** Every edit and style starts on: the plugin exists for them, and none needs a permission. */
export const defaultSettings: RetouchSettings = {
  edits: allOn(ORDER),
  styles: allOn(STYLE_ORDER),
  debug: false,
};

export function setEdit(
  settings: RetouchSettings,
  id: EditId,
  on: boolean,
): RetouchSettings {
  return {...settings, edits: {...settings.edits, [id]: on}};
}

export function setStyle(
  settings: RetouchSettings,
  id: StyleId,
  on: boolean,
): RetouchSettings {
  return {...settings, styles: {...settings.styles, [id]: on}};
}

export function enabledStyles(settings: RetouchSettings): StyleId[] {
  return STYLE_ORDER.filter(id => settings.styles[id]);
}

/** The edits switched on; Styles only while at least one style is, so the grid is never empty. */
export function enabledEdits(settings: RetouchSettings): EditDefinition[] {
  return EDITS.filter(
    edit =>
      settings.edits[edit.id] &&
      (edit.id !== 'styles' || enabledStyles(settings).length > 0),
  );
}

export function editOf(id: EditId): EditDefinition {
  return EDITS.find(edit => edit.id === id)!;
}

// shortcut: the settings live in memory and reset when Retouch restarts, as Lingo's do; upgrade
// when the plugin storage lands (#40). One copy, so the editor reads the switches Settings set.
let current: RetouchSettings = defaultSettings;

export function currentSettings(): RetouchSettings {
  return current;
}

export function rememberSettings(next: RetouchSettings): void {
  current = next;
}
