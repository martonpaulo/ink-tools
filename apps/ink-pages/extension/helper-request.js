// The editor helper's request, `{ path, ops }`, for a change made on a page (`connection.js`): what the paired tablet
// sends to Device Link's helper (`paired.js`), and what the shared writer reads to write a whole note for a tablet with
// no note open (#878, `saveWhole` of queue.js, the core's `WaitingChange`). One place turns the page's change into it,
// so the two never differ. It names no connection and keeps nothing.

import { EDIT_LIMITS } from './edit-limits.js'

const BASE64_SLICE = 0x8000
/** How many values a map has: a, b, c, d, tx, ty, in the helper's order (`PageMatrix.values`). */
export const MAP_VALUES = 6

/** `bytes` as base64, in slices that stay under the argument limit of `String.fromCharCode`. */
export function base64(bytes) {
  let text = ''
  for (let at = 0; at < bytes.length; at += BASE64_SLICE) text += String.fromCharCode(...bytes.subarray(at, at + BASE64_SLICE))
  return btoa(text)
}

/**
 * The editor helper's request, `{ path, ops }`, for a change: a move made on a page (#898, `connection.js`)
 * or the Undo of one (#314) places each element where the queue aimed it at its new box, by `modifyElements` at the note's path on the
 * tablet; a removal (#883) is one `deleteElements` of the elements the queue aimed; an insert (#264, #327) is
 * `insertElements` of its new elements on the page the queue aimed, as many as one operation takes each, each picture
 * with its PNG, after one `deleteElements` of the elements it replaces for a Convert to Text (#342); a resize (#1011) is
 * `resizeRequest`'s; any other change
 * already is one. Null for one that cannot be: no aim, no path, or a box for each element it does not have.
 */
export function helperRequest(change, aimed, note) {
  if (Array.isArray(change?.insert)) {
    const { page, elements } = aimed ?? {}
    // Convert to Text that replaces the ink (#342) also names the elements it removes, first.
    const removed = Array.isArray(change.remove) ? change.remove.length : 0
    if (!Number.isInteger(page) || elements?.length !== removed || typeof note?.where !== 'string') return null
    const nums = [...elements].sort((one, other) => one - other)
    return {
      path: note.where,
      ops: [
        ...inCalls(nums).map((part) => ({ op: 'deleteElements', page, nums: part })),
        ...inCalls(change.insert).map((part) => ({ op: 'insertElements', page, elements: part })),
      ],
    }
  }
  const boxes = change?.move ?? change?.remove ?? change?.resize
  if (!Array.isArray(boxes)) return change
  const { page, elements } = aimed ?? {}
  if (!Number.isInteger(page) || elements?.length !== boxes.length || typeof note?.where !== 'string') return null
  if (change.resize) return resizeRequest(change, page, elements, note.where)
  if (change.remove) {
    const nums = [...elements].sort((one, other) => one - other)
    return { path: note.where, ops: inCalls(nums).map((part) => ({ op: 'deleteElements', page, nums: part })) }
  }
  // A picture moves only with its file (#326): its PNG from the reader's copy goes in the operation as base64.
  const { pictures } = aimed
  return {
    path: note.where,
    ops: elements.map((num, at) => ({
      op: 'modifyElements', page, num, rect: change.move[at], ...(pictures?.[at] && { png: base64(pictures[at]) }),
    })),
  }
}

/**
 * A resize (#1011), `{ resize: [box], matrix, areas }`, as the core's `ElementTransform.targets` orders it: one
 * `transformElements` of the strokes by the map, which the helper applies to their points, outline and box, then
 * one `modifyElements` with its new box for each text box, highest number first. Null for one that names a matrix
 * that is not six numbers, or an area for each element it does not have. A picture never comes here: the page
 * refuses its resize, as the core asks a new file for it (`TransformRefusal.pictureWithoutFile`).
 */
function resizeRequest({ resize, matrix, areas }, page, elements, path) {
  if (!Array.isArray(matrix) || matrix.length !== MAP_VALUES || !matrix.every(Number.isFinite)) return null
  if (!Array.isArray(areas) || areas.length !== elements.length) return null
  const strokes = elements.filter((_, at) => !areas[at]).sort((one, other) => one - other)
  const boxes = elements.map((num, at) => ({ num, rect: resize[at] })).filter((_, at) => areas[at])
    .sort((one, other) => other.num - one.num)
  return {
    path,
    ops: [
      ...inCalls(strokes).map((nums) => ({ op: 'transformElements', page, nums, matrix })),
      ...boxes.map(({ num, rect }) => ({ op: 'modifyElements', page, num, rect })),
    ],
  }
}

/**
 * `nums`, or the elements of an insert, in runs of at most the numbers one helper operation takes (`EDIT_LIMITS.elements`), in order, as the core's
 * `ElementTransform.targets` splits them (`numbersPerCall`), so a large selection is not refused for its size alone.
 */
function inCalls(nums) {
  const most = EDIT_LIMITS.elements.most
  const parts = []
  for (let at = 0; at < nums.length; at += most) parts.push(nums.slice(at, at + most))
  return parts
}
