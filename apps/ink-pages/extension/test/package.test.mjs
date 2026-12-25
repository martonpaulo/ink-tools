// The release step of the extension (#974), in Node with no browser: what it refuses, and the package.
//   node --test extension/test/package.test.mjs
// With INK_PAGES_EXTENSION, the real build is checked and packed too.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { accessOf, pack, problems } from '../store/package.mjs'

const source = new URL('../', import.meta.url)
const listing = JSON.parse(fs.readFileSync(new URL('store/listing.json', source), 'utf8'))
const manifest = JSON.parse(fs.readFileSync(new URL('shells/extension/manifest.json', source), 'utf8'))
const extension = process.env.INK_PAGES_EXTENSION
/** The listing once every decision is made. */
const decided = { ...listing, access: Object.fromEntries(Object.entries(listing.access).map(([one, { waits, ...rest }]) => [one, rest])) }

/** A small extension in a new folder, removed after the test: the real manifest with `change`, and `files`. */
function built(t, change = {}, files = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pages-package-'))
  t.after(() => fs.rmSync(folder, { recursive: true }))
  const all = { 'manifest.json': JSON.stringify({ ...manifest, ...change }), 'page.js': "import './copy.js'\n", ...files }
  for (const [name, text] of Object.entries(all)) fs.writeFileSync(path.join(folder, name), text)
  return folder
}

test('every access of the manifest has its reason, and every reason its access', () => {
  assert.deepEqual(accessOf(manifest).sort(), Object.keys(listing.access).sort())
})

test('a permission with no recorded reason is refused', (t) => {
  const added = { permissions: [...manifest.permissions, 'tabs'], optional_host_permissions: [...manifest.optional_host_permissions, 'https://example.com/*'], externally_connectable: {} }
  const found = problems(built(t, added), listing)
  assert.equal(found.length, 3)
  for (const one of ['permissions tabs', 'optional_host_permissions https://example.com/*', 'externally_connectable']) {
    assert.ok(found.some((line) => line.includes(`«${one}»`)), one)
  }
  const empty = { access: { ...listing.access, 'permissions tabs': { issue: 974, reason: ' ' } } }
  assert.equal(problems(built(t, { permissions: [...manifest.permissions, 'tabs'] }), empty).length, 1)
})

test('a wider content security policy is refused', (t) => {
  const policy = manifest.content_security_policy.extension_pages
  const wider = policy.replace("script-src 'self'", "script-src 'self' https://example.com")
  assert.deepEqual(problems(built(t, { content_security_policy: { extension_pages: wider } }), listing),
    ['«script-src https://example.com» has no reason and issue in listing.json'])
})

test('a reason nothing asks for is refused', (t) => {
  assert.equal(problems(built(t, { permissions: manifest.permissions.filter((one) => one !== 'unlimitedStorage') }), listing).length, 1)
})

test('a site asked for at install is refused, whatever its reason', (t) => {
  for (const change of [{ host_permissions: ['https://example.com/*'] }, { content_scripts: [] }]) {
    assert.match(problems(built(t, change), listing).join(), /at install/)
  }
})

test('code from outside the package is refused', (t) => {
  for (const code of [
    "import { x } from 'https://example.com/x.js'", "import 'left-pad'", "await import('https://example.com/x.js')",
    'await import(address)', "importScripts('x.js')", "eval('1')", "new Function('return 1')",
    'WebAssembly.compileStreaming(fetch(address))', "WebAssembly.instantiateStreaming(fetch('https://example.com/x.wasm'))",
  ]) assert.equal(problems(built(t, {}, { 'page.js': code }), listing).length, 1, code)
  for (const html of ['<script>go()</script>', '<script src="https://example.com/x.js"></script>', '<link rel="stylesheet" href="//example.com/x.css">']) {
    assert.ok(problems(built(t, {}, { 'page.html': html }), listing).length > 0, html)
  }
})

test('the extension\'s own code and page pass', (t) => {
  const own = fs.readdirSync(source).filter((name) => /\.(js|html|css)$/.test(name))
  assert.ok(own.length > 10)
  const files = Object.fromEntries(own.map((name) => [name, fs.readFileSync(new URL(name, source), 'utf8')]))
  assert.deepEqual(problems(built(t, {}, files), listing), [])
})

test('a file of another kind is refused', (t) => {
  assert.equal(problems(built(t, {}, { 'notes.txt': '', '.env': '' }), listing).length, 2)
})

test('no package is written while something is refused', async (t) => {
  const folder = built(t, { permissions: ['tabs'] })
  await assert.rejects(pack(folder, path.join(folder, 'out')), /permissions tabs/)
  assert.ok(!fs.existsSync(path.join(folder, 'out')))
})

test('no package is written while an access waits for a decision', async (t) => {
  const access = { ...decided.access, 'permissions unlimitedStorage': { ...decided.access['permissions unlimitedStorage'], waits: 'an answer.' } }
  const folder = built(t)
  await assert.rejects(pack(folder, path.join(folder, 'out'), { ...decided, access }), /unlimitedStorage» waits for an answer/)
  assert.ok(!fs.existsSync(path.join(folder, 'out')))
})

test('the same build gives the same package, with the manifest at its top', async (t) => {
  const folder = extension ?? built(t)
  const out = built(t)
  const file = await pack(folder, path.join(out, 'one'), decided)
  assert.equal(path.basename(file), `ink-pages-${manifest.version}.zip`)
  const bytes = fs.readFileSync(file)
  assert.deepEqual(bytes, fs.readFileSync(await pack(folder, path.join(out, 'two'), decided)))
  assert.ok(bytes.includes('manifest.json') && !bytes.includes('/manifest.json'))
})
