// The library, the waiting edits and the backups in a real, headless Brave with throwaway profiles (#971).
// The extension under test is a copy of the build whose destinations.js is test/fake-destination.js, a
// stand-in tablet; nothing connects anywhere.
//   INK_PAGES_EXTENSION=<folder> node --test extension/test/storage.test.mjs
// The time of a search over 5,000 notes is printed; INK_PAGES_PERF_TESTS=1 also holds it to its bound.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { BRAVE, openBrave } from '../../../../trials/brave-extension/open.mjs'
import { drive, driveFakeCopy, leave } from './driver.mjs'
import { sample, SYNTHETIC, syntheticNotes, WITH_WORDS } from './samples.mjs'

const extension = process.env.INK_PAGES_EXTENSION
const braveIsHere = ['', ...process.env.PATH.split(path.delimiter)].some((folder) => fs.existsSync(path.join(folder, BRAVE)))
/** A test that waits longer than this has failed: one waits on a stopped worker. */
const TEST_LIMIT = 120_000
const options = { skip: !extension ? 'no build: make extension' : !braveIsHere && 'no Brave on this computer', timeout: TEST_LIMIT }
const MB = 1024 * 1024
/** The bound of #971 on one search over 5,000 loaded notes, in ms. */
const SEARCH_BOUND = 100
const measured = process.env.INK_PAGES_PERF_TESTS === '1'
const WAIT = 20_000
const LOOK_AGAIN = 20
const REMOVE = { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }

let folder, copy, page

before(async () => {
  if (options.skip) return
  ;({ folder, copy, page } = await driveFakeCopy(extension, 'ink-pages-storage-'))
})
after(() => leave(page, folder))

/** Runs `body` in the page with the extension's modules at hand, and gives back its value. */
const inPage = (on, body) => on.evaluate(`(async () => {
  const [library, queue, store, fake] = await Promise.all(['library', 'queue', 'store', 'destinations'].map((name) => import(\`./\${name}.js\`)))
  // Editing is on here: editing.test.mjs tests the notice before it (#927).
  await (await import('./editing.js')).turnOnEditing()
  ${body}
})()`)

/** Waits, in the page, until `body` resolves true. */
async function eventually(on, body, what) {
  const held = await inPage(on, `
    for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((r) => setTimeout(r, ${LOOK_AGAIN}))) {
      if (await (async () => { ${body} })()) return true
    }
    return false`)
  assert.ok(held, `never: ${what}`)
}

/** A small kept note whose edits go through `route`; resolves its id. */
const keptNote = (on, name, route) => inPage(on, `return library.keepNote({
  name: ${JSON.stringify(name)}, copy: new Blob([new Uint8Array([1, 2, 3])]), hash: ${JSON.stringify(`hash of ${name}`)},
  words: [[]], route: ${JSON.stringify(route)} })`)

const editsWith = (on, key) => inPage(on, `return (await queue.waitingEdits()).filter((edit) => edit.key === ${JSON.stringify(key)})`)

async function serviceWorker(brave) {
  for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))) {
    const { targetInfos } = await brave.send('Target.getTargets')
    const found = targetInfos.find(({ type, url }) => type === 'service_worker' && url.endsWith('/background.js'))
    if (found) {
      const { sessionId } = await brave.send('Target.attachToTarget', { targetId: found.targetId, flatten: true })
      return { ...found, sessionId, send: (method, params) => brave.send(method, params, sessionId) }
    }
  }
  throw new Error('no background worker')
}

/**
 * Stops the background worker as Brave does after 30 s with nothing to do, from `on`, a page of the
 * extension, and resolves once the worker stopped: then nothing it was doing can still be written.
 */
async function stopWorker(on) {
  const versions = new Map()
  on.brave.listen(({ method, params, sessionId }) => {
    if (method !== 'ServiceWorker.workerVersionUpdated' || sessionId !== on.id) return
    for (const version of params.versions) versions.set(version.versionId, version)
  })
  await on.send('ServiceWorker.enable')
  const running = () => [...versions.values()].find(({ runningStatus, scriptURL }) => runningStatus === 'running' && scriptURL.endsWith('/background.js'))
  await waitFor(running, 'no running background worker')
  const { versionId } = running()
  await on.send('ServiceWorker.stopWorker', { versionId })
  await waitFor(() => versions.get(versionId).runningStatus === 'stopped', 'the worker did not stop')
  await on.send('ServiceWorker.disable')
}

async function waitFor(condition, what) {
  for (const end = Date.now() + WAIT; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN))) {
    if (condition()) return
  }
  throw new Error(what)
}

/** The 0-based line of `file` that holds `code`, once. */
function lineOf(file, code) {
  const lines = fs.readFileSync(path.join(extension, file), 'utf8').split('\n')
  const found = lines.flatMap((line, at) => (line.includes(code) ? [at] : []))
  assert.equal(found.length, 1, `${file}: «${code}» on ${found.length} lines`)
  return found[0]
}

/**
 * Pauses the worker at a line. Resolves `paused`, which resolves when the worker stands there, and
 * `clear`, which removes the line's stop while the worker still stands, so that a worker started again on
 * the same target runs through, and `detach`, once the worker stopped.
 */
async function pauseAt(brave, worker, file, line) {
  const paused = new Promise((resolve) => brave.listen(({ method, sessionId }) => {
    if (method === 'Debugger.paused' && sessionId === worker.sessionId) resolve()
  }))
  await worker.send('Debugger.enable')
  const { breakpointId } = await worker.send('Debugger.setBreakpointByUrl', { urlRegex: `/${file.replace('.', '\\.')}$`, lineNumber: line })
  return {
    paused,
    clear: () => worker.send('Debugger.removeBreakpoint', { breakpointId }),
    detach: () => brave.send('Target.detachFromTarget', { sessionId: worker.sessionId }).catch(() => {}),
  }
}

test('a worker stopped in the middle of a save keeps the edit once', options, async () => {
  const note = await keptNote(page, 'Saved.note', 'computer')
  // Inside the transaction that keeps the edit, before it is written; then after it, before the answer.
  const stops = [
    { file: 'queue.js', line: lineOf('queue.js', 'await answer(edits.add(') + 1, before: 0 },
    { file: 'background.js', line: lineOf('background.js', 'return { kept }'), before: 1 },
  ]
  for (const [at, { file, line, before: kept }] of stops.entries()) {
    const key = `save-${at}`
    const worker = await serviceWorker(page.brave)
    const { paused, clear, detach } = await pauseAt(page.brave, worker, file, line)
    await inPage(page, `globalThis.saving = queue.saveEdit({ note: ${JSON.stringify(note)}, base: 'base', change: { at: ${at} } }, ${JSON.stringify(key)})`)
    await paused
    await clear()
    await stopWorker(page)
    // Read before the page's next try, which waits a moment after a stopped worker.
    const left = (await editsWith(page, key)).length
    await detach()
    assert.equal(left, kept, `${file}:${line + 1}: what the stop left`)
    assert.equal(await inPage(page, 'return globalThis.saving'), key)
    const edits = await editsWith(page, key)
    assert.equal(edits.length, 1, `${file}:${line + 1}`)
    assert.deepEqual(edits[0].change, { at })
    assert.equal(edits[0].state, 'waiting')
  }
})

