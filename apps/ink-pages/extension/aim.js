// The aim of a waiting edit (#892): where its target is on its note's kept copy now, found by the reader,
// for the queue (`queue.js`) in the background worker. Nothing is kept between calls but the compiled
// reader, which a stopped worker compiles again.
import { Reader } from './reader.js'

let compiled = null

/**
 * Where `target` is on `note`'s copy: `{ page, elements }`, or `{ missing }`, as the reader's `aim` answers.
 * shortcut: each call opens the copy again; keep one open reader for a round of edits once a run of them is
 * measured against the 3 s ceiling of #263.
 */
export async function aimOnCopy(note, target) {
  // A worker's address is the extension's root, so the name is the package's own file.
  compiled ??= WebAssembly.compileStreaming(fetch('page-reader.wasm'))
  const reader = new Reader(await compiled.catch((error) => {
    compiled = null
    throw error
  }))
  reader.open(new Uint8Array(await note.copy.arrayBuffer()))
  return reader.aim(target)
}
