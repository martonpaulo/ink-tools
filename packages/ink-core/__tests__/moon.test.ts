import {MOON_LETTERS, MOON_TEMPLATES, recognizeMoonLetter} from '../src/moon';
import type {Point, Strokes} from '../src/moon';

// A small seeded generator, so the noise is the same on every run.
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Draws a template again: another size and place, another point density, jitter on every point. */
function redraw(strokes: Strokes, seed: number, noise: number): Strokes {
  const rnd = random(seed);
  const size = 150 + rnd() * 200;
  const ox = 500 * rnd();
  const oy = 800 * rnd();
  return strokes.map(stroke => {
    const out: Point[] = [];
    for (let i = 0; i + 1 < stroke.length; i++) {
      const a = stroke[i];
      const b = stroke[i + 1];
      const pieces = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < pieces; k++) {
        const t = k / pieces;
        out.push({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
      }
    }
    out.push(stroke[stroke.length - 1]);
    return out.map(p => ({
      x: ox + (p.x + (rnd() - 0.5) * noise) * size,
      y: oy + (p.y + (rnd() - 0.5) * noise) * size,
    }));
  });
}

describe('recognizeMoonLetter', () => {
  it('has a template for each of the 26 letters', () => {
    expect(MOON_LETTERS).toBe(String.fromCharCode(...Array.from({length: 26}, (_, i) => 65 + i)));
  });

  it.each([...MOON_LETTERS])('reads %s again, drawn with noise', letter => {
    for (let seed = 1; seed <= 5; seed++) {
      const strokes = redraw(MOON_TEMPLATES[letter], seed, 0.08);
      expect(recognizeMoonLetter(strokes)?.letter).toBe(letter);
    }
  });

  it('tells letters that differ only by orientation apart', () => {
    const pairs = ['CD', 'UW', 'AV', 'KX', 'RS', 'PQ', 'FG', 'BJ', 'EM', 'LY', 'IT', 'NZ', 'HO'];
    for (const [a, b] of pairs) {
      expect(recognizeMoonLetter(redraw(MOON_TEMPLATES[a], 7, 0.08))?.letter).toBe(a);
      expect(recognizeMoonLetter(redraw(MOON_TEMPLATES[b], 7, 0.08))?.letter).toBe(b);
    }
  });

  it('does not depend on the direction a stroke is drawn', () => {
    const reversed = MOON_TEMPLATES.E.map(s => [...s].reverse());
    expect(recognizeMoonLetter(reversed)?.letter).toBe('E');
  });

  it('returns nothing for a group with no point', () => {
    expect(recognizeMoonLetter([])).toBeUndefined();
    expect(recognizeMoonLetter([[]])).toBeUndefined();
  });
});
