// The shell contract (#997): all that the page asks of the way a person opens it. The page and its modules
// call `shell`, never the extension's own interface; one adapter in `shells/` gives the contract and
// `page.html` loads it before `page.js`. The extension is the one published adapter (`shells/extension/`);
// `shells/plain/` opens a note with no extension, for tests only. `scripts/boundaries.py` fails on a call of
// the extension's interface outside `shells/extension/`.
//
// An adapter is `{ name, offers, keep(edit), send() }`:
// - `offers`: what the shell can do, so the page hides what it cannot. `keep` is true when the shell can keep
//   an edit and send it to a tablet in the background.
// - `keep(edit)` resolves `{ kept: edit.key }`, or `{ failure }`: it never rejects.
// - `send()` asks the shell to send the waiting edits, at open and when the page is seen again. It never rejects.
// The way the page is opened (the extension's toolbar button) is the adapter's own, with nothing to call here.

/** The calls of the contract that cross to a shell's background, by name. */
export const CALLS = { keep: 'keep', send: 'send' }

let adapter = null

/** The adapter of this page; the one script `page.html` loads for it calls this once. */
export function useShell(one) {
  adapter = one
}

const present = () => {
  if (!adapter) throw new Error('no shell: page.html loads one adapter before page.js')
  return adapter
}

export const shell = {
  get name() { return present().name },
  get offers() { return present().offers },
  keep: (edit) => present().keep(edit),
  send: () => present().send(),
}