test('a worker stopped in the middle of a send, then Brave closed and opened again, sends each edit once', options, async () => {
  let profile = null
  let running = null
  try {
    for (const hang of ['before', 'after']) {
      const opened = await drive(copy, { profile })
      running = opened.brave
      profile = opened.brave.profile
      const note = await keptNote(opened, `Sent ${hang}.note`, 'fake')
      const keys = [1, 2, 3].map((at) => `${hang}-${at}`)
      await inPage(opened, `await fake.plan({ at: ${JSON.stringify(keys[1])}, hang: ${JSON.stringify(hang)} })`)
      for (const [at, key] of keys.entries()) {
        await inPage(opened, `await queue.saveEdit({ note: ${JSON.stringify(note)}, base: 'base', change: { at: ${at} } }, ${JSON.stringify(key)})`)
      }
      // The send of the second edit stands still, before or after the stand-in tablet applied it.
      await eventually(opened, `const [edit] = (await queue.waitingEdits()).filter(({ key }) => key === ${JSON.stringify(keys[1])})
        return edit?.state === 'sending' && await fake.hanging() && (${hang === 'before'} || (await fake.applied())[${JSON.stringify(keys[1])}] === 1)`, `${keys[1]} in its send`)
      await stopWorker(opened)
      const waiting = await inPage(opened, `return (await queue.waitingEdits()).filter(({ note }) => note === ${JSON.stringify(note)})
        .map(({ key, state }) => [key, state])`)
      assert.deepEqual(waiting, [[keys[1], 'sending'], [keys[2], 'waiting']], hang)
      await opened.brave.quit()
      running = null

      // Brave opens again with no page: the worker sends what waits.
      running = await openBrave({ extension: copy, args: ['--headless=new'], profile })
      const left = await countInWorker(await serviceWorker(running), note)
      assert.equal(left.edits, 0, `${hang}: edits still waiting: ${JSON.stringify(left.states)}`)
      for (const key of keys) assert.equal(left.applied[key], 1, `${hang}: ${key} applied ${left.applied[key] ?? 0} times`)
      // An edit the tablet had before the worker stopped knows only its whole time; each other one, every step (#530).
      const whole = 'waited renew aim backup send total'
      assert.deepEqual(left.steps.toSorted(), (hang === 'after' ? [whole, whole, 'total'] : [whole, whole, whole]).toSorted(), hang)
      await running.quit()
      running = null
    }
  } finally {
    await running?.quit()
    if (profile) fs.rmSync(profile, REMOVE)
  }
})

test('a discarded edit is never sent again, before, during or after its send, also after the worker stopped (#838)', options, async () => {
  let profile = null
  let running = null
  try {
    for (const hang of ['before', 'after']) {
      const opened = await drive(copy, { profile })
      running = opened.brave
      profile = opened.brave.profile
      const note = await keptNote(opened, `Discarded ${hang}.note`, 'fake')
      const keys = [1, 2, 3].map((at) => `discard-${hang}-${at}`)
      await inPage(opened, `await fake.plan({ at: ${JSON.stringify(keys[1])}, hang: ${JSON.stringify(hang)} })`)
      for (const [at, key] of keys.entries()) {
        await inPage(opened, `await queue.saveEdit({ note: ${JSON.stringify(note)}, base: 'base', change: { at: ${at} } }, ${JSON.stringify(key)})`)
      }
      await eventually(opened, `const [edit] = (await queue.waitingEdits()).filter(({ key }) => key === ${JSON.stringify(keys[1])})
        return edit?.state === 'sending' && await fake.hanging() && (${hang === 'before'} || (await fake.applied())[${JSON.stringify(keys[1])}] === 1)`, `${keys[1]} in its send`)
      // The edit behind it waits: discarding it is the plain case. The one in its send is marked and the answer waits.
      assert.equal(await inPage(opened, `return queue.discardEdit(${JSON.stringify(keys[2])})`), 'removed', `${hang}: a waiting edit`)
      assert.equal(await inPage(opened, `return queue.discardEdit(${JSON.stringify(keys[1])}, 300, 20)`), 'pending', `${hang}: the send still runs`)
      const [marked] = await editsWith(opened, keys[1])
      assert.deepEqual([marked.state, marked.discarded], ['sending', true], hang)
      await stopWorker(opened)
      await opened.brave.quit()
      running = null

      // Brave opens again: the worker asks the connection, and never sends the discarded edit again.
      const again = await drive(copy, { profile })
      running = again.brave
      await eventually(again, `const [edit] = (await queue.waitingEdits()).filter(({ key }) => key === ${JSON.stringify(keys[1])})
        return !edit || edit.state === 'refused'`, `${keys[1]} settled`)
      const said = await inPage(again, `return queue.discardEdit(${JSON.stringify(keys[1])})`)
      assert.equal(said, hang === 'before' ? 'removed' : 'sent', `${hang}: what the discard says`)
      assert.deepEqual(await inPage(again, `return (await queue.waitingEdits()).filter(({ note }) => note === ${JSON.stringify(note)}).map(({ key }) => key)`), [], hang)
      const applied = await inPage(again, 'return await fake.applied()')
      assert.equal(applied[keys[1]] ?? 0, hang === 'before' ? 0 : 1, `${hang}: ${keys[1]} applied`)
      assert.equal(applied[keys[2]] ?? 0, 0, `${hang}: the discarded waiting edit is never applied`)
      assert.equal(applied[keys[0]], 1, `${hang}: the edit before it went once`)
      await again.brave.quit()
      running = null
    }
  } finally {
    await running?.quit()
    if (profile) fs.rmSync(profile, REMOVE)
  }
})

