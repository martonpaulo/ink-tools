/** «Break Apart»'s text box to strokes (#711): the strokes fill the box's own rect, line by line. */
import {lineHeight} from '@ink-tools/ink-core';
import {textStrokes, type TextRect} from '../src/insert/textStrokes';

const RECT: TextRect = {left: 100, top: 200, right: 700, bottom: 400};
const SIZE = 32;

function strokesOf(text: string, rect = RECT, size = SIZE) {
  const made = textStrokes(text, rect, size);
  if (!made.ok) {
    throw new Error(`refused: ${made.missing}`);
  }
  return made.strokes;
}

test("a text box's text, size and rect give strokes inside the same rect", () => {
  const strokes = strokesOf('Olá, coração! Ação.');
  expect(strokes.length).toBeGreaterThan(10);
  for (const p of strokes.flat()) {
    expect(p.x).toBeGreaterThanOrEqual(RECT.left);
    expect(p.x).toBeLessThanOrEqual(RECT.right);
    expect(p.y).toBeGreaterThanOrEqual(RECT.top);
    expect(p.y).toBeLessThanOrEqual(RECT.top + lineHeight(SIZE));
  }
});

test('the letters take the font size: a capital is about as tall as the font size says', () => {
  const ys = strokesOf('H').flat().map(p => p.y);
  const tall = Math.max(...ys) - Math.min(...ys);
  expect(tall).toBeGreaterThan(SIZE * 0.5);
  expect(tall).toBeLessThan(SIZE);
});

test('line breaks are kept, and an empty line keeps its place', () => {
  const height = lineHeight(SIZE);
  const rowOf = (y: number) => Math.floor((y - RECT.top) / height);
  const rows = new Set(strokesOf('one\n\nthree').flat().map(p => rowOf(p.y)));
  expect([...rows].sort()).toEqual([0, 2]);
});

test("words wrap at the rect's width", () => {
  const narrow: TextRect = {...RECT, right: RECT.left + 150};
  const strokes = strokesOf('words that wrap in a narrow box', narrow);
  for (const p of strokes.flat()) {
    expect(p.x).toBeLessThanOrEqual(narrow.right);
  }
  expect(Math.max(...strokes.flat().map(p => p.y))).toBeGreaterThan(RECT.top + lineHeight(SIZE));
});

test('spaces and trailing spaces draw nothing', () => {
  expect(strokesOf('   ')).toEqual([]);
  expect(strokesOf('a  ').length).toBe(strokesOf('a').length);
});

test('a character the font lacks refuses the text by name', () => {
  expect(textStrokes('a → b', RECT, SIZE)).toEqual({ok: false, missing: '→'});
});
