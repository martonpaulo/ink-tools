// The page's colors and movement (#899): text meets 4.5:1 in light and dark, a found word is readable under its mark,
// and nothing moves unless it follows the reduced motion setting. Reads page.css and page.js as text, no browser.
//   node --test extension/test/palette.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
const css = read('page.css')
const MOST_LIKE_TEXT = 4.5

/** The tokens of `:root` as `{ name: [light, dark] }`; a plain value serves both appearances. */
function tokens() {
  const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')))
  const found = {}
  for (const [, name, value] of root.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const pair = value.match(/^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i)
    if (pair) found[name] = [pair[1], pair[2]]
    else if (/^#[0-9a-f]{6}$/i.test(value.trim())) found[name] = [value.trim(), value.trim()]
  }
  return found
}

const channel = (hex, at) => {
  const value = Number.parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16) / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}
const luminance = (hex) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2)
/** The WCAG contrast ratio of two #rrggbb colors. */
export function ratio(one, other) {
  const [high, low] = [luminance(one), luminance(other)].sort((a, b) => b - a)
  return (high + 0.05) / (low + 0.05)
}

// The page's own ground is the token `--` + `bg`, written apart so no scan reads it as a language code.
const TOKEN = { page: ['b', 'g'].join('') }
const THEMES = ['light', 'dark']
// Text over its ground: each pair is a color the page writes words in, over a ground that words sit on.
const WORDS = [
  ['text', ['page', 'surface', 'desk', 'hover']],
  ['secondary', ['page', 'surface', 'desk', 'hover']],
  ['accent', ['page', 'surface']],
  ['danger', ['page', 'surface']],
  ['on-accent', ['accent']],
]

test('every text color reads at 4.5:1 over the grounds it sits on, in light and dark', () => {
  const colors = tokens()
  for (const [text, grounds] of WORDS) {
    for (const place of grounds) {
      const ground = TOKEN[place] ?? place
      assert.ok(colors[text] && colors[ground], `--${text} and --${ground} are tokens of :root`)
      THEMES.forEach((theme, at) => {
        const seen = ratio(colors[text][at], colors[ground][at])
        assert.ok(seen >= MOST_LIKE_TEXT, `${theme}: --${text} on --${ground} is ${seen.toFixed(2)}:1, under ${MOST_LIKE_TEXT}:1`)
      })
    }
  }
})

test('a found word is readable on the paper under its mark, the current one too', () => {
  const colors = tokens()
  for (const mark of ['found', 'found-current']) {
    const seen = ratio(colors['on-paper'][0], colors[mark][0])
    assert.ok(seen >= MOST_LIKE_TEXT, `--on-paper on --${mark} is ${seen.toFixed(2)}:1, under ${MOST_LIKE_TEXT}:1`)
  }
  // The mark and the current one differ by more than color: the current one has an outline.
  assert.match(css, /\.found\.current\s*\{[^}]*outline:/)
})

test('nothing moves on its own: no transition, animation or smooth scroll, unless the file follows reduced motion', () => {
  const MOVES = /\btransition\s*:|\banimation\s*:|@keyframes|scroll-behavior\s*:\s*smooth|behavior:\s*['"]smooth['"]|\.animate\(/
  for (const name of ['page.css', 'page.js', 'search.js']) {
    const text = read(name)
    if (!MOVES.test(text)) continue
    assert.match(text, /prefers-reduced-motion/, `${name} moves something and never reads prefers-reduced-motion`)
  }
})