test('edits made while the connection is away wait through a closed Brave, then arrive once each, in order (#360)', options, async () => {
  let profile = null
  let running = null
  try {
    const away = await drive(copy)
    running = away.brave
    profile = away.brave.profile
    await inPage(away, 'await fake.plan({ off: true })')
    const note = await keptNote(away, 'Away.note', 'fake')
    const keys = [1, 2, 3].map((at) => `away-${at}`)
    for (const [at, key] of keys.entries()) {
      await inPage(away, `await queue.saveEdit({ note: ${JSON.stringify(note)}, base: 'base', change: { at: ${at} } }, ${JSON.stringify(key)})`)
    }
    const states = (on) => inPage(on, `await chrome.runtime.sendMessage({ call: 'send' })
      return (await queue.waitingEdits()).filter(({ note }) => note === ${JSON.stringify(note)}).map(({ key, state }) => [key, state])`)
    const waiting = keys.map((key) => [key, 'waiting'])
    assert.deepEqual(await states(away), waiting, 'away: every edit waits, none in doubt')
    await away.brave.quit()
    running = null

    // Brave opens again on the same profile, as after a restart of the computer; the connection is still away.
    const again = await drive(copy, { profile })
    running = again.brave
    assert.deepEqual(await states(again), waiting, 'after Brave opened again')
    // The connection comes back: the next send takes every edit.
    await inPage(again, 'await fake.plan({})')
    await states(again)
    await eventually(again, `return (await queue.waitingEdits()).every(({ note }) => note !== ${JSON.stringify(note)})`, 'the edits arrived')
    const sent = await inPage(again, 'return { applied: await fake.applied(), order: await fake.order() }')
    assert.deepEqual(sent.order, keys, 'in the order they were made')
    for (const key of keys) assert.equal(sent.applied[key], 1, `${key} applied ${sent.applied[key] ?? 0} times`)
  } finally {
    await running?.quit()
    if (profile) fs.rmSync(profile, REMOVE)
  }
})

/** In the worker, which cannot import a module: waits until the note has no edit, then reads the stand-in's ledger. */
async function countInWorker(worker, note) {
  const { result, exceptionDetails } = await worker.send('Runtime.evaluate', {
    awaitPromise: true, returnByValue: true, expression: `(async () => {
      const open = (name) => new Promise((resolve, reject) => {
        const request = indexedDB.open(name)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const read = (base, store, call) => new Promise((resolve, reject) => {
        const request = base.transaction(store).objectStore(store)[call]()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const [base, fake] = [await open('ink-pages'), await open('fake-destination')]
      let edits
      for (const end = Date.now() + ${WAIT}; Date.now() < end; await new Promise((r) => setTimeout(r, ${LOOK_AGAIN}))) {
        const all = (await read(base, 'edits', 'getAll')).filter((edit) => edit.note === ${JSON.stringify(note)})
        edits = all.length
        globalThis.lastEdits = all.map(({ key, state, reason }) => [key, state, reason])
        if (edits === 0) break
      }
      const [keys, counts] = [await read(fake, 'applied', 'getAllKeys'), await read(fake, 'applied', 'getAll')]
      const steps = (await read(base, 'events', 'getAll')).filter((event) => event.note === ${JSON.stringify(note)} && event.kind === 'sent')
        .map((event) => Object.keys(event.steps ?? {}).join(' '))
      return { edits, states: globalThis.lastEdits, applied: Object.fromEntries(keys.map((key, at) => [key, counts[at]])), steps }
    })()`,
  })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
  return result.value
}

test('backups keep the limits of #890 in the store', options, async () => {
  const result = await inPage(page, `
    // An edit that reached the note: its copy changes.
    const change = (id, fill, size) => store.transaction(['notes'], 'readwrite', async ({ notes }) => {
      const note = await store.answer(notes.get(id))
      await store.answer(notes.put({ ...note, copy: new Blob([new Uint8Array(size).fill(fill)]), hash: id + '#' + fill, size }))
    })
    const setCopy = (id, fill, size, now) => change(id, fill, size).then(() => library.backUpNote(id, new Set(), now))
    const first = async (id) => new Uint8Array(await (await library.noteOf(id)).copy.slice(0, 1).arrayBuffer())[0]
    const keep = (name) => library.keepNote({ name, copy: new Blob([new Uint8Array([0])]), hash: 'start of ' + name, words: [[]] })

    // Two notes whose names one folder per name would mix.
    const [slash, under] = [await keep('A/B.note'), await keep('A_B.note')]
    await library.backUpNote(slash)
    await library.backUpNote(under)
    const apart = [(await library.backupsOf(slash)).length, (await library.backupsOf(under)).length]

    // A note at its limit of ten reverts to its oldest backup.
    const full = await keep('Full.note')
    for (let at = 1; at <= 10; at += 1) await setCopy(full, at, 16, at)
    const oldest = (await library.backupsOf(full)).at(-1)
    // The copy reverted from is backed up first, the eleventh, which the limit of ten would make the chosen one leave.
    await change(full, 11, 16)
    await library.revert(full, oldest.id, 11)
    const reverted = { first: await first(full), kept: (await library.backupsOf(full)).some(({ id }) => id === oldest.id) }

    // 594 MB of backups over three notes: the oldest leaves, and each note keeps its newest.
    const big = await Promise.all(['X.note', 'Y.note', 'Z.note'].map(keep))
    const plan = [[big[0], 1], [big[0], 2], [big[0], 3], [big[1], 4], [big[1], 5], [big[2], 6]]
    for (const [id, at] of plan) await setCopy(id, 100 + at, ${99 * MB}, 100 + at)
    const left = await Promise.all(big.map(async (id) => (await library.backupsOf(id)).map(({ made }) => made - 100)))
    const zipped = await library.backupsZip()
    return { apart, reverted, left, zipped: zipped.count }
  `)
  assert.deepEqual(result.apart, [1, 1])
  assert.deepEqual(result.reverted, { first: 1, kept: true })
  // X lost its backup of time 1; the others stay: 495 MB and the small ones, under the limit.
  assert.deepEqual(result.left, [[3, 2], [5, 4], [6]])
})

test('a search over 5,000 notes answers in under 0.1 s once loaded', options, async () => {
  const times = await inPage(page, `
    const notes = (${syntheticNotes.toString()})(${JSON.stringify(SYNTHETIC)})
    await store.transaction(['notes', 'words'], 'readwrite', async (stores) => {
      for (const [at, { id, name, pages }] of notes.entries()) {
        stores.notes.put({ id, name, size: 1, hash: id, route: 'computer', kept: at, opened: at, copy: new Blob([]) })
        stores.words.put({ id, pages })
      }
    })
    const loading = performance.now()
    const index = await library.loadIndex()
    const loaded = performance.now() - loading
    return ${JSON.stringify([SYNTHETIC.rare, 'zinpex dak', 'kallom', 'kal'])}.map((query) => {
      const start = performance.now()
      const { places, complete } = index.find(query)
      return { query, took: performance.now() - start, lines: places.length, complete, loaded,
        rare: places.filter(({ note }) => note.startsWith('synthetic-')).map(({ note }) => note) }
    })
  `)
  for (const { query, took, lines, complete, loaded, rare } of times) {
    console.log(`Brave: «${query}» over ${SYNTHETIC.notes} notes: ${lines}${complete ? '' : '+'} lines in ${took.toFixed(1)} ms; loaded in ${loaded.toFixed(0)} ms`)
    if (query === SYNTHETIC.rare) assert.deepEqual(rare.toSorted(), SYNTHETIC.rareIn.map((note) => `synthetic-${note}`).toSorted())
    if (measured) assert.ok(took < SEARCH_BOUND, `${query}: ${took} ms`)
  }
  await inPage(page, `await store.transaction(['notes', 'words'], 'readwrite', async (stores) => {
    for (const id of await store.answer(stores.notes.getAllKeys())) {
      if (id.startsWith('synthetic-')) {
        stores.notes.delete(id)
        stores.words.delete(id)
      }
    }
  })`)
})

