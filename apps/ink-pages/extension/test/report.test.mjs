// «Report a Bug» (#659), in Node: the address holds only the form, the title, the tool, the version, the
// browser and the system, every field is one of the form's ids, and the repository's form lists Ink Pages.
//   node --test extension/test/report.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { reportBugUrl, systemFacts } from '../report.js'

const FORM = fs.readFileSync(path.join(import.meta.dirname, '../../../../.github/ISSUE_TEMPLATE/bug_report.yml'), 'utf8')

test('the address holds no note name, no text and no path', () => {
  const url = new URL(reportBugUrl({ version: '0.1.0', browser: 'Brave', system: 'macOS' }))
  assert.equal(`${url.origin}${url.pathname}`, 'https://github.com/martonpaulo/ink-tools/issues/new')
  assert.deepEqual([...url.searchParams.keys()], ['template', 'title', 'tool', 'version', 'system'])
  assert.equal(url.searchParams.get('system'), 'Brave on macOS')
  assert.doesNotMatch(url.search, /\.note|%2F|\/Users|file:/)
  for (const key of url.searchParams.keys()) if (!['template', 'title'].includes(key)) assert.match(FORM, new RegExp(`id: ${key}\\n`))
})

test('the form lists Ink Pages for the browser, as the address names it', () => {
  const tool = new URL(reportBugUrl({ version: '1', browser: 'b', system: 's' })).searchParams.get('tool')
  assert.ok(FORM.includes(`- ${tool}\n`))
})

test('the facts are the browser and the system only, with a word when the browser says nothing', () => {
  assert.deepEqual(systemFacts({ brave: {}, userAgentData: { platform: 'macOS', brands: [] } }), { browser: 'Brave', system: 'macOS' })
  assert.deepEqual(systemFacts({ userAgentData: { platform: 'Linux', brands: [{ brand: 'Not A;Brand' }, { brand: 'Chromium' }, { brand: 'Google Chrome' }] } }), { browser: 'Google Chrome', system: 'Linux' })
  assert.deepEqual(systemFacts({ platform: 'MacIntel' }), { browser: 'a Chromium browser', system: 'MacIntel' })
})
