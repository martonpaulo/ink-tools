// The editor helper's request, `{ path, ops }`, for a change made on a page (`connection.js`): what the paired tablet
// sends to Device Link's helper (`paired.js`), and what the shared writer reads to write a whole note for a tablet with
// no note open (#878, `saveWhole` of queue.js, the core's `WaitingChange`). One place turns the page's change into it,
// so the two never differ. It names no connection and keeps nothing.

const BASE64_SLICE = 0x8000

/** `bytes` as base64, in slices that stay under the argument limit of `String.fromCharCode`. */
export function base64(bytes) {
  let text = ''
  for (let at = 0; at < bytes.length; at += BASE64_SLICE) text += String.fromCharCode(...bytes.subarray(at, at + BASE64_SLICE))
  return btoa(text)
}

/**
 * The editor helper's request, `{ path, ops }`, for a change: a move made on a page (#898, `connection.js`)
 * or the Undo of one (#314) places each element where the queue aimed it at its new box, by `modifyElements` at the note's path on the
 * tablet; a removal (#883) is one `deleteElements` of the elements the queue aimed; an insert (#264) is one
 * `insertElements` of its new elements on the page the queue aimed, each picture with its PNG; any other change
 * already is one. Null for one that cannot be: no aim, no path, or a box for each element it does not have.
 */
export function helperRequest(change, aimed, note) {
  if (Array.isArray(change?.insert)) {
    const { page, elements } = aimed ?? {}
    if (!Number.isInteger(page) || elements?.length !== 0 || typeof note?.where !== 'string') return null
    return { path: note.where, ops: [{ op: 'insertElements', page, elements: change.insert }] }
  }
  const boxes = change?.move ?? change?.remove
  if (!Array.isArray(boxes)) return change
  const { page, elements } = aimed ?? {}
  if (!Number.isInteger(page) || elements?.length !== boxes.length || typeof note?.where !== 'string') return null
  if (change.remove) return { path: note.where, ops: [{ op: 'deleteElements', page, nums: [...elements].sort((one, other) => one - other) }] }
  // A picture moves only with its file (#326): its PNG from the reader's copy goes in the operation as base64.
  const { pictures } = aimed
  return {
    path: note.where,
    ops: elements.map((num, at) => ({
      op: 'modifyElements', page, num, rect: change.move[at], ...(pictures?.[at] && { png: base64(pictures[at]) }),
    })),
  }
}