test('an opened note is kept: the first screen lists it, with the space, and opens it again', options, async () => {
  const note = sample(WITH_WORDS)
  await page.choose(note.file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await eventually(page, `return (await library.listNotes()).some(({ name }) => name === '${WITH_WORDS}.note')`, 'the note kept')
  await page.reload()
  const rows = await page.evaluate("[...document.querySelectorAll('#kept .name')].map(({ textContent }) => textContent)")
  assert.ok(rows.includes(`${WITH_WORDS}.note`), rows.join(', '))
  assert.match(await page.evaluate("document.getElementById('space').textContent"),
    /^\d+ notes, \d+ backups and (no|\d+) edits? waiting\. Brave counts [\d.]+ (MB|GB) for Ink Pages\.$/)
  assert.match(await page.evaluate("document.getElementById('library').innerText"), /Removing Ink Pages from Brave removes these copies/)
  await page.evaluate(`[...document.querySelectorAll('#kept .kept-note')].find((one) => one.textContent.startsWith('${WITH_WORDS}.note')).click()`)
  await page.until(`document.body.dataset.view === 'reading' && document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  const kept = await inPage(page, `return (await library.listNotes()).filter(({ name }) => name === '${WITH_WORDS}.note').length`)
  assert.equal(kept, 1, 'the same bytes are one note')
})

test('Save Backups gives every backup as files in one ZIP', options, async () => {
  await page.reload()
  const downloads = path.join(folder, 'downloads')
  fs.mkdirSync(downloads)
  const done = new Promise((resolve) => page.brave.listen(({ method, params }) => {
    if (method === 'Browser.downloadProgress' && params.state === 'completed') resolve(params)
  }))
  await page.brave.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloads, eventsEnabled: true })
  const count = await inPage(page, 'return (await library.space()).backups')
  await page.evaluate("document.getElementById('save-backups').click()")
  const { guid } = await done
  const read = spawnSync('python3', ['-I', '-c', `import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    print(json.dumps(sorted(z.namelist())))`, path.join(downloads, guid)], { encoding: 'utf8' })
  assert.equal(read.status, 0, read.stderr)
  const names = JSON.parse(read.stdout)
  assert.equal(names.length, count)
  // Two backups of one note made in the same second are two files.
  assert.equal(new Set(names).size, count, names.join(', '))
  const folders = new Set(names.map((name) => name.split('/')[0]))
  assert.equal([...folders].filter((name) => name.startsWith('A_B (')).length, 2, [...folders].join(', '))
})

test('removing a note asks first, and takes its copy, words and backups', options, async () => {
  const name = 'Full.note'
  await page.evaluate(`[...document.querySelectorAll('#kept li')].find((one) => one.textContent.startsWith('${name}'))
    .querySelector('.remove').click()`)
  assert.equal(await page.evaluate("document.getElementById('remove').open"), true)
  assert.equal(await page.evaluate("document.getElementById('remove-title').textContent"), `Remove “${name}” from Ink Pages?`)
  await page.press('Escape')
  assert.equal(await page.evaluate("document.getElementById('remove').open"), false)
  assert.equal(await inPage(page, `return (await library.listNotes()).filter(({ name }) => name === '${name}').length`), 1, 'Escape keeps it')
  await page.evaluate(`[...document.querySelectorAll('#kept li')].find((one) => one.textContent.startsWith('${name}'))
    .querySelector('.remove').click()`)
  await page.evaluate("document.querySelector('#remove .destructive').click()")
  await eventually(page, `return (await library.listNotes()).every(({ name }) => name !== '${name}')`, 'the note removed')
  await page.until(`![...document.querySelectorAll('#kept .name')].some(({ textContent }) => textContent === '${name}')`)
  const left = await inPage(page, `return store.transaction(['backups', 'words'], 'readonly', async ({ backups, words }) => {
    const names = (await store.answer(backups.getAll())).map(({ name }) => name)
    return { backups: names.filter((one) => one === '${name}').length }
  })`)
  assert.deepEqual(left, { backups: 0 })
})

test('a full disk is named, and the note stays open', options, async () => {
  const note = sample(WITH_WORDS)
  await page.reload()
  for (const name of ['DataError', 'QuotaExceededError']) {
    await page.evaluate(`IDBObjectStore.prototype.put = () => { throw new DOMException('no space', '${name}') }`)
    await page.choose(note.file)
    await page.until("document.body.innerText.includes('there is no space left for it. The note is open.')")
    await page.reload()
  }
})

test('a note with edits waiting cannot be removed', options, async () => {
  const note = await keptNote(page, 'Waiting.note', 'computer')
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(note)}, base: 'base', change: {} })`)
  const kind = await inPage(page, `return library.removeNote(${JSON.stringify(note)}).then(() => 'removed', (error) => error.kind)`)
  assert.equal(kind, 'waiting')
})

test('removing one of two copies leaves the other a note of its own, with no «Two copies» line (#360)', options, async () => {
  for (const removed of ['edited', 'place']) {
    const edited = await keptNote(page, `Both ${removed}.note`, 'computer')
    const place = await inPage(page, `return library.keepBeside(${JSON.stringify(edited)},
      { copy: new Blob([new Uint8Array([4, 5, 6])]), hash: 'the other side of ${removed}', words: [[]] })`)
    const [gone, left] = removed === 'edited' ? [edited, place] : [place, edited]
    const { line, conflict } = await inPage(page, `await library.removeNote(${JSON.stringify(gone)})
      const note = (await library.listNotes()).find(({ id }) => id === ${JSON.stringify(left)})
      return { line: (await import('./copy.js')).COPY.kept(note), conflict: note.conflict ?? null }`)
    assert.doesNotMatch(line, /Two copies/, `after the ${removed} copy left`)
    // A copy named as the other one, once that one is gone, would stop the next conflict from keeping its copy.
    assert.equal(conflict, null)
    await inPage(page, `await library.removeNote(${JSON.stringify(left)})`)
  }
})

/** Opens the first screen again, not the note read last, and waits until every place has answered. */
async function libraryAgain(on) {
  await on.evaluate("localStorage.removeItem('lastNote')")
  await on.reload("!document.getElementById('library').hidden"
    + " && ![...document.querySelectorAll('.place[data-state]')].some(({ dataset }) => dataset.state === 'looking')")
}
const rowNames = (on) => on.evaluate("[...document.querySelectorAll('#kept .name')].map(({ textContent }) => textContent)")

test('a star is kept, and the filters keep the starred, named and dated notes with their count (#333)', options, async () => {
  const note = sample(WITH_WORDS)
  await page.choose(note.file)
  await page.until(`document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  await eventually(page, `return (await library.listNotes()).some(({ name }) => name === '${WITH_WORDS}.note')`, 'the note kept')
  await libraryAgain(page)
  const star = `[...document.querySelectorAll('#kept li')].find((one) => one.querySelector('.name').textContent === '${WITH_WORDS}.note').querySelector('.star')`
  assert.equal(await page.evaluate(`${star}.getAttribute('aria-pressed')`), 'false')
  await page.evaluate(`${star}.click()`)
  await eventually(page, `return (await library.listNotes()).find(({ name }) => name === '${WITH_WORDS}.note').starred`, 'the star kept')
  const total = (await rowNames(page)).length
  await page.evaluate("document.getElementById('starred').click()")
  assert.deepEqual(await rowNames(page), [`${WITH_WORDS}.note`])
  assert.equal(await page.evaluate("document.getElementById('computer-count').textContent"), `1 of ${total} ${total === 1 ? 'note' : 'notes'}.`)
  // A place that gave no stars says so instead of looking empty.
  assert.match(await page.evaluate("document.querySelector('.place[data-route=\"fake\"] .count').textContent"), /has not given the stars of its notes yet.*Only the first notes are listed\./)
  await page.evaluate("document.getElementById('starred').click()")
  await page.evaluate("document.getElementById('keyword').focus()")
  await page.type('no such name')
  // A key reaches the page a moment after the call that sent it.
  await page.until("document.querySelectorAll('#kept li').length === 0")
  assert.equal(await page.evaluate("document.getElementById('computer-count').textContent"), `None of ${total} ${total === 1 ? 'note' : 'notes'} match the filters.`)
  await page.press('Escape')
  await page.until("document.getElementById('keyword').value === ''")
  await page.evaluate("Object.assign(document.getElementById('date'), { value: 'today' }).dispatchEvent(new Event('change'))")
  assert.ok((await rowNames(page)).includes(`${WITH_WORDS}.note`), 'opened today')
  await page.evaluate("Object.assign(document.getElementById('date'), { value: 'range' }).dispatchEvent(new Event('change'))")
  assert.equal(await page.evaluate("document.getElementById('range').hidden"), false)
  await page.evaluate("Object.assign(document.getElementById('last-day'), { value: '2000-01-01' }).dispatchEvent(new Event('change'))")
  assert.deepEqual(await rowNames(page), [])
  await page.evaluate("Object.assign(document.getElementById('date'), { value: 'any' }).dispatchEvent(new Event('change'))")
  assert.equal((await rowNames(page)).length, total)
})

test('the picture of a first page is made in a worker and kept by the note\'s version (#333)', options, async () => {
  await libraryAgain(page)
  const { hash } = await inPage(page, `return (await library.listNotes()).find(({ name }) => name === '${WITH_WORDS}.note')`)
  const picture = `[...document.querySelectorAll('#kept li')].find((one) => one.querySelector('.name').textContent === '${WITH_WORDS}.note').querySelector('img.cover')`
  // One look: the list may draw its rows again between two.
  await page.until(`${picture}.complete && ${picture}.naturalWidth === 72 && ${picture}.naturalHeight > 72`)
  const kept = await inPage(page, `const found = await (await import('./covers.js')).keptCover('${hash}')
    return found && [...new Uint8Array(await found.slice(1, 4).arrayBuffer())].map((code) => String.fromCharCode(code)).join('')`)
  assert.equal(kept, 'PNG')
})

test('a picture asked for by an older version of a note is never kept under that version once the copy was renewed (#508)', options, async () => {
  await libraryAgain(page)
  const kept = await inPage(page, `const covers = await import('./covers.js')
    const { id, hash: older } = (await library.listNotes()).find(({ name }) => name === '${WITH_WORDS}.note')
    const note = await library.noteOf(id)
    // The same bytes under another version: the row asks for the older one after the renewal.
    const newer = 'e'.repeat(64)
    await covers.forgetCover(older)
    await library.renewCopy(id, { from: older, copy: note.copy, hash: newer, words: [] })
    const module = WebAssembly.compileStreaming(fetch('page-reader.wasm'))
    const picture = await covers.coverOf({ id, hash: older }, module)
    const result = { made: picture.size > 0, older: await covers.keptCover(older), newer: Boolean(await covers.keptCover(newer)) }
    await library.renewCopy(id, { from: newer, copy: note.copy, hash: older, words: [] })
    await covers.forgetCover(newer)
    return { ...result, older: result.older !== null }`)
  assert.deepEqual(kept, { made: true, older: false, newer: true })
})

test('a place out of reach says so, and the notes on this computer stay usable (#333)', options, async () => {
  await inPage(page, 'await fake.plan({ unlisted: true })')
  try {
    await libraryAgain(page)
    assert.equal(await page.evaluate("document.querySelector('.place[data-route=\"fake\"]').dataset.state"), 'out')
    // A connection that is not the tablet says its own name (#897).
    const said = await page.evaluate("document.querySelector('.place[data-route=\"fake\"] .count').textContent")
    assert.match(said, /^Fake did not answer\./)
    assert.doesNotMatch(said, /tablet/i)
    await page.evaluate(`[...document.querySelectorAll('#kept .kept-note')].find((one) => one.textContent.startsWith('${WITH_WORDS}.note')).click()`)
    await page.until(`document.body.dataset.view === 'reading' && document.getElementById('name').textContent === '${WITH_WORDS}.note'`)
  } finally {
    await inPage(page, 'await fake.plan({})')
  }
})

/** The bound of #852 on one frame, in ms. */
const FRAME_BOUND = 16.7
const MANY = 1000

test('1,000 kept notes scroll with no long frame (#333, #852)', options, async () => {
  await inPage(page, `await store.transaction(['notes', 'words'], 'readwrite', async (stores) => {
    for (let at = 0; at < ${MANY}; at += 1) {
      const id = 'many-' + at
      stores.notes.put({ id, name: 'Many ' + at + '.note', size: 3, hash: id, route: 'computer', kept: at, opened: at, copy: new Blob([new Uint8Array([1, 2, 3])]) })
      stores.words.put({ id, pages: [[]] })
    }
  })`)
  try {
    await libraryAgain(page)
    assert.ok((await rowNames(page)).length >= MANY)
    const frames = await page.evaluate(`new Promise((done) => {
      const start = document.getElementById('start')
      const times = []
      let last = performance.now()
      const step = (now) => {
        times.push(now - last)
        last = now
        start.scrollTop += 400
        if (start.scrollTop + start.clientHeight >= start.scrollHeight - 1 || times.length > 400) done(times.slice(1))
        else requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })`)
    const longest = Math.max(...frames)
    console.log(`Brave: ${MANY} notes scrolled in ${frames.length} frames; the longest took ${longest.toFixed(1)} ms`)
    // Between two frames of the display: one late frame at most, as a frame over 16.7 ms makes.
    if (measured) assert.ok(longest <= FRAME_BOUND * 2, `the longest frame took ${longest} ms`)
  } finally {
    await inPage(page, `await store.transaction(['notes', 'words'], 'readwrite', async (stores) => {
      for (let at = 0; at < ${MANY}; at += 1) {
        stores.notes.delete('many-' + at)
        stores.words.delete('many-' + at)
      }
    })`)
  }
})

/** The kept id of the sample note opened on this page, with its edits going to the stand-in connection. */
async function fakeNote(on, name) {
  await on.choose(sample(name).file)
  await on.until(`document.getElementById('name').textContent === '${name}.note'`)
  await eventually(on, `return (await library.listNotes()).some((one) => one.name === '${name}.note')`, 'the note kept')
  return inPage(on, `const note = (await library.listNotes()).find((one) => one.name === '${name}.note')
    await store.transaction(['notes'], 'readwrite', async ({ notes }) => store.answer(notes.put({ ...(await store.answer(notes.get(note.id))), route: 'fake' })))
    return note.id`)
}

test('the status line says Synced only once the connection applied the edit, and its sends outlive the page (#448)', options, async () => {
  const name = 'shapes-tablet'
  const id = await fakeNote(page, name)
  const line = () => page.evaluate("document.getElementById('sync-state').hidden ? null : [document.getElementById('sync').dataset.state, document.getElementById('sync-word').textContent, document.getElementById('sync-said').textContent]")
  const kinds = () => inPage(page, `return (await (await import('./sync.js')).syncOf(${JSON.stringify(id)})).events.map(({ kind }) => kind)`)

  // The send leaves, and its answer is lost: never Synced, and one event however many rounds find no answer.
  await inPage(page, "await fake.plan({ at: 'synced-1', lost: true })")
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', change: { at: 1 } }, 'synced-1')`)
  await eventually(page, `return (await (await import('./sync.js')).syncOf(${JSON.stringify(id)})).events.length === 1`, 'the loss recorded')
  await inPage(page, "await chrome.runtime.sendMessage({ call: 'send' })")
  assert.deepEqual(await kinds(), ['lost'])
  await page.until("document.getElementById('sync').dataset.state === 'waiting'")
  assert.deepEqual(await line(), ['waiting', '1 Edit Waiting', '1 edit waiting for fake.'])

  // The connection answers: the edit is applied there, and only then is the note Synced.
  await inPage(page, "await fake.plan({}); await chrome.runtime.sendMessage({ call: 'send' })")
  await page.until("document.getElementById('sync').dataset.state === 'synced'")
  assert.equal((await inPage(page, 'return fake.applied()'))['synced-1'], 1)
  assert.deepEqual(await kinds(), ['sent', 'lost'])
  // The lost send never reached the connection, so the next round sends it whole and times every step (#530).
  const settled = await inPage(page, `return (await (await import('./sync.js')).syncOf(${JSON.stringify(id)})).events[0].steps`)
  assert.deepEqual(Object.keys(settled), ['waited', 'renew', 'aim', 'backup', 'send', 'total'])

  // A refusal is Cannot Sync, with its sentence and its action.
  await inPage(page, "await fake.plan({ at: 'synced-2', refuse: 'invalid' })")
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', change: { at: 2 } }, 'synced-2')`)
  await page.until("document.getElementById('sync').dataset.state === 'cannot'")
  const [, word, sentence] = await line()
  assert.equal(word, 'Cannot Sync')
  assert.match(sentence, /^Cannot sync\. .*Try again\.$/)
  assert.equal(await page.evaluate("document.getElementById('sync-failure').textContent"), sentence.replace('Cannot sync. ', ''))

  // The list keeps the newest ten, and holds no text of the note: only its id, place, outcome and time.
  await inPage(page, `const { record } = await import('./sync.js')
    for (let at = 0; at < 12; at += 1) {
      await store.transaction(['events'], 'readwrite', (stores) => record(stores, { note: ${JSON.stringify(id)}, route: 'fake', kind: 'sent' }))
    }`)
  const events = await inPage(page, `return (await (await import('./sync.js')).syncOf(${JSON.stringify(id)})).events`)
  assert.equal(events.length, 10)
  for (const one of events) assert.deepEqual(Object.keys(one).sort(), ['at', 'kind', 'note', 'reason', 'route', 'seq'])

  // Closing the page keeps the list: the note opened again shows it.
  await page.reload()
  await page.evaluate(`[...document.querySelectorAll('#kept .kept-note')].find((one) => one.textContent.startsWith('${name}.note')).click()`)
  await page.until("document.getElementById('sync').dataset.state === 'cannot'")
  await page.evaluate("document.getElementById('sync-state').click()")
  assert.equal(await page.evaluate("document.querySelectorAll('#sync-list li').length"), 10)
  assert.match(await page.evaluate("document.querySelector('#sync-list li').textContent"), /^Reached fake/)
})

test('Discard on a row of the sync list removes a waiting edit and says so on the row (#838)', options, async () => {
  // A note of its own: a refused edit an earlier test left on a note keeps that note at Cannot Sync.
  const name = 'landscape-tablet'
  const id = await fakeNote(page, name)
  const queued = () => inPage(page, `return (await queue.waitingEdits()).filter((one) => one.key === 'discard-row').length`)
  // The connection is away, so the edit waits and its row has Discard.
  await inPage(page, "await fake.plan({ off: true })")
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', change: { at: 1 } }, 'discard-row')`)
  await page.until("document.getElementById('sync').dataset.state === 'waiting'")
  await page.evaluate("document.getElementById('sync-state').click()")
  await page.until("document.querySelectorAll('#sync-edits li button').length === 1")
  assert.equal(await queued(), 1)
  await page.evaluate("(() => { const button = document.querySelector('#sync-edits li button'); button.focus(); button.click() })()")
  // The result is said on the row itself, and the edit never leaves.
  await page.until("document.querySelector('#sync-edits li .said')?.textContent.startsWith('Removed before it left')")
  assert.equal(await queued(), 0)
  assert.equal(await page.evaluate("document.activeElement?.matches('#sync-edits li') ?? false"), true, 'the keyboard stays on the row')
  await inPage(page, "await fake.plan({}); await chrome.runtime.sendMessage({ call: 'send' })")
  assert.equal((await inPage(page, 'return fake.applied()'))['discard-row'], undefined)
  // Closing the list takes the row away.
  await page.evaluate("document.getElementById('sync-events').hidePopover()")
  await page.until("document.querySelectorAll('#sync-edits li').length === 0")
})

test('a send that outlives Discard keeps the button on its row, to discard again (#838)', options, async () => {
  let running = null
  try {
    const opened = await drive(copy, {})
    running = opened.brave
    const name = 'landscape-tablet'
    const id = await fakeNote(opened, name)
    await inPage(opened, "await fake.plan({ at: 'discard-slow', hang: 'before' })")
    await inPage(opened, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'base', change: { at: 1 } }, 'discard-slow')`)
    await eventually(opened, 'return await fake.hanging()', 'the edit in its send')
    await opened.until("['sending', 'waiting'].includes(document.getElementById('sync').dataset.state)")
    await opened.evaluate("document.getElementById('sync-state').click()")
    await opened.until("document.querySelectorAll('#sync-edits li button').length === 1")
    await opened.evaluate("document.querySelector('#sync-edits li button').click()")
    await opened.until("document.querySelector('#sync-edits li .said')?.textContent.startsWith('Still being sent')")
    assert.deepEqual(await opened.evaluate("[...document.querySelectorAll('#sync-edits li button')].map((one) => [one.textContent, one.disabled])"), [['Discard', false]])
  } finally {
    await running?.quit()
  }
})

/**
 * A note of the stand-in connection, which holds it and checks each edit's `base` as Device Link does
 * (#992): kept with its real SHA-256 and an address there. Resolves its id and that hash.
 */
async function heldNote(on, name, bytes) {
  return inPage(on, `const bytes = new Uint8Array(${JSON.stringify(bytes)})
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
    await fake.plan({})
    await fake.hold(bytes)
    const id = await library.keepNote({ name: ${JSON.stringify(name)}, copy: new Blob([bytes]), hash, words: [[]], route: 'fake', where: ${JSON.stringify(`/Note/${name}`)} })
    return { id, hash }`)
}

/** The kept note's hash and whether it waits to be read again, and the hash of the stand-in's own copy. */
const copies = (on, id) => inPage(on, `const note = await library.noteOf(${JSON.stringify(id)})
  const own = new Uint8Array(await fake.held())
  const theirs = [...new Uint8Array(await crypto.subtle.digest('SHA-256', own))].map((b) => b.toString(16).padStart(2, '0')).join('')
  return { kept: note.hash, stale: note.stale === true, theirs, conflict: note.conflict ?? null }`)

test('a second edit after an applied one is sent from the copy the connection holds now (#992)', options, async () => {
  const { id, hash } = await heldNote(page, 'Twice.note', [9, 9, 1])
  // Both are kept before the first one leaves, however slow the computer is: the connection is off meanwhile.
  await inPage(page, 'await fake.plan({ off: true })')
  for (const key of ['twice-1', 'twice-2']) {
    await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: { key: '${key}' } }, '${key}')`)
  }
  await inPage(page, "await fake.plan({}); await chrome.runtime.sendMessage({ call: 'send' })")
  await eventually(page, `return (await queue.waitingEdits()).every((edit) => edit.note !== ${JSON.stringify(id)})`, 'both edits sent')
  const applied = await inPage(page, 'return fake.applied()')
  assert.deepEqual([applied['twice-1'], applied['twice-2']], [1, 1])
  const [first, second] = await inPage(page, "return Promise.all(['twice-1', 'twice-2'].map((key) => fake.sentOf(key)))")
  assert.equal(first.base, hash)
  assert.notEqual(second.base, hash, 'the second edit came with the copy the first one left')
  await eventually(page, `const note = await library.noteOf(${JSON.stringify(id)}); return note.stale !== true`, 'the new copy read')
  const now = await copies(page, id)
  assert.equal(now.kept, now.theirs, 'the kept copy is the connection\'s')
  assert.equal(now.conflict, null)
  assert.equal((await inPage(page, 'return library.listNotes()')).filter(({ name }) => name === 'Twice.note').length, 1, 'no second copy')
  // Each send keeps the time of its steps (#530), numbers only; the second waited for the copy the first one left.
  const sends = await inPage(page, `return (await (await import('./sync.js')).syncOf(${JSON.stringify(id)})).events.map(({ steps }) => steps)`)
  assert.equal(sends.length, 2)
  for (const steps of sends) {
    assert.deepEqual(Object.keys(steps), ['waited', 'renew', 'aim', 'backup', 'send', 'total'])
    assert.ok(Object.values(steps).every((value) => Number.isInteger(value) && value >= 0), JSON.stringify(steps))
    assert.ok(steps.total >= steps.send + steps.backup + steps.aim)
  }
})

