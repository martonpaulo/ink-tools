// The paired tablet (#972): the pairing kept in the extension's database (`store.js`, store `tablets`),
// each request's counter kept before it leaves, and the tablet's connection (`connection.js`, #903),
// listed in `destinations.js`. The protocol itself is `tablet.js`.
import { ConnectionError, KNOWS, REFUSED, SIGNED_OUT, STATES, WAITS } from './connection.js'
import { answer, transaction } from './store.js'
import { callTablet, finishPairing, limitRefusal, MOST, nextCounter, startPairing, tabletAddress, TabletError, WAIT } from './tablet.js'

/** The route of a note that came from the tablet over Wi-Fi, and of its edits. */
export const ROUTE = 'tablet'

/**
 * The statuses of the tablet's answers (`remote.ts`'s `STATUS`): done, a note too large to send, and the
 * refusals that ran nothing. A request the tablet refuses whole is a 403: it no longer knows the pairing.
 */
const STATUS = { done: 200, changed: 409, missing: 404, tooLarge: 413, refused: [400, 404, 409, 422], unknownPairing: 403 }
/**
 * The tablet's refusals in the contract's words; any other one is `invalid`, and keeps the tablet's own
 * name as `why`, which `copy.js` says in the tablet's words (#897).
 */
export const REFUSAL = Object.freeze({ changed: REFUSED.changed, 'no-note': REFUSED.gone })

/**
 * The most of a note one `stage` call carries, before base64: 512 KiB, which is 700 KiB sent, under the
 * 1 MiB of a call (`tablet.js`'s `MOST.call`), so a note of any size goes in parts (#994).
 */
export const STAGE_PART = 512 * 1024
const BASE64_SLICE = 0x8000

/** `bytes` as base64, in slices that stay under the argument limit of `String.fromCharCode`. */
function base64(bytes) {
  let text = ''
  for (let at = 0; at < bytes.length; at += BASE64_SLICE) text += String.fromCharCode(...bytes.subarray(at, at + BASE64_SLICE))
  return btoa(text)
}

/** A pairing under way, in this page's memory only: its private key never reaches the database. */
let underWay = null

/**
 * Starts pairing with the tablet at `host`: the tablet shows a six-digit code. An address off the home
 * network is refused before any request (`tabletAddress`).
 */
export async function startTabletPairing(host, port) {
  underWay = null
  underWay = await startPairing(tabletAddress(host, port))
}

/** Ends the pairing with the code the person typed, and keeps it; resolves the tablet's address. */
export async function finishTabletPairing(code) {
  if (!underWay) throw new TabletError('no-pairing')
  const started = underWay
  underWay = null
  let finished
  try {
    finished = await finishPairing(started, code)
  } catch (error) {
    // A code of the wrong form sent nothing, so the same pairing waits for the right one.
    if (error.kind === 'bad-code') underWay = started
    throw error
  }
  const { host, port, id, request, answer: opener } = finished
  await transaction(['tablets'], 'readwrite', ({ tablets }) =>
    answer(tablets.put({ route: ROUTE, host, port, id, request, answer: opener, counter: 0, made: Date.now() })))
  return { host, port }
}

/** One request to the paired tablet, its counter kept before it leaves so a stopped worker never reuses it. */
export async function askTablet(request, options) {
  const { pairing, counter } = await transaction(['tablets'], 'readwrite', async ({ tablets }) => {
    const kept = await answer(tablets.get(ROUTE))
    if (!kept) throw new TabletError('unpaired')
    const next = nextCounter(kept.counter)
    await answer(tablets.put({ ...kept, counter: next }))
    return { pairing: kept, counter: next }
  })
  return callTablet(pairing, counter, request, options)
}

/** The note at `path` on the tablet: `{ json, bytes }`, `json.status` 200 with its `sha256`, else its refusal. */
export const pullFromTablet = (path) => askTablet({ request: 'pull', path }, { wait: WAIT.pull })

/** The note open on the tablet and its page from 0: `json.openNote` and `json.page`. */
export const tabletPage = () => askTablet({ request: 'page' })

/** The pairing as the database keeps it, for the connection: read it, turn it off or on, delete it. */
const keptPairing = {
  get: () => transaction(['tablets'], 'readonly', ({ tablets }) => answer(tablets.get(ROUTE))),
  turn: (on) => transaction(['tablets'], 'readwrite', async ({ tablets }) => {
    const kept = await answer(tablets.get(ROUTE))
    if (!kept) throw new TabletError('unpaired')
    await answer(tablets.put({ ...kept, off: !on }))
  }),
  forget: () => transaction(['tablets'], 'readwrite', ({ tablets }) => answer(tablets.delete(ROUTE))),
}

