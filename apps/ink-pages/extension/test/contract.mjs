// The shared tests of the contract of `connection.js` (#903): every connection, and a fake one, runs the
// same cases, so a note is as safe over one as over another. `connection.test.mjs` runs them; a new
// connection (Supernote Cloud, #363; the cable, #918) adds its rig there.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, describe, test } from 'node:test'
import { CALLS, KNOWS, REFUSED, STATES, WAITS } from '../connection.js'

/** The name of a note whose edits the far side stops half-way, so nobody can tell their result. */
export const STOPPED = 'Stopped.note'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const refusals = new Set(Object.values(REFUSED))
const noteBytes = (seed, size = 4096) => new Uint8Array(size).map((_, at) => (at * seed + 7) % 251)

/**
 * Runs the contract's cases on one connection. `start()` resolves the rig, once:
 *   connection        the connection under test, turned on
 *   lost              the same connection with its far side out of reach
 *   hold(name, bytes) puts a note on the far side, as the tablet or another computer would, and resolves
 *                     its `where`; a second call with the same name changes that note
 *   gone              the `where` of a note the far side does not have
 *   change(where)     one edit's change of the note at `where`, in the connection's own form
 *   close()           ends what the rig started
 * `skip` is node:test's; `unlisted` says why the connection cannot list its notes yet, and `reads` why it
 * reads notes and saves none yet (`readOnly` of `connection.js`): its cases of a save are skipped with that
 * reason, and one case proves that it refuses every edit and sends nothing. `whole` says why it saves only
 * whole notes (`WAITS.whole`): its cases of a `send` that saves are skipped with that reason, one case proves
 * that `send` waits and writes nothing, and the connection runs `save-contract.mjs` on itself.
 */
