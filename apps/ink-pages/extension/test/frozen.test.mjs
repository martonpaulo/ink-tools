// Two values a person's installed copy depends on stay as they are (#998), in Node with no browser:
//   node --test extension/test/frozen.test.mjs
// The database name is built from parts, so a rename that replaces the product's name in every file,
// this one too, still fails here. A change of either value needs a migration and its issue's decision.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

const read = (name) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
/** The name the first published copy gave its database, in parts so no rename reaches it. */
const DATABASE = ['ink', 'pages'].join('-')
const PORT = 50000 + 3318

test('the name of the database that keeps a person\'s notes is the one the first copy gave it', () => {
  const found = /^const NAME = '([^']*)'$/m.exec(read('store.js'))
  assert.ok(found, 'store.js names its database in `const NAME`')
  assert.equal(found[1], DATABASE)
})

test('the tablet\'s port is the same in tablet.js and in the manifest, and has not changed', () => {
  const code = /^export const PORT = (\d+)$/m.exec(read('tablet.js'))
  assert.ok(code, 'tablet.js names its port in `export const PORT`')
  assert.equal(Number(code[1]), PORT)
  const manifest = JSON.parse(read('shells/extension/manifest.json'))
  const connect = /connect-src ([^;]*);/.exec(manifest.content_security_policy.extension_pages)[1]
  // Only the port is frozen here; what else the page may reach is tablet.test.mjs's (#363).
  assert.ok(connect.split(' ').includes(`http://*:${PORT}`), connect)
})
