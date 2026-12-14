/**
 * Smart Shapes' settings (#253), one owner for every default. Smart Pen's settings file keeps them
 * (src/settings.ts, #305) and sets them here at start-up; the module's switch, not a field here,
 * turns it on and off.
 */
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import type {ShapeKind} from './recognize';

export type Settings = {
  /**
   * Per shape, a figure whose larger side is under this many millimetres stays handwriting (#850),
   * so a small circle can snap while a small arrow, which a letter can look like, stays ink.
   */
  minSizeMm: Record<ShapeKind, number>;
  shapes: Record<ShapeKind, boolean>;
};

/** About two handwriting lines (#253): the owner's x-height is about 35 to 40 px. */
export const DEFAULT_MIN_SIZE_MM = 16;
export const MIN_SIZE_CHOICES_MM = [8, 12, 16, 24, 32] as const;

export const DEFAULT_SETTINGS: Settings = {
  minSizeMm: {
    triangle: DEFAULT_MIN_SIZE_MM,
    circle: DEFAULT_MIN_SIZE_MM,
    square: DEFAULT_MIN_SIZE_MM,
    rect: DEFAULT_MIN_SIZE_MM,
    arrow: DEFAULT_MIN_SIZE_MM,
  },
  shapes: {triangle: true, circle: true, square: true, rect: true, arrow: true},
};

const MM_PER_INCH = 25.4;
/** Screen pixels per millimetre, from the pixels per inch of registry item system.screen (docs/supernote.md › Screens). */
export const PX_PER_MM = REGISTRY.systemScreen.pixelsPerInch / MM_PER_INCH;
/** The pen must stay still this long at the end of the stroke, as Snap's default. */
export const HOLD_MS = 350;
/** Jitter allowed during the hold, in screen pixels. */
export const STILL_RADIUS_PX = 12;
/** Snap's middle tolerance on its 1 (strict) to 5 (lenient) scale. */
export const TOLERANCE = 3;
/** Arrows within this angle of the page axes are straightened; rectangles always are (#824). */
export const SNAP_DEGREES = 8;

let current: Settings = DEFAULT_SETTINGS;

export function getSettings(): Settings {
  return current;
}

export function setSettings(next: Settings): void {
  current = next;
}

/** Each shape's smallest size in screen pixels. */
export function minSizePx(settings: Settings): Record<ShapeKind, number> {
  return Object.fromEntries(
    Object.entries(settings.minSizeMm).map(([kind, mm]) => [kind, mm * PX_PER_MM]),
  ) as Record<ShapeKind, number>;
}
