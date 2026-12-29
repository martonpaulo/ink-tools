// The home page demonstration's shape recognizer, site/scripts/shapes.js (#986), with no browser.
// The 19 drawn lines come from the approved drawing's shape test (martonpaulo/workbench#3127): a tilted
// square is a square and a star is nothing. The last tests hold what the page draws to Smart Pen's
// rules: a level square, an equilateral triangle, and no clean oval. One more test keeps the page still
// while its message changes (#990).
//
//   node scripts/site_shapes.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const source = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site', 'scripts', 'shapes.js');
const sandbox = {};
sandbox.globalThis = sandbox;
vm.runInNewContext(fs.readFileSync(source, 'utf8'), sandbox, {filename: source});
const {recognize, cleanShape} = sandbox.InkShapes;

const rot = (p, t, c) => {
  const x = p[0] - c[0];
  const y = p[1] - c[1];
  return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)];
};
const wob = (p, k, u) => [p[0] + Math.sin(k * 2.3) * u, p[1] + Math.cos(k * 1.7) * u];
const poly = (v, n = 12, u = 3, start = 0) => {
  const a = [];
  let k = 0;
  for (let e = 0; e < v.length; e++) {
    for (let j = 0; j < n; j++) {
      const A = v[e];
      const B = v[(e + 1) % v.length];
      a.push(wob([A[0] + ((B[0] - A[0]) * j) / n, A[1] + ((B[1] - A[1]) * j) / n], k++, u));
    }
  }
  const r = [...a.slice(start), ...a.slice(0, start)];
  r.push(r[0]);
  return r;
};
const ell = (rx, ry, t = 0, u = 3) => {
  const a = [];
  for (let k = 0; k <= 48; k++) {
    const g = (k / 48) * 6.283;
    a.push(rot(wob([200 + Math.cos(g) * rx, 200 + Math.sin(g) * ry], k, u), t, [200, 200]));
  }
  return a;
};
const sq = [[100, 100], [300, 100], [300, 300], [100, 300]];
const rc = [[60, 130], [340, 130], [340, 270], [60, 270]];
const tri = [[200, 80], [330, 300], [70, 300]];
const star = [];
for (let i = 0; i < 10; i++) {
  const g = (i * Math.PI) / 5 - Math.PI / 2;
  const r = i % 2 ? 60 : 150;
  star.push([200 + Math.cos(g) * r, 200 + Math.sin(g) * r]);
}
const pent = [];
for (let i = 0; i < 5; i++) {
  const g = (i * 2 * Math.PI) / 5 - Math.PI / 2;
  pent.push([200 + Math.cos(g) * 140, 200 + Math.sin(g) * 140]);
}
const R = (t) => (v) => v.map((p) => rot(p, (t * Math.PI) / 180, [200, 200]));

const CASES = [
  ['square', poly(sq), 'square'],
  ['square, start mid-edge', poly(sq, 12, 3, 5), 'square'],
  ['square tilted 20', poly(R(20)(sq)), 'square'],
  ['diamond', poly(R(45)(sq)), 'square'],
  ['square, rough hand', poly(sq, 12, 7), 'square'],
  ['rectangle', poly(rc), 'rectangle'],
  ['rectangle tilted 30', poly(R(30)(rc)), 'rectangle'],
  ['circle', ell(110, 110), 'circle'],
  ['circle, rough hand', ell(110, 110, 0, 7), 'circle'],
  ['oval', ell(150, 80), 'oval'],
  ['oval tilted 35', ell(150, 80, (35 * Math.PI) / 180), 'oval'],
  ['triangle', poly(tri), 'triangle'],
  ['triangle, start mid-edge', poly(tri, 12, 3, 7), 'triangle'],
  ['triangle tilted 25', poly(R(25)(tri)), 'triangle'],
  ['triangle, rough hand', poly(tri, 12, 6), 'triangle'],
  ['star', poly(star, 6), null],
  ['open line', poly(sq).slice(0, 30), null],
  ['small dot', ell(8, 8), null],
  ['pentagon', poly(pent), 'any'],
];

test('the 19 drawn lines of the approved drawing', () => {
  assert.equal(CASES.length, 19);
  for (const [name, line, want] of CASES) {
    const got = recognize(line)?.kind ?? null;
    if (want !== 'any') assert.equal(got, want, name);
  }
});