/**
 * Ends the pairing: the tablet is asked to delete its key, and this extension deletes its own in any
 * case. A tablet that cannot be reached keeps its key until a newer pairing replaces it.
 */
export const forgetTablet = () => forgetOver(signedIn(askTablet), keptPairing)

async function forgetOver(ask, kept) {
  try {
    await ask({ request: 'forget' })
  } catch (error) {
    // A tablet that no longer knows the pairing holds no key of it to delete.
    if (error?.kind !== SIGNED_OUT) throw error
  } finally {
    await kept.forget()
  }
}

/**
 * `ask` with the tablet's 403 as the contract's `signedOut` (#897): the tablet forgot this pairing, for a
 * fifth one or a new install of Import & Export, so the edits wait until the person pairs again (#360).
 */
const signedIn = (ask) => async (request, options) => {
  try {
    return await ask(request, options)
  } catch (error) {
    if (error?.status === STATUS.unknownPairing) throw new ConnectionError(SIGNED_OUT, error)
    throw error
  }
}

/** An address as a person types it: `192.168.1.20`, or with a port after a colon, as the tests give. */
function typedAddress(text) {
  const [host, port, ...rest] = String(text).trim().split(':')
  if (rest.length > 0) throw new TabletError('bad-address')
  return tabletAddress(host, port === undefined ? undefined : Number(port))
}

/** The two steps of a pairing from Settings: the tablet's address, then the code it shows. */
const PAIRING_STEPS = Object.freeze([
  { ask: 'address', go: async (text) => { const { host, port } = typedAddress(text); await startTabletPairing(host, port) } },
  { ask: 'code', go: (code) => finishTabletPairing(String(code).replace(/\s/g, '')) },
])