test('an edit with no target kept after its copy was renewed is sent from the new copy, never refused as changed (#992)', options, async () => {
  const { id, hash } = await heldNote(page, 'Late.note', [9, 9, 4])
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: {} }, 'late-1')`)
  await eventually(page, `const note = await library.noteOf(${JSON.stringify(id)}); return note.hash !== ${JSON.stringify(hash)} && note.stale !== true`, 'the first edit applied and read back')
  // The page made this one on the copy it still showed: the renewal came first, as on a slow computer.
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: {} }, 'late-2')`)
  await eventually(page, `return (await queue.waitingEdits()).every((edit) => edit.note !== ${JSON.stringify(id)})`, 'the late edit sent')
  assert.equal((await inPage(page, 'return fake.applied()'))['late-2'], 1)
  assert.notEqual((await inPage(page, "return fake.sentOf('late-2')")).base, hash, 'it came with the copy the first one left')
  await eventually(page, `const note = await library.noteOf(${JSON.stringify(id)}); return note.stale !== true`, 'the new copy read')
  const now = await copies(page, id)
  assert.equal(now.kept, now.theirs, 'the kept copy is the connection\'s')
  assert.equal(now.conflict, null)
  assert.equal((await inPage(page, 'return library.listNotes()')).filter(({ name }) => name === 'Late.note').length, 1, 'no second copy')
})

