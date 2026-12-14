/**
 * A text box's text as pen strokes, for «Break Apart» (#711, #848): drawn with a single-line font,
 * one stroke per pen line, so the result reads as handwriting and «Recognize as Text» can read it
 * again; tracing the tablet's own font would give each letter's outline instead. The font is EMS
 * Readability (SIL OFL 1.1, NOTICE.md), whose glyphs cover the Latin-1 letters Portuguese needs;
 * `scripts/build_stroke_font.py` writes its data. Pure: no SDK, no file, no network.
 */
import {lineHeight} from '@ink-tools/ink-core';
import FONT from '../data/stroke-font.json';
import {pathPolylines, type Polyline} from './strokes';

/** A text box's rect in page pixels, as sn-adapter's `TextBoxInput` has it. */
export type TextRect = {left: number; top: number; right: number; bottom: number};

/** The strokes, or the first character the font has no glyph for, which refuses the text by name. */
export type TextStrokes = {ok: true; strokes: Polyline[]} | {ok: false; missing: string};

const GLYPHS = FONT.glyphs as unknown as Record<string, [number, string]>;
/** A tab is drawn as one space. */
const SPACE = ' ';

const advance = (char: string) => (GLYPHS[char] ?? [FONT.advance])[0];

/** The text's lines as the box shows them: its own line breaks, then words wrapped at `width` font units. */
function layout(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\t/g, SPACE).split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(SPACE)) {
      const next = line === '' ? word : `${line}${SPACE}${word}`;
      if (line === '' || measure(next) <= width) {
        line = next;
        // A word longer than the box breaks between its characters.
        while (measure(line) > width && line.length > 1) {
          let cut = line.length - 1;
          while (cut > 1 && measure(line.slice(0, cut)) > width) {
            cut -= 1;
          }
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      } else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

function measure(line: string): number {
  return [...line].reduce((sum, char) => sum + advance(char), 0);
}

/**
 * The text drawn in `rect` at `fontSize` page pixels to the em: its line breaks kept, words
 * wrapped at the rect's width, each line `lineHeight(fontSize)` high with the font's ascent and
 * descent centred in it, as ink-core lays out page text.
 */
export function textStrokes(text: string, rect: TextRect, fontSize: number): TextStrokes {
  const missing = [...text].find(char => !/\s/.test(char) && GLYPHS[char] === undefined);
  if (missing !== undefined) {
    return {ok: false, missing};
  }
  const scale = fontSize / FONT.unitsPerEm;
  const height = lineHeight(fontSize);
  const strokes: Polyline[] = [];
  layout(text, (rect.right - rect.left) / scale).forEach((line, row) => {
    const baseline = rect.top + row * height + (height - fontSize) / 2 + FONT.ascent * scale;
    let pen = rect.left;
    for (const char of line) {
      const [width, path] = GLYPHS[char] ?? [FONT.advance, ''];
      for (const stroke of pathPolylines(path)) {
        strokes.push(stroke.map(p => ({x: pen + p.x * scale, y: baseline - p.y * scale})));
      }
      pen += width * scale;
    }
  });
  return {ok: true, strokes};
}
