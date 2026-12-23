// Where waiting edits go, by the route of their note (#971). No connection exists yet: Supernote Cloud,
// the cable and the plugin over Wi-Fi each add theirs here (#363, #918, #493, #972), so every edit waits.
//
// A destination is the smallest thing the queue (queue.js) needs:
//
//   send(edit)  resolves { applied: true }, or { refused: reason } when the note changed since `base`
//               or the edit cannot apply; a rejection is an answer lost, never a refusal.
//   knows(edit) resolves 'applied', 'absent' or 'unknown', for an edit whose answer was lost: the
//               destination's own ledger of keys, then the note's bytes (#888).
//
//   edit is { key, note: { id, name, route }, base, change }: `key` stays the same until the edit ends.

/** @type {Record<string, { send(edit: object): Promise<object>, knows(edit: object): Promise<string> }>} */
export const destinations = {}