/** The tablet's id of an edit: 32 lowercase hex digits, the same for the same key (`ledger.ts`'s `EDIT_ID`). */
async function editId(key) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The editor helper's request, `{ path, ops }`, for a change: a move made on a page (#898, `connection.js`)
 * or the Undo of one (#314) places each element where the queue aimed it at its new box, by `modifyElements` at the note's path on the
 * tablet; a removal (#883) is one `deleteElements` of the elements the queue aimed; any other change already is
 * one. Null for one that cannot be: no aim, no path, or a box for each element it does not have.
 */
function helperRequest(change, aimed, note) {
  const boxes = change?.move ?? change?.remove
  if (!Array.isArray(boxes)) return change
  const { page, elements } = aimed ?? {}
  if (!Number.isInteger(page) || elements?.length !== boxes.length || typeof note?.where !== 'string') return null
  if (change.remove) return { path: note.where, ops: [{ op: 'deleteElements', page, nums: [...elements].sort((one, other) => one - other) }] }
  // A picture moves only with its file (#326): its PNG from the reader's copy goes in the operation as base64.
  const { pictures } = aimed
  return {
    path: note.where,
    ops: elements.map((num, at) => ({
      op: 'modifyElements', page, num, rect: change.move[at], ...(pictures?.[at] && { png: base64(pictures[at]) }),
    })),
  }
}

/** Whether the request, as it will leave, fits one call of the tablet's link (`BrowserLink.MAX_CALL_BYTES`) with room for its envelope. */
const fitsOneCall = (request) => new TextEncoder().encode(JSON.stringify(request)).length + ENVELOPE <= MOST.call
const ENVELOPE = 1024

/**
 * The tablet's connection over `ask`, one request to the paired tablet, and `kept`, the pairing kept
 * (`get`, `turn`, `forget`), with `steps`, how Settings pairs. `change` is the editor helper's request,
 * `{ path, ops }`, and `base` the copy's SHA-256, which the tablet checks first; `where` is the note's path
 * on the tablet. An answer that is lost or that the tablet could not give in time rejects, so the edit
 * stays in doubt and `knows` settles it by the ledger (#888).
 */
export function connectionOver(askAny, kept, steps = PAIRING_STEPS) {
  const ask = signedIn(askAny)
  const state = async () => {
    const pairing = await kept.get()
    if (!pairing) return { is: STATES.needs, account: null }
    return { is: pairing.off ? STATES.off : STATES.on, account: { host: pairing.host, port: pairing.port, made: pairing.made } }
  }
  const asked = async (request, options) => {
    const { json, bytes } = await ask(request, options)
    if (json.status === STATUS.missing) throw new ConnectionError('gone')
    if (json.status !== STATUS.done) throw new TabletError(json.status === STATUS.tooLarge ? 'too-large' : 'failed', json.status)
    return { json, bytes }
  }
  return {
    route: ROUTE,
    steps,
    state,
    on: async () => (await state()).is === STATES.on,
    turn: (on) => kept.turn(on),
    forget: () => forgetOver(ask, kept),
    async list() {
      const { json } = await asked({ request: 'list' })
      const notes = json.notes.map((note) => ({ where: `${json.folder}${note}`, name: note.split('/').at(-1).replace(/\.note$/u, '') }))
      return { notes, more: json.more }
    },
    async read(where) {
      const { json, bytes } = await asked({ request: 'pull', path: where }, { wait: WAIT.pull })
      return { bytes, hash: json.sha256 }
    },
    look: async (where) => (await asked({ request: 'look', path: where })).json.sha256,
    // A whole note replaces the one on the tablet through `save.js` (#994): written in parts beside the note,
    // read back, and swapped in one step while the note is the one that was read, never while it is open.
    async stage(note, bytes) {
      let json
      for (let at = 0; at === 0 || at < bytes.length; at += STAGE_PART) {
        const last = at + STAGE_PART >= bytes.length
        ;({ json } = await asked({ request: 'stage', path: note, offset: at, data: base64(bytes.subarray(at, at + STAGE_PART)), ...(last && { last }) }))
      }
      return json.sha256
    },
    async swap(note, part, replacing) {
      const { json } = await ask({ request: 'swap', path: note, part, replacing })
      if (json.status === STATUS.done && json.swapped === true) return true
      if (json.status === STATUS.changed && json.refusal === 'changed') return false
      // The note is open on the tablet (`open`), or the copy is gone: it stays as it is, and the edit waits.
      throw new TabletError(json.refusal === 'open' ? 'open' : 'failed', json.status)
    },
    async discard(note) {
      await asked({ request: 'discard', path: note })
    },
    async send({ key, base, change: made, aimed, note }) {
      const change = helperRequest(made, aimed, note)
      if (!change) return { refused: REFUSED.invalid }
      // A picture too large for one request is refused here, in its own sentence (#995).
      if (!fitsOneCall(change)) return { refused: REFUSED.invalid, why: 'picture-too-large' }
      // An edit over a limit of the tablet's helper is refused here, with the limit, before anything leaves (#894).
      const reason = limitRefusal(change)
      if (reason) return { refused: REFUSED.invalid, reason, why: 'over-limit' }
      const { json } = await ask({ request: 'edit', args: { ...change, edit: await editId(key) }, base })
      if (json.status === STATUS.done && json.ok === true) return { applied: true }
      if (STATUS.refused.includes(json.status)) {
        // No note is open on the tablet, so its helper wrote nothing: the edit waits for one (#878).
        if (json.refusal === WAITS.noNote) return { waits: WAITS.noNote }
        // A refusal after the helper wrote some of the edit's operations changed the note (#314): `partly`.
        const partly = Number.isInteger(json.written) && json.written > 0 && { partly: true }
        if (Object.hasOwn(REFUSAL, json.refusal)) return { refused: REFUSAL[json.refusal], ...partly }
        return { refused: REFUSED.invalid, ...(typeof json.refusal === 'string' && { why: json.refusal }), ...partly }
      }
      throw new TabletError('in-doubt', json.status)
    },
    async knows({ key }) {
      const { json } = await ask({ request: 'edit-result', edit: await editId(key) })
      // The ledger could not be asked, the helper closed for one: the edit stays in doubt until it can.
      if (json.status !== STATUS.done) throw new TabletError('failed', json.status)
      // A refused id or one never seen is sent again safely: the ledger answers a repeat from its record.
      // One started and never ended, or a tablet with no ledger, is one nobody can tell.
      return json.state === 'done' ? KNOWS.applied : json.state === 'none' || json.state === 'refused' ? KNOWS.absent : KNOWS.unknown
    },
  }
}

/** The paired tablet's connection, on while a pairing is kept and the person did not turn it off. */
export const tabletConnection = connectionOver(askTablet, keptPairing)
