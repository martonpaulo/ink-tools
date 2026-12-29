/**
 * The calls Headings makes (#252): a lasso made a native title and the lasso box resized; Collection
 * (#249) also moves each pasted piece with the resize. Kept apart from lasso.ts and page.ts, as
 * shapes.ts is for Smart Pen's Smart Shapes, so each file holds one feature's calls.
 */
import {PluginCommAPI, PluginNoteAPI} from 'sn-plugin-lib';
import {attempt, Result} from './result';
import type {Rect} from './lasso';

/** The native title styles (official types, `PluginNoteAPI.setLassoTitle`); `none` removes the title. */
export const TITLE_STYLE = {none: 0, black: 1, lightGrey: 2, darkGrey: 3, shadow: 4} as const;

export type TitleStyle = (typeof TITLE_STYLE)[keyof typeof TITLE_STYLE];

/**
 * The Heading levels: Lasso Actions' «Heading 1» to «Heading 4» buttons (#252) and Ink Pages'
 * Format › Heading (#345) use this one map onto the four native styles, level 1 the strongest: black, mid grey, light grey, then the hatch (#1029). Ink Pages reads
 * the same order from `Registry.NotefileFormatVersions.headingStyles`.
 * The SDK names of the two greys are the other way round on the Manta [measured, 2026-12-29, #1029]:
 * `lightGrey` writes `TITLESTYLE` 1157254 and draws mid grey (157), `darkGrey` writes 1201000 and
 * draws light grey (201). So level 2 takes `lightGrey` and level 3 `darkGrey`.
 */
export const HEADING_LEVELS = [1, 2, 3, 4] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

const HEADING_STYLE: Readonly<Record<HeadingLevel, TitleStyle>> = {
  1: TITLE_STYLE.black,
  2: TITLE_STYLE.lightGrey,
  3: TITLE_STYLE.darkGrey,
  4: TITLE_STYLE.shadow,
};

/** The native title style of a Heading level. */
export function headingStyle(level: HeadingLevel): TitleStyle {
  return HEADING_STYLE[level];
}

/**
 * Makes the lassoed strokes a native title of `style`, or changes the lassoed title's style
 * (official types, «setLassoTitle»); `true` means it was set.
 */
export function setLassoTitle(style: TitleStyle): Promise<Result<boolean>> {
  return attempt(() => PluginNoteAPI.setLassoTitle({style}));
}

/**
 * Resizes the lasso box to `rect`, in page pixels (official types, «resizeLassoRect»); it moved a
 * pasted piece exactly there [measured, docs/supernote.md], and what it does to a title is #252's
 * device probe. `true` means it was updated.
 */
export function resizeLassoRect(rect: Rect): Promise<Result<boolean>> {
  return attempt(() => PluginCommAPI.resizeLassoRect(rect));
}
