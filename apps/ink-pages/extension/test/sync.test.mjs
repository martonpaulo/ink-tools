// The status line's state and words (#448), in Node with no browser:
//   node --test extension/test/sync.test.mjs
// The events kept in the database, and the line in the page, are in storage.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { COPY } from '../copy.js'
import { EVENTS, SYNC, syncState } from '../sync.js'

const edit = (state, reason = null, more = {}) => ({ key: crypto.randomUUID(), state, reason, ...more })
const event = (kind) => ({ note: 'n', route: 'tablet', kind, reason: null, at: Date.UTC(2026, 11, 24, 9, 30) })

test('Synced only once the connection said it applied the last edit, never before', () => {
  assert.equal(syncState([], []), null, 'a note with no edit and no send shows no line')
  assert.equal(syncState([], [event(EVENTS.sent)]).is, SYNC.synced)
  // An edit that left but has no answer yet is Sending, never Synced.
  assert.equal(syncState([edit('sending')], [event(EVENTS.sent)]).is, SYNC.sending)
  // The newest event first: a send applied before a loss is no proof of the last change.
  assert.equal(syncState([], [event(EVENTS.lost), event(EVENTS.sent)]), null)
})

test('each state counts the edits not yet applied, and Cannot Sync names the edit that stopped', () => {
  assert.deepEqual(syncState([edit('sending'), edit('waiting')], []), { is: SYNC.sending, count: 2, edit: null })
  assert.deepEqual(syncState([edit('waiting'), edit('waiting'), edit('waiting')], []), { is: SYNC.waiting, count: 3, edit: null })
  // An answer lost waits for the next round: the edit is no longer on its way.
  assert.equal(syncState([edit('sending', null, { lost: 1 })], []).is, SYNC.waiting)
  for (const stopped of [edit('refused', 'changed'), edit('unknown', 'unknown'), edit('sending', 'signedOut', { lost: 1 })]) {
    const state = syncState([edit('waiting'), stopped], [])
    assert.equal(state.is, SYNC.cannot, stopped.state)
    assert.equal(state.edit, stopped)
  }
})

test('each state has its word, and a screen reader hears Cannot Sync with its sentence and action', () => {
  assert.equal(COPY.sync({ is: SYNC.synced, count: 0 }), 'Synced')
  assert.equal(COPY.sync({ is: SYNC.sending, count: 2 }), 'Sending 2 Edits')
  assert.equal(COPY.sync({ is: SYNC.waiting, count: 1 }), '1 Edit Waiting')
  assert.equal(COPY.sync({ is: SYNC.waiting, count: 3 }), '3 Edits Waiting')
  assert.equal(COPY.sync({ is: SYNC.cannot, count: 1 }), 'Cannot Sync')
  const stopped = edit('refused', 'changed')
  const failure = COPY.editFailure(stopped, { name: 'Plan.note', route: 'tablet' })
  assert.equal(COPY.syncSaid({ is: SYNC.cannot, count: 1 }, 'tablet', failure), `Cannot sync. ${failure}`)
  assert.match(failure, /kept both copies/)
  for (const is of Object.values(SYNC)) assert.ok(COPY.syncSaid({ is, count: 2 }, 'tablet', failure), is)
})

test('every event has its words, with its place', () => {
  for (const kind of Object.values(EVENTS)) assert.match(COPY.syncEvent(event(kind)), /tablet/, kind)
  assert.equal(COPY.syncEvent(event(EVENTS.sent)), 'Reached the tablet')
})
