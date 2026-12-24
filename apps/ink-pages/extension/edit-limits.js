// Written by scripts/registry.py from registry/edit-requests.json (#894); never edit it by hand.
/** The most one edit request to the tablet's helper holds, and the sentence of its refusal. */
export const EDIT_LIMITS = {
  operations: {most: 64, sentence: "This edit has {count} changes; the tablet takes at most {most} in one request."},
  elements: {most: 64, sentence: "Change {operation} names {count} elements; the tablet takes at most {most} in one change."},
  text: {most: 500, sentence: "A text in change {operation} has {count} characters; the tablet takes at most {most}."},
  keyword: {most: 100, sentence: "The keyword in change {operation} has {count} characters; the tablet takes at most {most}."},
}
