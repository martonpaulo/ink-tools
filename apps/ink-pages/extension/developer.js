// Developer Tools (#767), as every Ink Tools plugin has them (docs/architecture.md, Developer Tools): one switch,
// off at first, shows a section with Detailed Logs, Export Logs and Note Structure. This module owns the choice,
// one record of the store `settings`, and the lines kept for Export Logs, the store `logs`. While the switch is
// off nothing is kept, and turning it off removes what was kept. Detailed Logs stop by themselves: the choice
// keeps the time they end, and every read compares it with the clock, so nothing runs to stop them.
// A kept line is what `log.js` writes, with no name, text or key of a note (#908).
//   node --test extension/test/developer.test.mjs
import { answer, transaction } from './store.js'

const DEVELOPER = 'developerTools'
/** The hours Detailed Logs stay on after the press: one day. */
const DETAILED_HOURS = 24
const HOUR = 3_600_000
/** How long Detailed Logs stay on after the press, in ms. */
export const DETAILED_FOR = DETAILED_HOURS * HOUR
/** The most lines kept, the oldest removed first: as many as a plugin's run log keeps. */
export const LOG_MAX_LINES = 2000
const TWO = 2

/** The choice as Settings shows it: `{ show, detailed, until }`, Detailed Logs on only before `until`. */
export function choiceOf(record, now = Date.now()) {
  const show = record?.show === true
  const until = show && Number.isFinite(record?.detailedUntil) && record.detailedUntil > now ? record.detailedUntil : null
  return { show, detailed: until !== null, until }
}

/** The person's choice of Developer Tools; off where there is no database, as in Node. */
export async function developerTools(now = Date.now()) {
  if (typeof indexedDB === 'undefined') return choiceOf(null, now)
  return choiceOf(await transaction(['settings'], 'readonly', ({ settings }) => answer(settings.get(DEVELOPER))), now)
}

/** Shows or hides Developer Tools. Hiding them turns Detailed Logs off and removes every kept line. */
export const showDeveloperTools = (show) => transaction(['settings', 'logs'], 'readwrite', async ({ settings, logs }) => {
  await answer(settings.put({ name: DEVELOPER, show, detailedUntil: null }))
  if (!show) await answer(logs.clear())
})

/** Turns Detailed Logs on for one day after `now`, or off; only while Developer Tools are shown. */
export const turnDetailedLogs = (on, now = Date.now()) => transaction(['settings'], 'readwrite', async ({ settings }) => {
  if (!choiceOf(await answer(settings.get(DEVELOPER)), now).show) return
  await answer(settings.put({ name: DEVELOPER, show: true, detailedUntil: on ? now + DETAILED_FOR : null }))
})

/**
 * Keeps `lines` for Export Logs while Developer Tools are shown, and a detailed line only while Detailed Logs
 * are on; then removes the oldest past LOG_MAX_LINES. Off, it reads the choice and keeps nothing. The choice is
 * read in the transaction that adds the lines, so turning the tools off meanwhile never leaves a line kept.
 */
export async function keepLines(lines, { detailed = false, now = Date.now() } = {}) {
  if (typeof indexedDB === 'undefined' || lines.length === 0) return
  await transaction(['settings', 'logs'], 'readwrite', async ({ settings, logs }) => {
    const choice = choiceOf(await answer(settings.get(DEVELOPER)), now)
    if (!choice.show || (detailed && !choice.detailed)) return
    for (const line of lines) await answer(logs.add({ at: now, line }))
    const count = await answer(logs.count())
    if (count <= LOG_MAX_LINES) return
    const oldest = await answer(logs.getAllKeys(null, count - LOG_MAX_LINES))
    await answer(logs.delete(IDBKeyRange.bound(oldest[0], oldest.at(-1))))
  })
}

/** The kept lines, oldest first: `[{ at, line }]`. */
export const keptLines = () => transaction(['logs'], 'readonly', ({ logs }) => answer(logs.getAll()))

const pad = (value) => String(value).padStart(TWO, '0')
const stamp = (at) => {
  const date = new Date(at)
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

/** The file's name, as the plugins name theirs: `ink-pages-logs-<yyyymmdd-hhmmss>.txt`, in this computer's time. */
export const exportName = (now = Date.now()) => `ink-pages-logs-${stamp(now)}.txt`

/**
 * The text of Export Logs: the version, the browser and the system, then each kept line with its time. It adds
 * nothing of a note: the lines were written with none (`log.js`).
 */
export function exportText({ version, browser, system }, kept, now = Date.now()) {
  const time = (at) => new Date(at).toISOString()
  return [
    `Ink Pages ${version}`, `${browser} on ${system}`, `Exported ${time(now)}`, `${kept.length} lines`, '',
    ...kept.map(({ at, line }) => `${time(at)} ${line.replaceAll('\n', '\n  ')}`), '',
  ].join('\n')
}