test('a note changed on the other side between two edits is still refused and keeps both copies (#992, #360)', options, async () => {
  const { id, hash } = await heldNote(page, 'Between.note', [9, 9, 2])
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: {} }, 'between-1')`)
  await eventually(page, `const note = await library.noteOf(${JSON.stringify(id)}); return note.hash !== ${JSON.stringify(hash)} && note.stale !== true`, 'the first edit applied and read back')
  const { kept } = await copies(page, id)
  // The person writes on the tablet meanwhile.
  await inPage(page, 'await fake.hold([9, 9, 2, 42])')
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(kept)}, change: {} }, 'between-2')`)
  await eventually(page, "return (await queue.waitingEdits()).some((edit) => edit.key === 'between-2' && edit.state === 'refused')", 'the second edit refused')
  assert.equal((await editsWith(page, 'between-2'))[0].reason, 'changed')
  assert.equal((await inPage(page, 'return fake.applied()'))['between-2'], undefined)
  await eventually(page, `return (await library.noteOf(${JSON.stringify(id)})).conflict?.side === 'edited'`, 'the other copy kept beside')
  assert.equal((await inPage(page, 'return library.listNotes()')).filter(({ name }) => name === 'Between.note').length, 2)
})

test('an edit refused as changed while the other side holds the kept copy ends with its own reason, and later edits leave (#1037)', options, async () => {
  const { id, hash } = await heldNote(page, 'Unknown.note', [9, 9, 5])
  // Kept on a base the note does not remember, as a page that stopped following does; the connection refuses it as changed.
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: 'a-copy-no-list-holds', change: {} }, 'unknown-1')`)
  await eventually(page, "return (await queue.waitingEdits()).some((edit) => edit.key === 'unknown-1' && edit.state === 'refused' && edit.reason !== 'changed')", 'the first edit settled')
  assert.equal((await editsWith(page, 'unknown-1'))[0].reason, 'unknownBase')
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: {} }, 'unknown-2')`)
  await eventually(page, "return (await fake.applied())['unknown-2'] === 1", 'the later edit applied')
  assert.equal((await inPage(page, 'return fake.applied()'))['unknown-1'], undefined)
  assert.equal((await inPage(page, 'return library.listNotes()')).filter(({ name }) => name === 'Unknown.note').length, 1, 'no second copy')
  assert.equal((await copies(page, id)).conflict, null)
})

