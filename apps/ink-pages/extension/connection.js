// The one contract of every connection of Ink Pages (#903): how a note is listed, read, asked whether it
// changed, saved and refused, the same over every way to the tablet. Each connection is a file of its own
// and one line of `destinations.js`, and nothing else names it: one that is missing or turned off leaves
// the rest of the extension working. `test/contract.mjs` runs the same cases on every connection.
//
// The paired tablet over Wi-Fi is `paired.js` (#972; its list of notes comes with #493), and Supernote Cloud
// is `cloud.js` (#363). The cable (#918) adds a file that gives this contract, and its line in `destinations.js`.
//
// A connection is an object with `route`, the name a note opened through it keeps (`library.js`), and:
//
//   on()          resolves whether the person turned it on, a tablet paired for one. The queue sends
//                 nothing through one that is off, and its edits wait.
//   list()        resolves { notes, more }: `notes` is [{ where, name }], where `where` is its own address of
//                 a note, and `more` whether it holds notes that did not fit its answer.
//   read(where)   resolves { bytes, hash }: the whole note and its SHA-256 in lowercase hex.
//   look(where)   resolves the note's SHA-256 now, so a caller asks whether it changed since it was read.
//   send(edit)    saves one edit: resolves { applied: true }, or { refused } with one of REFUSED when it
//                 wrote nothing, `why`, the connection's own name of the refusal, which `copy.js` says in
//                 its words by route (#897), and `reason`, a sentence, when the edit is over a limit (#894).
//                 A refusal after part of the edit was written adds `partly: true` (#314).
//                 A rejection is an answer lost, never a refusal (#888). { waits } with one of WAITS
//                 says it wrote nothing and can take the same edit, by the same key, later (#878).
//   knows(edit)   resolves one of KNOWS, for an edit whose answer was lost: its own ledger of keys, then
//                 the note. A rejection says it cannot be asked now, and the edit stays in doubt.
//
// One that can replace a whole note also gives `stage`, `swap` and `discard`, described in `save.js`; the
// queue then saves through them an edit that `send` answered { waits } and that the shared writer can make.
// One that saves only whole notes (Supernote Cloud, #363) answers every `send` { waits: WAITS.whole } with no
// request, and `knows` absent: the queue writes the note and replaces it through `save.js`, and an edit whose
// save left the note as it was waits with that reason for the next round.
// One that reads notes and saves none yet says `readOnly: true`: the page opens its notes read-only and says
// the connection's `readOnly` words of `copy.js`, and its `send` refuses every edit as `invalid`, why
// `read-only`, with no request.
//
// And for Settings (#921), which lists every connection of `destinations.js` and names none:
//
//   state()       resolves { is, account }: `is` one of STATES, and `account` the facts Settings shows of
//                 the account or device set up, in the connection's own form (its words are in
//                 `copy.js`, by route), null while it needs its steps. `ended: true` beside `needs` says
//                 its session ended by itself, so Settings and the library say its `signIn` (#363).
//   turn(on)      the person's switch, for one set up: off, the queue sends nothing and its edits wait.
//   forget()      ends the setup, on the far side too where it can; the kept notes and edits stay.
//   steps         the setup, in order: [{ ask, go(value, secret), again }]. Settings asks for `ask` (its
//                 words in `copy.js`, by route) and gives the answer to `go`; the last step ends the setup,
//                 and a `go` that resolves { done: true } ends it before. A step whose words name a `secret`
//                 also asks for one, a password, given as `secret` and kept nowhere. A rejection whose kind
//                 is in `again` asks the same step again; any other starts the setup from its first step.
//   allow()       optional: asks the browser for the sites the connection reaches, from the person's press
//                 that turns it on (Sign In… or its switch), and rejects with the kind `site-refused` when
//                 the person refuses them (#974). Settings calls it first, before anything else of the press.
//
// `edit` is { key, note: { id, name, route, where }, base, change, aimed, effect }: `key` stays the same until the
// edit ends, `where` is the note's own address at the connection, `base` is the SHA-256 of the copy it was made on,
// and `change` is in the connection's own form. An edit made on a page also has `aimed`, { page, elements }:
// where its target is on the copy `base` names, the page's place from 0 and each element's number from 1,
// found by the queue just before the send (#892), and `effect`, what it does to them: the six values of a map,
// one `[dx, dy]` per element (Align and Distribute, #336), or `'removed'` (#893, #314). The page makes one change of
// its own so far, the same on every connection: a move (#898), { move: [box] }, each element's new box in page
// pixels, in the order of `aimed.elements`, which the connection writes in its own form; Align and Distribute make
// it too. The Undo or Redo of a move already sent (#314) is one more move, with
// `undoes`, the key of the edit it takes back, beside `move`. Delete, Backspace and Cut (#883) make the other:
// { remove: [box] }, each removed element's box on the copy `base` names, in the order of `aimed.elements`, with
// the effect `'removed'`; the connection removes those elements, and the Undo of one is a backup put back.
// `aimed.pictures` holds, for each of those elements that is a picture, its PNG from the copy `base` names,
// else null (#995): the tablet moves a picture only with its file.
// A resize (#1011) is { resize: [box], matrix, areas }: each element's new box, in the order of `aimed.elements`, the
// map's six values, as its effect, and for each element whether it is an area (a text box) rather than a stroke; the
// Undo of one is a backup put back.
// An insert (#264) is { insert: [{ kind, rect, png }] }, each new element's kind (a picture so far), its box and
// its PNG as base64, in the Manta's greys, on a target that names its page alone; the Undo of one is a backup put back.
// A call that cannot answer rejects with an error whose `kind` names why. `gone` is the kind every
// connection gives alike, for a note that is not there, and `signedOut` for a session that ended, so the
// person signs in again (#360; the paired tablet's 403, a pairing it forgot, #897); any other rejection is a connection out of reach or failing, never a
// missing note. The queue treats `signedOut` as an answer lost: the edit waits, and `knows` settles it.

