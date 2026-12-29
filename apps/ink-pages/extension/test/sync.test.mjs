// The status line's state and words (#448), in Node with no browser:
//   node --test extension/test/sync.test.mjs
// The events kept in the database, and the line in the page, are in storage.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { WAITS } from '../connection.js'
import { COPY } from '../copy.js'
import { COPY_ONLY, downloadedAll, downloadState, EVENTS, STEPS, stepTimes, SYNC, syncState } from '../sync.js'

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

test('an edit that waits for an open note is shown as waiting, never stopped, with its sentence (#878)', () => {
  const waits = edit('waiting', WAITS.noNote)
  const state = syncState([waits, edit('waiting')], [])
  assert.deepEqual(state, { is: SYNC.waiting, count: 2, edit: waits })
  const failure = COPY.editFailure(waits, { name: 'Plan.note', route: 'tablet' })
  assert.match(failure, /^No note is open on the tablet/)
  assert.equal(COPY.syncSaid(state, 'tablet', failure), `2 edits waiting for the tablet. ${failure}`)
  assert.equal(COPY.syncSaid({ is: SYNC.waiting, count: 2 }, 'tablet', ''), '2 edits waiting for the tablet.')
  // Sent again, it is on its way; one that stopped still comes first.
  assert.equal(syncState([edit('sending')], []).is, SYNC.sending)
  assert.equal(syncState([waits, edit('refused', 'changed')], []).is, SYNC.cannot)
})

test('an edit of a note written only as a copy is shown as waiting, with the sentence that names the copy (#923)', () => {
  const waits = edit('waiting', COPY_ONLY)
  const state = syncState([edit('waiting'), waits], [])
  assert.deepEqual(state, { is: SYNC.waiting, count: 2, edit: waits })
  const failure = COPY.editFailure(waits, { name: 'Plan.note', route: 'tablet' })
  assert.match(failure, /only into a copy/)
  assert.match(failure, /Download a Copy/)
  assert.match(failure, /“Plan copy\.note”/)
  assert.equal(COPY.copyOnly('Plan.note'), failure, 'the page says the same when the note opens')
})

test('every event has its words, with its place', () => {
  for (const kind of Object.values(EVENTS)) assert.match(COPY.syncEvent(event(kind)), /tablet/, kind)
  assert.equal(COPY.syncEvent(event(EVENTS.sent)), 'Reached the tablet')
})

test('a note of this computer reads Not Downloaded until a downloaded copy holds every edit, and no other (#683)', () => {
  const [one, two] = [edit('waiting'), edit('waiting')]
  assert.equal(downloadState([], []), null, 'a note with no edit shows no line')
  assert.deepEqual(downloadState([one, two], []), { is: SYNC.waiting, count: 2, edit: null, download: true })
  assert.equal(downloadState([one, two], [one.key]).is, SYNC.waiting, 'one edit is in no file')
  assert.equal(downloadState([one, two], [two.key, one.key]).is, SYNC.synced)
  // An edit taken back after the download: the copy holds an edit the note no longer has.
  assert.equal(downloadState([one], [one.key, two.key]).is, SYNC.waiting)
  // A refused edit will not happen, so it counts nowhere.
  assert.equal(downloadState([one, edit('refused', 'changed')], [one.key]).is, SYNC.synced)
  assert.equal(downloadedAll([], undefined), true)
  assert.equal(COPY.sync(downloadState([one, two], [])), 'Not Downloaded')
  assert.equal(COPY.sync(downloadState([one], [one.key])), 'Downloaded')
  assert.match(COPY.syncSaid(downloadState([one, two], []), 'computer', ''), /^2 edits not downloaded yet\. Download a Copy/)
  assert.match(COPY.syncSaid(downloadState([one], [one.key]), 'computer', ''), /^Downloaded/)
})

test('the library row of a note of this computer says whether its edits are downloaded (#683)', () => {
  const row = { size: 1024, opened: Date.UTC(2026, 11, 24, 9, 30), edits: 2, signIn: false, route: 'computer' }
  assert.match(COPY.kept({ ...row, notDownloaded: true }), /^2 edits not downloaded · /)
  assert.match(COPY.kept({ ...row, notDownloaded: false }), / · 2 edits downloaded$/)
  assert.doesNotMatch(COPY.kept({ ...row, notDownloaded: true }), /waiting/)
  assert.match(COPY.kept({ ...row, route: 'tablet' }), / · 2 edits waiting$/)
})

test('a send keeps only the times of its steps, as whole milliseconds, never another value (#530)', () => {
  const all = Object.fromEntries(STEPS.map((name, at) => [name, at * 100]))
  assert.deepEqual(stepTimes(all), all)
  assert.deepEqual(stepTimes({ send: 812, total: 1500.5, aim: -3, renew: '40', note: 'Garden.note', words: 7 }), { send: 812 })
  assert.equal(stepTimes({ note: 'Garden.note' }), null)
  assert.equal(stepTimes(null), null)
  assert.equal(stepTimes(undefined), null)
})