export function contractTests(name, start, { skip, unlisted, reads, whole } = {}) {
  const saves = { skip: reads ?? whole }
  describe(`the contract on ${name}`, { skip }, () => {
    let rig
    before(async () => { rig = await start() })
    after(async () => { await rig?.close() })

    const editOf = (where, base) => ({
      key: randomUUID(), note: { id: randomUUID(), name: where, route: rig.connection.route }, base, change: rig.change(where),
    })

    test('has every call of the contract and a route', async () => {
      const missing = CALLS.filter((call) => typeof rig.connection[call] !== 'function')
      assert.deepEqual(missing, [])
      assert.equal(typeof rig.connection.route, 'string')
      assert.equal(await rig.connection.on(), true)
    })

    test('reads a note whole, and names one it does not have', async () => {
      const bytes = noteBytes(3)
      const where = await rig.hold('Read.note', bytes)
      const read = await rig.connection.read(where)
      assert.deepEqual(new Uint8Array(read.bytes), bytes)
      assert.equal(read.hash, sha256(bytes))
      assert.equal(await rig.connection.look(where), sha256(bytes))
      await assert.rejects(rig.connection.read(rig.gone), { kind: 'gone' })
      await assert.rejects(rig.connection.look(rig.gone), { kind: 'gone' })
    })

    test('saves an edit, then knows it, and knows one never sent is absent', saves, async () => {
      const bytes = noteBytes(5)
      const where = await rig.hold('Save.note', bytes)
      const edit = editOf(where, sha256(bytes))
      assert.deepEqual(await rig.connection.send(edit), { applied: true })
      assert.equal(await rig.connection.knows(edit), KNOWS.applied)
      assert.equal(await rig.connection.knows(editOf(where, sha256(bytes))), KNOWS.absent)
    })

    test('a note changed meanwhile refuses the save, writes nothing, and both notes stay whole', saves, async () => {
      const kept = noteBytes(7)
      const where = await rig.hold('Changed.note', kept)
      const base = sha256(kept)
      // The computer keeps its copy; on the far side the note changes, whole, before the edit is sent.
      const theirs = noteBytes(11, 5000)
      await rig.hold('Changed.note', theirs)
      assert.notEqual(await rig.connection.look(where), base, 'asking whether the note changed says so')
      const edit = editOf(where, base)
      const answer = await rig.connection.send(edit)
      assert.deepEqual(answer, { refused: REFUSED.changed })
      assert.equal(await rig.connection.knows(edit), KNOWS.absent)
      // Two whole notes: the far side's own, byte for byte, and the computer's copy the edit was made on.
      assert.deepEqual(new Uint8Array((await rig.connection.read(where)).bytes), theirs)
      assert.equal(sha256(kept), base)
    })

    test('a lost connection is an answer lost, never a refusal or a missing note', saves, async () => {
      const bytes = noteBytes(13)
      const where = await rig.hold('Lost.note', bytes)
      const edit = editOf(where, sha256(bytes))
      await assert.rejects(rig.lost.send(edit), 'a send that cannot reach rejects')
      await assert.rejects(rig.lost.knows(edit), 'a ledger that cannot be asked rejects')
      await assert.rejects(rig.lost.read(where), (error) => error.kind !== 'gone')
      await assert.rejects(rig.lost.look(where), (error) => error.kind !== 'gone')
      // Back in reach: nothing arrived, so the edit is sent again, once.
      assert.equal(await rig.connection.knows(edit), KNOWS.absent)
      assert.deepEqual(await rig.connection.send(edit), { applied: true })
    })

    test('a refused edit is named by the contract and leaves nothing to settle', saves, async () => {
      const edit = editOf(rig.gone, sha256(noteBytes(17)))
      const answer = await rig.connection.send(edit)
      assert.deepEqual(answer, { refused: REFUSED.gone })
      assert.ok(refusals.has(answer.refused))
      assert.equal(await rig.connection.knows(edit), KNOWS.absent)
    })

    test('an edit the far side stopped half-way is unknown, never absent', saves, async () => {
      const bytes = noteBytes(19)
      const where = await rig.hold(STOPPED, bytes)
      const edit = editOf(where, sha256(bytes))
      await assert.rejects(rig.connection.send(edit), 'a stopped edit gives no answer')
      assert.equal(await rig.connection.knows(edit), KNOWS.unknown)
    })

    test('reads only: every edit is refused, nothing is sent, and none is left in doubt', { skip: !reads && 'it saves' }, async () => {
      const bytes = noteBytes(31)
      const where = await rig.hold('Reads.note', bytes)
      assert.equal(rig.connection.readOnly, true)
      const edit = editOf(where, sha256(bytes))
      // Its far side out of reach answers the same: the refusal needs no request.
      for (const connection of [rig.connection, rig.lost]) {
        const answer = await connection.send(edit)
        assert.equal(answer.refused, REFUSED.invalid)
        assert.equal(await connection.knows(edit), KNOWS.absent)
      }
      assert.notEqual(await rig.connection.look(where), undefined)
      await assert.rejects(rig.lost.read(where), (error) => error.kind !== 'gone')
      await assert.rejects(rig.lost.look(where), (error) => error.kind !== 'gone')
      assert.deepEqual(new Uint8Array((await rig.connection.read(where)).bytes), bytes, 'the note is as it was')
    })

    test('saves whole notes only: a send waits, writes nothing, and is never in doubt', { skip: !whole && 'it takes edits' }, async () => {
      const bytes = noteBytes(37)
      const where = await rig.hold('Whole.note', bytes)
      const edit = editOf(where, sha256(bytes))
      for (const connection of [rig.connection, rig.lost]) {
        assert.deepEqual(await connection.send(edit), { waits: WAITS.whole })
        assert.equal(await connection.knows(edit), KNOWS.absent)
      }
      assert.ok(['stage', 'swap', 'discard'].every((call) => typeof rig.connection[call] === 'function'), 'it gives the calls of save.js')
      assert.deepEqual(new Uint8Array((await rig.connection.read(where)).bytes), bytes, 'the note is as it was')
    })

    test('lists its notes', { todo: unlisted }, async () => {
      const where = await rig.hold('Listed.note', noteBytes(23))
      const { notes: listed, more } = await rig.connection.list()
      assert.equal(more, false)
      assert.ok(listed.some((one) => one.where === where && typeof one.name === 'string'), JSON.stringify(listed))
    })

    // Settings (#921): the person turns a connection off and on again, and nothing it held is lost.
    test('says it is on, is turned off and on again, and keeps its notes and its ledger', async () => {
      const bytes = noteBytes(29)
      const where = await rig.hold('Turned.note', bytes)
      const edit = editOf(where, sha256(bytes))
      const sends = !reads && !whole
      if (sends) assert.deepEqual(await rig.connection.send(edit), { applied: true })
      const on = await rig.connection.state()
      assert.equal(on.is, STATES.on)
      assert.notEqual(on.account, null, 'a connection that is on names its account')
      await rig.connection.turn(false)
      assert.deepEqual(await rig.connection.state(), { ...on, is: STATES.off })
      assert.equal(await rig.connection.on(), false, 'the queue sends nothing through one that is off')
      await rig.connection.turn(true)
      assert.deepEqual(await rig.connection.state(), on)
      assert.equal(await rig.connection.on(), true)
      assert.equal(await rig.connection.knows(edit), sends ? KNOWS.applied : KNOWS.absent)
      const { hash } = await rig.connection.read(where)
      assert.equal(await rig.connection.look(where), hash, 'the note is still there, the edit in it')
    })

    test('has the steps that set it up, each one asked by name', () => {
      assert.ok(Array.isArray(rig.connection.steps))
      for (const step of rig.connection.steps) {
        assert.equal(typeof step.ask, 'string')
        assert.equal(typeof step.go, 'function')
      }
    })

    // Last: a forgotten connection needs its steps again before any other case could run.
    test('forgotten, it needs its steps again and is off', async () => {
      await rig.connection.forget()
      assert.deepEqual(await rig.connection.state(), { is: STATES.needs, account: null })
      assert.equal(await rig.connection.on(), false)
    })
  })
}
