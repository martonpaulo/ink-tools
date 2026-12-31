#!/usr/bin/env node
// The site's help of Ink Pages (#910), from the extension's own: extension/help.js and its keys, keys.js, are the one
// source, so the two never differ. Writes the fragment that site-source/site.json names; `--check` fails when it is old.
//
// Usage: node apps/ink-pages/scripts/site-help.mjs [--check]
import fs from 'node:fs'
import path from 'node:path'
import { HELP, KEY_GROUPS, keyName } from '../extension/help.js'
import { keysShown } from '../extension/keys.js'

const FRAGMENT = path.join(import.meta.dirname, '../../../site-source/fragments/help-ink-pages.html')
const escaped = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const listed = (tag, items) => [`  <${tag}>`, ...items.map((item) => `    <li>${item}</li>`), `  </${tag}>`]
const ways = (name, mac) => keysShown(name, mac).map((way) => `<kbd>${escaped(way)}</kbd>`).join(' or ')

/** One key: its use, then its ways, and those of a Mac when they are others. */
function keyLine(name) {
  const [other, mac] = [ways(name, false), ways(name, true)]
  return `<strong>${escaped(keyName(name))}</strong>: ${other}${mac === other ? '' : `; on a Mac, ${mac}`}`
}

function block(one) {
  if (one.p) return [`  <p>${escaped(one.p)}</p>`]
  if (one.steps) return listed('ol', one.steps.map(escaped))
  if (one.terms) return listed('ul', one.terms.map(([term, meaning]) => `<strong>${escaped(term)}.</strong> ${escaped(meaning)}`))
  return KEY_GROUPS.flatMap(({ title, names }) => [`  <h3>${escaped(title)}</h3>`, ...listed('ul', names.map(keyLine))])
}

export const fragment = () => [
  '<!-- Written by apps/ink-pages/scripts/site-help.mjs from the extension\'s help.js and keys.js (#910): edit those. -->',
  '<div class="page-body">',
  ...HELP.flatMap(({ id, title, body }) => [`  <h2 id="${id}">${escaped(title)}</h2>`, ...body.flatMap(block), '']),
  '  <p>For the plugins of the tablet, see <a href="/help/">the help of Ink Tools</a>.</p>',
  '</div>', '',
].join('\n')

if (process.argv[1] === import.meta.filename) {
  const made = fragment()
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(FRAGMENT) || fs.readFileSync(FRAGMENT, 'utf8') !== made) {
      console.error('site-help: site-source/fragments/help-ink-pages.html is old; run node apps/ink-pages/scripts/site-help.mjs and build the site')
      process.exit(1)
    }
    console.log('site-help: ok')
  } else fs.writeFileSync(FRAGMENT, made)
}