/** The calls every connection gives. */
export const CALLS = Object.freeze(['on', 'list', 'read', 'look', 'send', 'knows', 'state', 'turn', 'forget'])

/** What a connection is for the person: set up and on, set up and turned off, or needing its steps. */
export const STATES = Object.freeze({ on: 'on', off: 'off', needs: 'needs' })

/** Why a save wrote nothing: the note changed since `base`, it is not there, or the change cannot apply. */
export const REFUSED = Object.freeze({ changed: 'changed', gone: 'gone', invalid: 'invalid' })

/**
 * Why a send wrote nothing yet, so its edit stays in the queue: the far side has no note open (#878), or it
 * saves only whole notes, and the last save of one left the note as it was (#363).
 */
export const WAITS = Object.freeze({ noNote: 'no-note-open', whole: 'whole-note' })

/** What a connection knows of an edit whose answer was lost: applied, never there, or nobody can tell. */
export const KNOWS = Object.freeze({ applied: 'applied', absent: 'absent', unknown: 'unknown' })

/** The kind of a rejection when the connection's session ended: its edits wait until the person signs in again. */
export const SIGNED_OUT = 'signedOut'

/** A call of a connection that could not answer; `kind` names why. */
export class ConnectionError extends Error {
  constructor(kind, cause) {
    super(`the connection could not answer: ${kind}`, { cause })
    this.kind = kind
  }
}

/**
 * The connections by their route, for the queue and Settings. Refuses one that lacks a call of the
 * contract, its steps or a route, and two on one route, so a connection that does not keep the contract
 * never ships.
 */
export function connected(list) {
  const byRoute = {}
  for (const connection of list) {
    const route = connection?.route
    if (typeof route !== 'string' || route === '') throw new TypeError('a connection has no route')
    const missing = CALLS.filter((call) => typeof connection[call] !== 'function')
    if (missing.length > 0) throw new TypeError(`the connection ${route} lacks ${missing.join(', ')}`)
    const { steps } = connection
    const named = Array.isArray(steps) && steps.every((step) => typeof step?.ask === 'string' && typeof step.go === 'function')
    if (!named) throw new TypeError(`the connection ${route} has no steps of its setup`)
    if (Object.hasOwn(byRoute, route)) throw new TypeError(`two connections on the route ${route}`)
    byRoute[route] = connection
  }
  return Object.freeze(byRoute)
}
