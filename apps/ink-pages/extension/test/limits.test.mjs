// The limits of one edit request (#894): the extension runs every example of registry/edit-requests.json,
// which Ink Pages' core, Device Link and inkctl run too, and refuses an edit over a limit before it is sent.
//   node --test extension/test/limits.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { EDIT_LIMITS } from '../edit-limits.js'
import { REFUSED } from '../connection.js'
import { tabletConnection } from '../paired.js'
import { limitRefusal } from '../tablet.js'

const contract = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../../../../registry/edit-requests.json'), 'utf8'))
const { checks } = contract.sides.extension

test('the extension checks the limits the file names for it, at the file\'s values', () => {
  assert.deepEqual(Object.keys(EDIT_LIMITS).sort(), [...checks].sort())
  for (const name of checks) assert.equal(EDIT_LIMITS[name].most, contract.limits[name].most)
})

for (const example of contract.examples) {
  const limit = checks.includes(example.refusedFor) ? example.refusedFor : null
  test(`${example.name}: ${limit ? `refused for ${limit}` : 'taken'}`, () => {
    const refusal = limitRefusal(example.request)
    if (!limit) return assert.equal(refusal, null)
    assert.ok(refusal?.includes(String(contract.limits[limit].most)), `the sentence names the limit: ${refusal}`)
  })
}

test('an edit over a limit is refused with its sentence, and nothing leaves the computer', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (...args) => {
    calls.push(args)
    throw new Error('nothing may be sent')
  })
  const over = contract.examples.find((example) => example.refusedFor === 'text')
  const result = await tabletConnection.send({ key: 'k', base: 'b', change: over.request })
  assert.deepEqual(result, { refused: REFUSED.invalid, reason: limitRefusal(over.request), why: 'over-limit' })
  assert.match(result.reason, /500/)
  assert.equal(calls.length, 0)
})