test('while the copy an applied edit left cannot be read, the next edit waits (#992)', options, async () => {
  const { id, hash } = await heldNote(page, 'Unread.note', [9, 9, 3])
  await inPage(page, "await fake.plan({ unread: true })")
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: {} }, 'unread-1')`)
  await eventually(page, "return (await fake.applied())['unread-1'] === 1", 'the first edit applied')
  await eventually(page, `return (await library.noteOf(${JSON.stringify(id)})).stale === true`, 'the note waiting to be read')
  await inPage(page, `await queue.saveEdit({ note: ${JSON.stringify(id)}, base: ${JSON.stringify(hash)}, change: {} }, 'unread-2')`)
  await inPage(page, "await chrome.runtime.sendMessage({ call: 'send' })")
  const [waiting] = await editsWith(page, 'unread-2')
  assert.equal(waiting.state, 'waiting', 'never sent with the old hash')
  assert.equal(waiting.base, hash)
  assert.equal((await inPage(page, 'return fake.applied()'))['unread-2'], undefined)
  // The connection answers again: the copy is read, and the edit goes from it.
  await inPage(page, "await fake.plan({}); await chrome.runtime.sendMessage({ call: 'send' })")
  await eventually(page, "return (await fake.applied())['unread-2'] === 1", 'the second edit applied')
  assert.notEqual((await inPage(page, "return fake.sentOf('unread-2')")).base, hash)
  await eventually(page, `return (await library.noteOf(${JSON.stringify(id)})).stale !== true`, 'the last copy read')
  const now = await copies(page, id)
  assert.equal(now.kept, now.theirs)
})

test('nothing left this computer', options, () => {
  // A date field's own calendar icon is a data: address, and a picture of a first page a blob: one, of the extension.
  const inside = (url) => url.startsWith('data:') || url.replace(/^blob:/u, '').startsWith('chrome-extension://')
  assert.deepEqual(page.requests.filter((url) => !inside(url)), [])
})

test('Brave closed and opened again shows the last note, or the library when it is gone or cannot be read (#867)', options, async () => {
  let profile = null
  let running = null
  const name = sample(WITH_WORDS).name
  const shows = (on, expression) => on.until(expression)
  try {
    const first = await drive(copy)
    running = first.brave
    profile = first.brave.profile
    await first.choose(sample(WITH_WORDS).file)
    await shows(first, `document.getElementById('name').textContent === ${JSON.stringify(`${name}.note`)}`)
    await eventually(first, 'return Boolean(localStorage.lastNote)', 'the note kept')
    await first.brave.quit()
    running = null

    // Closed and opened again: the last note opens, with no click.
    const again = await drive(copy, { profile })
    running = again.brave
    await shows(again, `document.body.dataset.view === 'reading' && document.getElementById('name').textContent === ${JSON.stringify(`${name}.note`)}`)

    // A note that was removed: the library and one sentence, and never another note.
    await keptNote(again, 'Another.note', 'computer')
    await inPage(again, 'await library.removeNote(JSON.parse(localStorage.lastNote).id)')
    await again.brave.quit()
    running = null
    const empty = await drive(copy, { profile })
    running = empty.brave
    await shows(empty, "document.getElementById('start-notice').textContent !== ''")
    assert.equal(await empty.evaluate('document.body.dataset.view'), 'start')

    // A copy the reader cannot read: the library and one sentence.
    await keptNote(empty, 'Unreadable.note', 'computer')
    await inPage(empty, "localStorage.lastNote = JSON.stringify((await library.listNotes()).find(({ name }) => name === 'Unreadable.note'))")
    await empty.brave.quit()
    running = null
    const broken = await drive(copy, { profile })
    running = broken.brave
    await shows(broken, "document.getElementById('start-notice').textContent !== ''")
    assert.equal(await broken.evaluate('document.body.dataset.view'), 'start')
  } finally {
    await running?.quit()
    if (profile) fs.rmSync(profile, REMOVE)
  }
})

test('a person who uses the library first keeps it, and the last note does not open over it (#867)', options, async () => {
  const own = await drive(copy)
  try {
    await own.choose(sample(WITH_WORDS).file)
    await eventually(own, 'return Boolean(localStorage.lastNote)', 'the note kept')
    // Typed at the page's start, before it read its kept notes.
    await own.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded', () => {
      const keyword = document.getElementById('keyword')
      keyword.value = 'note'
      keyword.dispatchEvent(new Event('input', { bubbles: true }))
    })` })
    await own.reload()
    await own.until("document.querySelectorAll('#kept li').length === 1")
    // Time for the note to open, had the page still tried.
    await new Promise((wake) => setTimeout(wake, 1000))
    assert.equal(await own.evaluate('document.body.dataset.view'), 'start')
  } finally {
    await own.brave.finish()
  }
})

test('a wait for what never comes ends with its reason, on a page whose clock stands days behind too (#867)', options, async () => {
  await page.evaluate('globalThis.RealDate = Date; globalThis.Date = class extends RealDate { static now() { return 0 } }')
  try {
    await assert.rejects(page.until('false'), /never became true: false/)
  } finally {
    await page.evaluate('globalThis.Date = RealDate')
  }
})
