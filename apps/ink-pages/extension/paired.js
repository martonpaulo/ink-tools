// The paired tablet (#972): the pairing kept in the extension's database (`store.js`, store `tablets`),
// each request's counter kept before it leaves, and the tablet's connection (`connection.js`, #903),
// listed in `destinations.js`. The protocol itself is `tablet.js`.
import { ConnectionError, KNOWS, REFUSED } from './connection.js'
import { answer, transaction } from './store.js'
import { callTablet, finishPairing, limitRefusal, nextCounter, startPairing, tabletAddress, TabletError, WAIT } from './tablet.js'

/** The route of a note that came from the tablet over Wi-Fi, and of its edits. */
export const ROUTE = 'tablet'

/** The statuses of the tablet's answers (`remote.ts`'s `STATUS`): done, and the refusals that ran nothing. */
const STATUS = { done: 200, missing: 404, refused: [400, 404, 409, 422] }
/** The tablet's refusals in the contract's words; any other one is `invalid`. */
const REFUSAL = { changed: REFUSED.changed, 'no-note': REFUSED.gone }

/** A pairing under way, in this page's memory only: its private key never reaches the database. */
let underWay = null

/** Starts pairing with the tablet at `host`: the tablet shows a six-digit code. */
export async function startTabletPairing(host, port) {
  underWay = null
  underWay = await startPairing(tabletAddress(host, port))
}

/** Ends the pairing with the code the person typed, and keeps it; resolves the tablet's address. */
export async function finishTabletPairing(code) {
  if (!underWay) throw new TabletError('no-pairing')
  const started = underWay
  underWay = null
  const { host, port, id, request, answer: opener } = await finishPairing(started, code)
  await transaction(['tablets'], 'readwrite', ({ tablets }) =>
    answer(tablets.put({ route: ROUTE, host, port, id, request, answer: opener, counter: 0, made: Date.now() })))
  return { host, port }
}

/** The paired tablet's address, or null; its keys stay in the database. */
export async function pairedTablet() {
  const kept = await transaction(['tablets'], 'readonly', ({ tablets }) => answer(tablets.get(ROUTE)))
  return kept ? { host: kept.host, port: kept.port, made: kept.made } : null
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

/**
 * Ends the pairing: the tablet is asked to delete its key, and this extension deletes its own in any
 * case. A tablet that cannot be reached keeps its key until a newer pairing replaces it.
 */
export async function forgetTablet() {
  try {
    await askTablet({ request: 'forget' })
  } finally {
    await transaction(['tablets'], 'readwrite', ({ tablets }) => answer(tablets.delete(ROUTE)))
  }
}

/** The tablet's id of an edit: 32 lowercase hex digits, the same for the same key (`ledger.ts`'s `EDIT_ID`). */
async function editId(key) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The tablet's connection over `ask`, one request to the paired tablet, and `on`, whether one is paired.
 * `change` is the editor helper's request, `{ path, ops }`, and `base` the copy's SHA-256, which the
 * tablet checks first; `where` is the note's path on the tablet. An answer that is lost or that the tablet
 * could not give in time rejects, so the edit stays in doubt and `knows` settles it by the ledger (#888).
 */
export function connectionOver(ask, on) {
  const read = async (where) => {
    const { json, bytes } = await ask({ request: 'pull', path: where }, { wait: WAIT.pull })
    if (json.status === STATUS.missing) throw new ConnectionError('gone')
    if (json.status !== STATUS.done) throw new TabletError('failed', json.status)
    return { bytes, hash: json.sha256 }
  }
  return {
    route: ROUTE,
    on,
    async list() {
      throw new ConnectionError('unsupported')
    },
    read,
    // shortcut: the tablet has no request for a note's SHA-256 alone, so this pulls the whole note; a
    // request of its own can come with the list of notes (#493).
    look: async (where) => (await read(where)).hash,
    async send({ key, base, change }) {
      // An edit over a limit of the tablet's helper is refused here, with the limit, before anything leaves (#894).
      const reason = limitRefusal(change)
      if (reason) return { refused: REFUSED.invalid, reason }
      const { json } = await ask({ request: 'edit', args: { ...change, edit: await editId(key) }, base })
      if (json.status === STATUS.done && json.ok === true) return { applied: true }
      if (STATUS.refused.includes(json.status)) return { refused: REFUSAL[json.refusal] ?? REFUSED.invalid }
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

/** The paired tablet's connection, on while a pairing is kept. */
export const tabletConnection = connectionOver(askTablet, async () => (await pairedTablet()) !== null)
