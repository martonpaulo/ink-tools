// Which whole-note backups leave (#890): pure, so that Node tests it at the real limits. The store is
// library.js; this file only chooses.

const MB = 1024 * 1024

/** The limits of #890 (owner, 2026-12-15): 500 MB for every whole-note backup together, and 10 per note. */
export const LIMITS = { total: 500 * MB, perNote: 10 }

/**
 * The ids of the backups to remove, of `backups` (`{ id, note, made, size }`). A backup in `held`, named
 * by an open history, a waiting edit or a revert, never leaves. Past the 10 newest of a note the others
 * leave; then, while the total is over its limit, the oldest leave first, but each note keeps its newest.
 */
export function toRemove(backups, held = new Set(), limits = LIMITS) {
  const newestFirst = [...backups].sort((one, other) => other.made - one.made || (one.id < other.id ? 1 : -1))
  const leaving = new Set()
  const seen = new Map()
  for (const backup of newestFirst) {
    const count = (seen.get(backup.note) ?? 0) + 1
    seen.set(backup.note, count)
    if (count > limits.perNote && !held.has(backup.id)) leaving.add(backup.id)
  }
  const newestOfNote = new Set()
  const notes = new Set()
  for (const { id, note } of newestFirst) {
    if (notes.has(note)) continue
    notes.add(note)
    newestOfNote.add(id)
  }
  let total = backups.filter(({ id }) => !leaving.has(id)).reduce((sum, { size }) => sum + size, 0)
  for (const backup of newestFirst.toReversed()) {
    if (total <= limits.total) break
    if (leaving.has(backup.id) || held.has(backup.id) || newestOfNote.has(backup.id)) continue
    leaving.add(backup.id)
    total -= backup.size
  }
  return leaving
}
