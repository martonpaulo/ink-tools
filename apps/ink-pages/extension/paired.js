// The paired tablet (#972): the pairing kept in the extension's database (`store.js`, store `tablets`),
// each request's counter kept before it leaves, and the tablet's destination for the queue
// (`destinations.js`). The protocol itself is `tablet.js`.
import { answer, transaction } from './store.js'
import { callTablet, finishPairing, nextCounter, startPairing, tabletAddress, TabletError, WAIT } from './tablet.js'

/** The route of a note that came from the tablet over Wi-Fi, and of its edits. */
export const ROUTE = 'tablet'

/** The statuses of the tablet's answers (`remote.ts`'s `STATUS`): done, and the refusals that ran nothing. */
const STATUS = { done: 200, refused: [400, 404, 409, 422] }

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
 * The destination of the queue for notes from the tablet (`destinations.js`). `change` is the editor
 * helper's request, `{ path, ops }`, and `base` the copy's SHA-256, which the tablet checks first.
 * An answer that is lost or that the tablet could not give in time rejects, so the edit stays in doubt
 * and `knows` settles it by the tablet's ledger (#888).
 */
export const tabletDestination = {
  async send({ key, base, change }) {
    const { json } = await askTablet({ request: 'edit', args: { ...change, edit: await editId(key) }, base })
    if (json.status === STATUS.done && json.ok === true) return { applied: true }
    if (STATUS.refused.includes(json.status)) return { refused: String(json.refusal ?? 'refused') }
    throw new TabletError('in-doubt', json.status)
  },
  async knows({ key }) {
    const { json } = await askTablet({ request: 'edit-result', edit: await editId(key) })
    if (json.status !== STATUS.done) return 'unknown'
    // A refused id or one never seen is sent again safely: the ledger answers a repeat from its record.
    return json.state === 'done' ? 'applied' : json.state === 'none' || json.state === 'refused' ? 'absent' : 'unknown'
  },
}
