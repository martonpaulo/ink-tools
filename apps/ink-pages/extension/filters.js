// The library's filters (#333): a keyword in the name, Starred, and a date, over the facts each place
// gives of its notes. No note byte is read. The words of the dates are in docs/design/ink-pages.md.
import { fold } from './search.js'

/** The date filters, in the order the menu shows them. */
export const DATES = Object.freeze(['any', 'today', 'week', 'month', 'range'])
/** How many days, today included, each date filter keeps. */
const DAYS = { today: 1, week: 7, month: 30 }

/** No filter: every note stays. */
export const NO_FILTER = Object.freeze({ keyword: '', starred: false, date: 'any', from: '', to: '' })

/** The start of the day `days` days after the day of `time`, in this computer's time zone. */
function dayStart(time, days = 0) {
  const date = new Date(time)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime()
}

/** `2026-12-24`, the value of a date field, as the start of that day here; null when it is empty or wrong. */
function dayOf(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value ?? '')
  if (!match) return null
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 ? date.getTime() : null
}

/**
 * The times a date filter keeps, `[start, end)` in ms, or null for every time. A range keeps whole days,
 * both ends included; an end left empty is open, and two ends in the wrong order are read the other way.
 */
export function window({ date, from, to }, now = Date.now()) {
  if (date === 'range') {
    let [start, end] = [dayOf(from), dayOf(to)]
    if (start === null && end === null) return null
    if (start !== null && end !== null && end < start) [start, end] = [end, start]
    return [start ?? -Infinity, end === null ? Infinity : dayStart(end, 1)]
  }
  const days = DAYS[date]
  return days ? [dayStart(now, 1 - days), dayStart(now, 1)] : null
}

/** Whether a filter keeps anything out. */
export const active = (filter) => filter.keyword.trim() !== '' || filter.starred || window(filter) !== null

/**
 * The notes of one place that `filter` keeps, in their order, and what the place lacks for it: `lacks`
 * names `starred` or `date` when the filter asks for it and the place gave no star or no date of its
 * notes (`gives`), so the list says so instead of looking empty. A note needs `name`, and `starred` and
 * `opened` where the place gives them.
 */
export function apply(notes, filter, gives = { starred: true, date: true }, now = Date.now()) {
  const words = fold(filter.keyword).split(/\s+/u).filter(Boolean)
  const times = window(filter, now)
  const lacks = [filter.starred && !gives.starred && 'starred', times && !gives.date && 'date'].filter(Boolean)
  if (lacks.length > 0) return { kept: [], total: notes.length, lacks }
  const kept = notes.filter(({ name, starred, opened }) => {
    const folded = fold(name)
    if (!words.every((word) => folded.includes(word))) return false
    if (filter.starred && !starred) return false
    return !times || (opened >= times[0] && opened < times[1])
  })
  return { kept, total: notes.length, lacks }
}
