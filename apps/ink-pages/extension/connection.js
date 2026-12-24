// The one contract of every connection of Ink Pages (#903): how a note is listed, read, asked whether it
// changed, saved and refused, the same over every way to the tablet. Each connection is a file of its own
// and one line of `destinations.js`, and nothing else names it: one that is missing or turned off leaves
// the rest of the extension working. `test/contract.mjs` runs the same cases on every connection.
//
// The paired tablet over Wi-Fi is `paired.js` (#972; its list of notes comes with #493). Supernote Cloud
// (#363) and the cable (#918) each add a file that gives this contract, and their line in `destinations.js`.
//
// A connection is an object with `route`, the name a note opened through it keeps (`library.js`), and:
//
//   on()          resolves whether the person turned it on, a tablet paired for one. The queue sends
//                 nothing through one that is off, and its edits wait.
//   list()        resolves [{ where, name }], the notes it holds; `where` is its own address of a note.
//   read(where)   resolves { bytes, hash }: the whole note and its SHA-256 in lowercase hex.
//   look(where)   resolves the note's SHA-256 now, so a caller asks whether it changed since it was read.
//   send(edit)    saves one edit: resolves { applied: true }, or { refused } with one of REFUSED when it
//                 wrote nothing, and `reason`, a sentence, when the edit is over a limit (#894). A
//                 rejection is an answer lost, never a refusal (#888).
//   knows(edit)   resolves one of KNOWS, for an edit whose answer was lost: its own ledger of keys, then
//                 the note. A rejection says it cannot be asked now, and the edit stays in doubt.
//
// `edit` is { key, note: { id, name, route }, base, change, aimed }: `key` stays the same until the edit
// ends, `base` is the SHA-256 of the copy it was made on, and `change` is in the connection's own form. An
// edit made on a page also has `aimed`, { page, elements }: where its target is on the copy `base` names, the
// page's place from 0 and each element's number from 1, found by the queue just before the send (#892).
// A call that cannot answer rejects with an error whose `kind` names why. `gone` is the kind every
// connection gives alike, for a note that is not there; any other rejection is a connection out of reach
// or failing, never a missing note.

/** The calls every connection gives. */
export const CALLS = Object.freeze(['on', 'list', 'read', 'look', 'send', 'knows'])

/** Why a save wrote nothing: the note changed since `base`, it is not there, or the change cannot apply. */
export const REFUSED = Object.freeze({ changed: 'changed', gone: 'gone', invalid: 'invalid' })

/** What a connection knows of an edit whose answer was lost: applied, never there, or nobody can tell. */
export const KNOWS = Object.freeze({ applied: 'applied', absent: 'absent', unknown: 'unknown' })

/** A call of a connection that could not answer; `kind` names why. */
export class ConnectionError extends Error {
  constructor(kind, cause) {
    super(`the connection could not answer: ${kind}`, { cause })
    this.kind = kind
  }
}

/**
 * The connections by their route, for the queue. Refuses one that lacks a call of the contract or a route,
 * and two on one route, so a connection that does not keep the contract never ships.
 */
export function connected(list) {
  const byRoute = {}
  for (const connection of list) {
    const route = connection?.route
    if (typeof route !== 'string' || route === '') throw new TypeError('a connection has no route')
    const missing = CALLS.filter((call) => typeof connection[call] !== 'function')
    if (missing.length > 0) throw new TypeError(`the connection ${route} lacks ${missing.join(', ')}`)
    if (Object.hasOwn(byRoute, route)) throw new TypeError(`two connections on the route ${route}`)
    byRoute[route] = connection
  }
  return Object.freeze(byRoute)
}
