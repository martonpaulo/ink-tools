import {answerKept, selfCrossings, shaftHeight, strokeKept, wordKept} from '../src/conversion/shapes';
import type {InkStroke, Point, Word} from '../src/conversion/words';
import {letter, scribble, stroke} from '../testing/ink';

const wordOf = (strokes = [letter(0), letter(30)], letterHeight = 40): Word => ({
  strokes,
  rect: {left: 0, top: 100, right: 50, bottom: 140},
  letterHeight,
});

test('an ordinary word goes on to recognition', () => {
  expect(wordKept(wordOf())).toBeNull();
  expect(answerKept('café', wordOf())).toBeNull();
});

test('a stroke far taller than the letters stays handwriting', () => {
  expect(strokeKept(stroke(0, 0, 30, 120), 40)).toBe('tall');
  expect(strokeKept(stroke(0, 60, 20, 80), 40)).toBeNull(); // an «l» is twice the x-height
});

test('an underline or an arrow shaft stays handwriting', () => {
  expect(strokeKept(stroke(0, 140, 400, 6), 40)).toBe('long');
  expect(strokeKept(stroke(0, 100, 100, 10), 40)).toBeNull(); // a dash in a word
});

// #822: the shaft is measured, not the box, so a head taller than half a letter keeps the arrow.
const shaftThenHead = (head: Point[]): InkStroke => {
  const points = [0, 100, 200, 300, 400].map(x => ({x, y: 120})).concat(head);
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  return {
    id: 'arrow',
    rect: {left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys)},
    points,
  };
};

test('an arrow with a closed or an open head stays handwriting', () => {
  const closed = shaftThenHead([{x: 370, y: 95}, {x: 370, y: 145}, {x: 400, y: 120}]);
  const open = shaftThenHead([{x: 370, y: 95}, {x: 400, y: 120}, {x: 370, y: 145}]);
  expect(closed.rect.bottom - closed.rect.top).toBeGreaterThan(40); // taller than a letter
  expect(strokeKept(closed, 40)).toBe('long');
  expect(strokeKept(open, 40)).toBe('long');
  expect(wordKept(wordOf([letter(0), closed]))).toBe('long');
});

test('a long word in one stroke is not a line', () => {
  expect(shaftHeight(stroke(0, 100, 400, 40))).toBe(40);
  expect(strokeKept(stroke(0, 100, 400, 40), 40)).toBeNull();
});

test('a scribble stays handwriting', () => {
  const spiral = scribble(0, 100);
  expect(selfCrossings(spiral.points)).toBeGreaterThanOrEqual(8);
  expect(strokeKept(spiral, 40)).toBe('scribble');
  expect(selfCrossings(letter(0).points)).toBe(0);
});

test('one kept stroke keeps the whole word', () => {
  expect(wordKept(wordOf([letter(0), stroke(30, 0, 30, 200)]))).toBe('tall');
});

test('very large writing is a drawing', () => {
  expect(wordKept(wordOf([stroke(0, 0, 300, 300)], 300))).toBe('large');
});

test('an answer that is not a word keeps the strokes', () => {
  expect(answerKept('  ', wordOf())).toBe('empty');
  expect(answerKept('→ —', wordOf())).toBe('no letter');
  // A circle read as «O»: one character for ink wider than two letter heights.
  const circle = {...wordOf(), rect: {left: 0, top: 0, right: 200, bottom: 200}};
  expect(answerKept('O', circle)).toBe('one character');
  expect(answerKept('a', wordOf())).toBeNull();
});

test('a tall letter with an accent is still a word («lá»)', () => {
  const word = wordOf([stroke(0, 60, 20, 80), letter(30), stroke(32, 85, 10, 10)], 40);
  expect(wordKept(word)).toBeNull();
});

// The device check of #821: «três palavras curtas», heights in px from the plugin log. The letter band
// is 29 px; «t» and «l» rise above it, «p» falls below it, and the accents sit over it.
const LOGGED = [79, 8, 29, 30, 14, 29, 73, 29, 58, 25, 36, 23, 28, 26, 33, 25, 29, 77, 1, 30, 33];
const BASELINE = 300;
function loggedLine(): InkStroke[] {
  return LOGGED.map((h, i) => {
    const left = i * 25;
    if (h < 15) {
      return stroke(left, BASELINE - 29 - 6 - h, 8, h); // an accent over the band
    }
    if (h > 50 && i % 2 === 0) {
      return stroke(left, BASELINE - h, 12, h); // an ascender, on the baseline
    }
    if (h > 50) {
      return stroke(left, BASELINE - 29, 12, h); // a descender, from the band's top
    }
    return stroke(left, BASELINE - h, 20, h);
  });
}
const lineWord = (strokes: InkStroke[]): Word => ({
  strokes,
  rect: {left: 0, top: BASELINE - 80, right: 600, bottom: BASELINE + 50},
  letterHeight: 29,
});

test('ascenders and descenders of a written line are letters, not drawings (#821)', () => {
  expect(wordKept(lineWord(loggedLine()))).toBeNull();
});

test('a drawing among the letters of that line still stays handwriting (#821)', () => {
  // A stroke of the same 79 px that leaves the band on both sides, and one that rises far above it.
  const across = stroke(600, BASELINE - 29 - 25, 12, 79);
  expect(wordKept(lineWord([...loggedLine(), across]))).toBe('tall');
  const high = stroke(600, BASELINE - 29 - 90, 12, 79);
  expect(wordKept(lineWord([...loggedLine(), high]))).toBe('tall');
});
