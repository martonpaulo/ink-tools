// The plain shell (#997): the page opens a note and shows it with no extension, in a real headless browser,
// served over 127.0.0.1. A test shell only: the extension is the one published form.
//   INK_PAGES_PLAIN=<folder of scripts/extension.sh ... plain> node --test extension/test/plain.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE } from '../../../../trials/brave-extension/open.mjs'
import { drive } from './driver.mjs'
import { sample, WITH_WORDS } from './samples.mjs'

const build = process.env.INK_PAGES_PLAIN
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
const options = { skip: !build ? 'no plain build: scripts/extension.sh <build> <folder> plain' : !braveIsHere && 'no browser on this computer' }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png' }

let server, page

before(async () => {
  if (options.skip) return
  server = http.createServer((request, reply) => {
    const file = path.join(build, path.normalize(new URL(request.url, 'http://x').pathname))
    if (!file.startsWith(build) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return void reply.writeHead(404).end()
    reply.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  page = await drive(build, { address: `http://127.0.0.1:${server.address().port}/page.html` })
})
after(async () => {
  await page?.brave.finish()
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()))
})

test('the build has the plain shell and no extension', options, () => {
  assert.ok(!fs.existsSync(path.join(build, 'manifest.json')))
  assert.ok(!fs.existsSync(path.join(build, 'background.js')))
  assert.ok(fs.existsSync(path.join(build, 'page-shell.js')))
})

test('a note opens and shows its pages, and the page keeps no edit', options, async () => {
  assert.equal(await page.evaluate('typeof chrome?.runtime?.sendMessage'), 'undefined')
  const note = sample(WITH_WORDS)
  await page.choose(note.file)
  await page.until(`document.getElementById('name').textContent === '${path.basename(note.file)}'`)
  await page.until("[...document.querySelectorAll('.sheet canvas')].some(({ width }) => width > 0)")
})

test('a shell that keeps no edit shows no way to make one', options, async () => {
  for (const id of ['edit', 'insert', 'undo', 'redo']) {
    assert.equal(await page.evaluate(`document.getElementById('${id}').hidden`), true, `${id} is hidden`)
    assert.equal(await page.evaluate(`document.getElementById('${id}').offsetParent`), null, `${id} takes no room`)
  }
})