/** Four-sided lines drawn by hand on the page: bent sides, leaning corners, ends that cross. */
const HAND_DRAWN = [
  ['bent sides', 'square', [[172, 182], [195, 187], [240, 180], [320, 171], [400, 163], [470, 160], [480, 162], [490, 210], [492, 330], [500, 420], [527, 495], [529, 520], [515, 516], [455, 515], [355, 505], [275, 491], [215, 484], [178, 489], [176, 465], [184, 420], [182, 300], [175, 168]]],
  ['a leaning side', 'square', [[355, 177], [360, 250], [364, 438], [425, 421], [500, 419], [560, 425], [632, 439], [632, 430], [615, 370], [607, 280], [611, 180], [590, 190], [540, 195], [460, 190], [380, 183], [357, 189]]],
  ['ends that cross', 'square', [[912, 367], [914, 450], [919, 551], [1000, 541], [1110, 535], [1112, 515], [1105, 470], [1074, 365], [1073, 351], [1035, 366], [985, 372], [940, 369], [899, 360]]],
  ['a small upright one', 'rectangle', [[762, 115], [766, 165], [764, 203], [793, 193], [824, 193], [824, 160], [829, 101], [780, 114], [762, 115]]],
  ['a wide one', 'rectangle', [[910, 132], [934, 259], [1000, 241], [1073, 241], [1060, 190], [1070, 131], [1040, 136], [912, 141]]],
];

/** The line with a point every 4 pixels, as the page records it. */
const dense = (line) =>
  line.flatMap((a, i) => {
    const b = line[i + 1];
    if (!b) return [a];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    return Array.from({length: n}, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });

test('a square or a rectangle drawn by an unsteady hand is never a circle or an oval (#1038)', () => {
  for (const [name, want, line] of HAND_DRAWN) {
    assert.equal(cleanShape(dense(line))?.kind, want, name);
    assert.equal(cleanShape(dense(line).reverse())?.kind, want, `${name}, drawn the other way`);
  }
});

test('a rough circle or oval at any tilt is never a square or a rectangle (#1038)', () => {
  for (let degrees = 0; degrees < 180; degrees += 5) {
    const tilt = (degrees * Math.PI) / 180;
    for (const wobble of [0, 3, 7, 10]) {
      for (const [name, line] of [['circle', ell(110, 110, tilt, wobble)], ['oval', ell(150, 80, tilt, wobble)]]) {
        const got = recognize(line)?.kind;
        assert.ok(got !== 'square' && got !== 'rectangle', `${name}, ${degrees} degrees, wobble ${wobble}: ${got}`);
      }
    }
  }
});

/** The corners of a path made of M and L steps. */
const corners = (d) => [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

test('a tilted square becomes a square level with the page, as on the tablet (#824)', () => {
  const shape = cleanShape(poly(R(20)(sq)));
  assert.equal(shape.kind, 'square');
  const [a, b, c, d] = corners(shape.path);
  assert.ok(Math.abs(a[1] - b[1]) < 0.2 && Math.abs(c[1] - d[1]) < 0.2, 'top and bottom are level');
  assert.ok(Math.abs(b[0] - c[0]) < 0.2 && Math.abs(a[0] - d[0]) < 0.2, 'the sides are upright');
  assert.ok(Math.abs(b[0] - a[0] - (c[1] - b[1])) < 0.2, 'the sides are equal');
});

test('a diamond and a rectangle turned past 45 degrees stay the size they were drawn', () => {
  const tall = cleanShape(poly(R(70)(rc)));
  assert.equal(tall.kind, 'rectangle');
  const [a, b, c] = corners(tall.path);
  assert.ok(c[1] - b[1] > b[0] - a[0], 'a rectangle drawn near upright stays upright');
});

test('a tilted triangle becomes an equilateral one that points the same way', () => {
  for (const [name, line, up] of [['up', poly(R(25)(tri)), true], ['down', poly(R(180)(tri)), false]]) {
    const shape = cleanShape(line);
    assert.equal(shape.kind, 'triangle', name);
    const [apex, right, left] = corners(shape.path);
    const sides = [[apex, right], [right, left], [left, apex]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]));
    assert.ok(Math.max(...sides) - Math.min(...sides) < 0.5, `${name}: the three sides are equal`);
    assert.ok(Math.abs(right[1] - left[1]) < 0.2, `${name}: the base is level`);
    assert.equal(apex[1] < right[1], up, `${name}: it points ${name}`);
  }
});

test('a circle is round, and an oval, a star or an open line keep the line as drawn', () => {
  assert.equal(cleanShape(ell(110, 110)).kind, 'circle');
  for (const line of [ell(150, 80), poly(star, 6), poly(sq).slice(0, 30)]) assert.equal(cleanShape(line), null);
});

test('the page reserves the room of the longest message, so nothing moves while a visitor draws (#990)', () => {
  const site = path.join(path.dirname(source), '..');
  const script = fs.readFileSync(path.join(site, 'scripts', 'demo.js'), 'utf8');
  const messages = [...script.split('const SAY = {')[1].split('};')[0].matchAll(/['`]([^'`]+)['`]/g)].map((found) => found[1]);
  const longest = messages.reduce((a, b) => (b.length > a.length ? b : a));
  const reserved = fs.readFileSync(path.join(site, 'index.html'), 'utf8').match(/data-longest="([^"]+)"/)[1];
  assert.equal(reserved, longest);
});
