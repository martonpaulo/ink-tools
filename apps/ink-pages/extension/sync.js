// Whether the last change of a note reached its connection, and its recent sends (#448). The queue
// (`queue.js`) records each outcome of a send here, in the same transaction that changes the edit, so the
// list survives a closed page and a stopped worker. An event holds the note's id, its route, the outcome,
// its reason and its time, and a sent edit's the time of each step of its send (#530): never a name, a word, a
// stroke or a byte of the note.
//
// The page reads a note's state from its edits in the queue and its events: Synced only once the
// connection itself said the edit was applied (`send` gave `applied`, or `knows` answered `applied`),
// never because a request left (#891). Every change is announced on one BroadcastChannel, so an open page
// shows it with no timer.
import { SIGNED_OUT, WAITS } from './connection.js'
import { logStep } from './log.js'
import { answer, transaction } from './store.js'

/** Why an edit waits and is never sent: its note may be written only as a copy (#923), the queue's reason. */
export const COPY_ONLY = 'copyOnly'
/** The reasons a waiting edit gives for why it waits, which the status line says. */
const WAITING_WHY = [...Object.values(WAITS), COPY_ONLY]

/** What happened to one send: applied by the connection, refused, nobody can tell, or no answer. */
export const EVENTS = Object.freeze({ sent: 'sent', refused: 'refused', unknown: 'unknown', lost: 'lost' })
/** The four states of a note with a connection. */
export const SYNC = Object.freeze({ synced: 'synced', sending: 'sending', waiting: 'waiting', cannot: 'cannot' })
/** How many events a note keeps, the newest. */
export const MOST_EVENTS = 10
/** The channel the queue announces on and the page listens to. */
export const CHANNEL = 'ink-pages-sync'

/**
 * The steps of one send that an applied edit's event keeps, in whole milliseconds (#530): `waited` from its
 * keeping to its turn, `renew` reading back the copy the edit before it left, `aim` the reader, `backup` the
 * step that marks it being sent, `send` the connection's round trip, and `total` from its keeping to the answer.
 */
export const STEPS = Object.freeze(['waited', 'renew', 'aim', 'backup', 'send', 'total'])

/** Of `steps`, only the names of STEPS with a whole number of 0 or more, so an event holds no other value; null when none is left. */
export function stepTimes(steps) {
  const kept = Object.fromEntries(STEPS.filter((name) => Number.isInteger(steps?.[name]) && steps[name] >= 0).map((name) => [name, steps[name]]))
  return Object.keys(kept).length > 0 ? kept : null
}

/**
 * Inside a transaction over `events`: adds one event of the note `note` through `route`, with the times of a
 * sent edit's `steps` (`stepTimes`), then removes that note's oldest past MOST_EVENTS.
 */
export async function record({ events }, { note, route, kind, reason = null, steps = null }, now = Date.now()) {
  if (!Object.values(EVENTS).includes(kind)) throw new TypeError(`no such event: ${kind}`)
  const times = kind === EVENTS.sent ? stepTimes(steps) : null
  await answer(events.add({ note, route, kind, reason, at: now, ...(times && { steps: times }) }))
  // Detailed Logs (#767) keep the same facts but the note's id, in a transaction of their own, not awaited here.
  logStep('send', { kind, route, reason, ...times })
  // The keys of one note come in the order they were added.
  const keys = await answer(events.index('note').getAllKeys(note))
  for (const key of keys.slice(0, -MOST_EVENTS)) await answer(events.delete(key))
}

/**
 * What the status line of one kept note reads, in one transaction: `route`, its connection, its `edits` in
 * the queue, oldest first, its `events`, newest first, and `downloaded`, the keys of the edits its last
 * downloaded copy held (#683). Null for a note no longer kept.
 */
export const syncOf = (id) => transaction(['notes', 'edits', 'events'], 'readonly', async ({ notes, edits, events }) => {
  const note = await answer(notes.get(id))
  if (!note) return null
  return {
    route: note.route,
    downloaded: note.downloaded ?? [],
    edits: await answer(edits.index('note').getAll(id)),
    events: (await answer(events.index('note').getAll(id))).toReversed(),
  }
})

/** Tells every open page that the queue changed; one with no channel, in a test, hears nothing. */
export function announce() {
  if (typeof BroadcastChannel !== 'function') return
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage('changed')
  channel.close()
}

/**
 * The state of a note from its edits in the queue and its events, newest first: `{ is, count, edit }`, `is`
 * one of SYNC, `count` its edits not yet applied and `edit`, for Cannot Sync, the one that stopped, and
 * for Waiting, the one that says why it waits: for an open note there (#878), or because its note is written
 * only as a copy (#923). Null for a note with no edit and no send,
 * such as one only on this computer.
 * shortcut: an edit sent again after `knows` answered `absent` reads Waiting until its answer, as its earlier
 * loss is still marked; mark a new attempt on the edit if that wait is ever long.
 */
export function syncState(edits, events) {
  const stopped = edits.find(({ state, reason }) => state === 'refused' || state === 'unknown' || reason === SIGNED_OUT)
  if (stopped) return { is: SYNC.cannot, count: edits.length, edit: stopped }
  if (edits.some(({ state, lost }) => state === 'sending' && !lost)) return { is: SYNC.sending, count: edits.length, edit: null }
  if (edits.length > 0) return { is: SYNC.waiting, count: edits.length, edit: edits.find(({ reason }) => WAITING_WHY.includes(reason)) ?? null }
  return events[0]?.kind === EVENTS.sent ? { is: SYNC.synced, count: 0, edit: null } : null
}

/**
 * Whether a note only on this computer has its edits in a downloaded file (#683): no connection takes them, so
 * Download a Copy is the one way they leave, and `downloaded`, the keys of the edits its last copy held, is kept
 * on the note's record. True only while every edit that still counts is in that copy, and no other one.
 */
export function downloadedAll(keys, downloaded) {
  const held = new Set(Array.isArray(downloaded) ? downloaded : [])
  return keys.length === held.size && keys.every((key) => held.has(key))
}

/**
 * The status line of a note only on this computer (#683), from its edits and the keys its last downloaded copy
 * held: Waiting while an edit is in no downloaded file, else Synced, both with `download`, so the words say
 * «not downloaded» and «downloaded». A refused edit will not happen and counts nowhere. Null with no edit.
 */
export function downloadState(edits, downloaded) {
  const own = edits.filter(({ state }) => state !== 'refused')
  if (own.length === 0) return null
  const all = downloadedAll(own.map(({ key }) => key), downloaded)
  return { is: all ? SYNC.synced : SYNC.waiting, count: own.length, edit: null, download: true }
}
