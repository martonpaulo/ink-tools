// The library's filters (#333), in Node with no browser: a keyword in the name, Starred, the dates, and a
// place that gave no star or no date of its notes.
//   node --test extension/test/filters.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { active, apply, NO_FILTER, window } from '../filters.js'

/** Noon of 2026-12-24 here, so that every day below is a whole day in this computer's time zone. */
const NOW = new Date(2026, 11, 24, 12).getTime()
const at = (day, hour = 9) => new Date(2026, 11, day, hour).getTime()
const NOTES = [
  { id: 'a', name: 'Café plans.note', starred: true, opened: at(24, 0) },
  { id: 'b', name: 'Meeting notes.note', starred: false, opened: at(23) },
  { id: 'c', name: 'Plans for spring.note', starred: false, opened: at(18) },
  { id: 'd', name: 'Old sketch.note', starred: true, opened: at(1) },
  { id: 'e', name: 'Archive.note', starred: false, opened: new Date(2026, 9, 1).getTime() },
]
const ids = (filter, gives) => apply(NOTES, { ...NO_FILTER, ...filter }, gives, NOW).kept.map(({ id }) => id)

test('no filter keeps every note, in its order, and is not active', () => {
  assert.deepEqual(ids({}), ['a', 'b', 'c', 'd', 'e'])
  assert.equal(active(NO_FILTER), false)
  assert.equal(apply(NOTES, NO_FILTER, undefined, NOW).total, 5)
})

test('a keyword keeps the names that hold every word, case and accents folded', () => {
  assert.deepEqual(ids({ keyword: 'plans' }), ['a', 'c'])
  assert.deepEqual(ids({ keyword: 'CAFE' }), ['a'])
  assert.deepEqual(ids({ keyword: 'plans spring' }), ['c'])
  assert.deepEqual(ids({ keyword: '  ' }), ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(ids({ keyword: 'nothing here' }), [])
})

test('Starred keeps the starred notes', () => {
  assert.deepEqual(ids({ starred: true }), ['a', 'd'])
  assert.deepEqual(ids({ starred: true, keyword: 'sketch' }), ['d'])
})

test('Today, 7 days and 30 days count whole days back from today, today included', () => {
  assert.deepEqual(ids({ date: 'today' }), ['a'])
  assert.deepEqual(ids({ date: 'week' }), ['a', 'b', 'c'])
  assert.deepEqual(ids({ date: 'month' }), ['a', 'b', 'c', 'd'])
  // The 18th is the seventh day back; the 17th is out.
  const [start] = window({ ...NO_FILTER, date: 'week' }, NOW)
  assert.equal(start, new Date(2026, 11, 18).getTime())
})

test('a range keeps whole days, both ends included, in either order, an empty end open', () => {
  assert.deepEqual(ids({ date: 'range', from: '2026-12-18', to: '2026-12-23' }), ['b', 'c'])
  assert.deepEqual(ids({ date: 'range', from: '2026-12-23', to: '2026-12-18' }), ['b', 'c'])
  assert.deepEqual(ids({ date: 'range', from: '2026-12-18' }), ['a', 'b', 'c'])
  assert.deepEqual(ids({ date: 'range', to: '2026-12-01' }), ['d', 'e'])
  // No day chosen yet, or a day that does not exist: every note stays.
  assert.deepEqual(ids({ date: 'range' }), ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(ids({ date: 'range', from: '2026-02-30' }), ['a', 'b', 'c', 'd', 'e'])
  assert.equal(active({ ...NO_FILTER, date: 'range' }), false)
})

test('a place that gave no star or no date says what it lacks, and keeps none, instead of looking empty', () => {
  const names = { starred: false, date: false }
  assert.deepEqual(ids({ keyword: 'plans' }, names), ['a', 'c'])
  assert.deepEqual(apply(NOTES, { ...NO_FILTER, starred: true }, names, NOW).lacks, ['starred'])
  assert.deepEqual(apply(NOTES, { ...NO_FILTER, starred: true, date: 'today' }, names, NOW).lacks, ['starred', 'date'])
  const lacking = apply(NOTES, { ...NO_FILTER, date: 'week' }, { starred: true, date: false }, NOW)
  assert.deepEqual([lacking.kept, lacking.total, lacking.lacks], [[], 5, ['date']])
})
