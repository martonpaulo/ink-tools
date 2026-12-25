// The shell contract (#997), in Node with no browser: the page's modules ask `shell.js` and never the extension,
// an adapter that keeps no edit is told at once, and either adapter can be removed with the page still whole.
//   node --test extension/test/shell.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { saveEdit } from '../queue.js'
import { CALLS, shell, useShell } from '../shell.js'

const SOURCE = path.join(import.meta.dirname, '..')
const read = (...parts) => fs.readFileSync(path.join(SOURCE, ...parts), 'utf8')
const edit = { note: 'a.note', base: 'hash', change: {} }

test('with no shell loaded the page says so, never a silent success', async () => {
  await assert.rejects(() => saveEdit(edit, 'k'), /no shell/)
})

test('an edit is kept through the shell, once, by its key', async () => {
  const asked = []
  useShell({ name: 'fake', offers: { keep: true }, keep: async (one) => { asked.push(one); return { kept: one.key } }, send: async () => {} })
  assert.equal(await saveEdit(edit, 'k'), 'k')
  assert.deepEqual(asked.map(({ key, note }) => [key, note]), [['k', 'a.note']])
})

test('a shell that keeps no edit is refused at once, with no try', async () => {
  let asked = 0
  useShell({ name: 'plain', offers: { keep: false }, keep: async () => { asked += 1; return {} }, send: async () => {} })
  await assert.rejects(() => saveEdit(edit, 'k'), { kind: 'notSaved' })
  assert.equal(asked, 0)
})

test('the plain shell offers nothing and sends nothing, with no extension here', async () => {
  assert.equal(globalThis.chrome, undefined)
  await import('../shells/plain/page-shell.js')
  assert.equal(shell.name, 'plain')
  assert.equal(shell.offers.keep, false)
  assert.deepEqual(await shell.keep(edit), { failure: 'this shell keeps no edit' })
  assert.equal(await shell.send(), undefined)
  // No connection that needs a site turns on in it (#363).
  assert.equal(await shell.allowSites(['https://one.example/*']), false)
  await assert.rejects(() => shell.keepRule({ id: 1 }), /no request rule/)
})

test('the calls of the contract are the ones the extension worker answers', () => {
  const worker = read('shells', 'extension', 'background.js')
  for (const call of Object.keys(CALLS)) assert.ok(worker.includes(`[CALLS.${call}]`), call)
})

test('the page loads one adapter and imports none, so either can be removed', () => {
  assert.match(read('page.html'), /<script type="module" src="page-shell\.js"><\/script>\s*<script type="module" src="page\.js">/)
  for (const file of fs.readdirSync(SOURCE).filter((name) => name.endsWith('.js'))) {
    assert.doesNotMatch(read(file), /from '\.\/shells\//, `${file} imports an adapter`)
  }
})
