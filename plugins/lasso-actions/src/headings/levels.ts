/**
 * Headings' pure rules (#252): which native title style each level gets, and where a heading goes.
 * The host's title has four styles and no levels, so «Heading 1» to «Heading 4» is a map onto them
 * (the #252 Plan's map, accepted). A heading sits on its own line at the page's leading margin
 * (owner D78 A, D81 A), at the size Settings › «Heading Size» names (owner D90): its handwriting's
 * own size, the default, or the full writing width, which stretches the strokes to it, since the
 * tablet cannot widen a title past its strokes otherwise (device round 7).
 */
import {lineHeight, SIDE_MARGIN_PX, typedWidth, type Rect, type Size} from '@ink-tools/ink-core';
import {headingStyle, type HeadingLevel, type TitleStyle} from '@ink-tools/sn-adapter/official';

/** The level map is sn-adapter's, which Ink Pages' Format › Heading shares (#345). */
export {HEADING_LEVELS, type HeadingLevel} from '@ink-tools/sn-adapter/official';

/** Settings › «Heading Size» (owner D90): `own`, the handwriting's own size, or `full`, the writing width. */
export const HEADING_SIZES = ['own', 'full'] as const;
export type HeadingSize = (typeof HEADING_SIZES)[number];
export const DEFAULT_HEADING_SIZE: HeadingSize = 'own';

/**
 * What a heading of lassoed handwriting becomes (#820): `typed`, a typed text box (#755, the
 * default), or `ink`, the strokes kept and titled. A lassoed text box is titled as it is either way.
 */
export const HEADING_FORMS = ['typed', 'ink'] as const;
export type HeadingForm = (typeof HEADING_FORMS)[number];
export const DEFAULT_HEADING_FORM: HeadingForm = 'typed';

export function levelStyle(level: HeadingLevel): TitleStyle {
  return headingStyle(level);
}

/**
 * The page's margin on each side, in page pixels, between the edge and the writing width: the
 * shared page area's side margin, past the note toolbar's band on either side, so a heading's first
 * letter never sits under a left toolbar (#577; at 96 «livro» showed as «ivro»).
 */
export const HEADING_MARGIN = SIDE_MARGIN_PX;

/**
 * The space NOTE's lasso rect holds around its ink on each side, in page pixels (device round 12,
 * #252: an Own Size heading sent to x 96 to 352 saved its TITLERECT at 101 to 347, and a Full Width
 * one sent to 96 to 1824 saved 121 to 1803, the same space scaled with the strokes).
 */
export const LASSO_SPACE = 5;

/**
 * Where the heading of the lassoed `rect` goes on a page of `page` size: at the leading margin, at
 * the lasso's own top and height, so it stays on its line. With `own` it keeps the handwriting's
 * width and proportions: `resizeLassoRect` scales the strokes to the rect it is given, and the
 * title's box is its strokes' box (device round 7, #252: a 290 px lasso sent to 1,728 px stretched
 * «save» from 280 to 1,666 px), so only `full` makes it as wide as the writing width, stretching
 * the strokes. A lasso wider than the writing width starts nearer the edge, never past it; one
 * that reaches past the page's foot is moved back onto it; null when the page is narrower than its
 * margins or the rect is empty.
 */
export function placement(
  rect: Rect,
  page: Size,
  size: HeadingSize = DEFAULT_HEADING_SIZE,
  margin = HEADING_MARGIN,
): Rect | null {
  const height = rect.bottom - rect.top;
  if (rect.right - rect.left <= 0 || height <= 0 || page.width <= 2 * margin) {
    return null;
  }
  if (size === 'full') {
    // The lasso box spans the writing width, its edges on the margins, so neither edge sits under a
    // toolbar band (#577); its ink lands inside by the lasso's own space, scaled.
    return {left: margin, right: page.width - margin, ...rows(rect, page, height)};
  }
  const width = rect.right - rect.left;
  const left = Math.min(margin, Math.max(0, page.width - width));
  return {left: Math.round(left), right: Math.round(left + width), ...rows(rect, page, height)};
}

/** The lasso's own top and height, moved back onto the page when it reaches past the foot. */
function rows(rect: Rect, page: Size, height: number): Pick<Rect, 'top' | 'bottom'> {
  const tall = Math.min(height, page.height);
  const top = Math.min(Math.max(0, rect.top), page.height - tall);
  return {top: Math.round(top), bottom: Math.round(top + tall)};
}


/**
 * A typed heading's bold font size in page pixels, by level (owner, 2026-12-07, #755): the tablet's
 * Heading styles carry no size for a text box. Levels 1 and 2 are the sizes #404 measured.
 */
export const HEADING_FONT_SIZES: Record<HeadingLevel, number> = {1: 64, 2: 56, 3: 48, 4: 40};

/**
 * The typed heading box of `text` at `level` (#755): at the leading margin, from the lasso's own top,
 * or ending at the lasso's bottom when the box is shorter than the lasso (#869),
 * `full` as wide as the writing area, `own` as wide as the text, never past the writing area, and
 * as tall as its wrapped lines; moved back onto the page when it reaches past the foot. Null when
 * the page is narrower than its margins or the text is empty.
 * The width is ink-core's Roboto measure of the text plus a font size each side, as Smart Pen's
 * converted word (#590): the average share made «notes» at level 4 110 px wide, and the tablet
 * wrapped it «not/es» (Manta, 2026-12-14, #820).
 */
export function headingBox(
  text: string,
  level: HeadingLevel,
  rect: Rect,
  page: Size,
  size: HeadingSize = DEFAULT_HEADING_SIZE,
  margin = HEADING_MARGIN,
): Rect | null {
  const writing = page.width - 2 * margin;
  if (text.trim() === '' || writing <= 0) {
    return null;
  }
  const fontSize = HEADING_FONT_SIZES[level];
  const pad = 2 * fontSize;
  const textWidth = typedWidth(text, fontSize);
  const width = size === 'full' ? writing : Math.min(writing, textWidth + pad);
  const lines = Math.max(1, Math.ceil(textWidth / Math.max(1, width - pad)));
  const height = lines * lineHeight(fontSize);
  // A box shorter than the lassoed writing ends where the writing ended, so the text after it stays
  // close: placed from the top of a 180 px lasso, Heading 1's 96 px box left 84 px of it empty
  // below (Manta, 2026-12-30, #869).
  const top = Math.max(rect.top, rect.bottom - height);
  return {left: margin, right: margin + width, ...rows({...rect, top}, page, height)};
}
