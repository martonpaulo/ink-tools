// The wait of the driver, in Node, with no Brave: a condition holds or not, and a Promise is refused.
//   node --test extension/test/driver.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { unpackedId, waiting } from './driver.mjs'

/** How long each wait may look, in ms: long enough for a condition that holds at once. */
const LOOK = 200
const inPage = (condition) => vm.runInNewContext(waiting(condition, LOOK), { performance, setTimeout, TypeError })

test('a condition that holds ends the wait, and one that never holds ends it false', async () => {
  assert.equal(await inPage('1 + 1 === 2'), true)
  assert.equal(await inPage('(await Promise.resolve(1)) === 1'), true)
  assert.equal(await inPage('false'), false)
})

test('a Promise as the condition is refused: it is always true and would wait for nothing', async () => {
  await assert.rejects(inPage('Promise.resolve(false)'), { name: 'TypeError', message: /await it/ })
})

test('the extension is found by its own id, the same through a link to its folder', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-id-'))
  const link = `${folder}-link`
  try {
    fs.symlinkSync(folder, link)
    assert.match(unpackedId(folder), /^[a-p]{32}$/)
    assert.equal(unpackedId(link), unpackedId(folder))
  } finally {
    fs.rmSync(link, { force: true })
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
