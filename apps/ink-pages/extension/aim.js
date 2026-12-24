// The aim of a waiting edit (#892): where its target is on its note's kept copy now, found by the reader,
// for the queue (`queue.js`) in the background worker; the note with that edit made by the shared writer, for a
// connection with no note open (#878); and the words of the other copy of a note that changed on both sides,
// which the queue keeps beside it (#360). Nothing is kept between calls but the compiled reader, which a
// stopped worker compiles again.
import { Reader, ReaderError } from './reader.js'

let compiled = null

async function reader() {
  // A worker's address is the extension's root, so the name is the package's own file.
  compiled ??= WebAssembly.compileStreaming(fetch('page-reader.wasm'))
  return new Reader(await compiled.catch((error) => {
    compiled = null
    throw error
  }))
}

/**
 * Where `target` is on `note`'s copy: `{ page, elements }`, or `{ missing }`, as the reader's `aim` answers, with `pictures`, each element's PNG or null, when one is a picture (#995).
 * shortcut: each call opens the copy again; keep one open reader for a round of edits once a run of them is
 * measured against the 3 s ceiling of #263.
 */
export async function aimOnCopy(note, target) {
  const open = await reader()
  open.open(new Uint8Array(await note.copy.arrayBuffer()))
  const found = open.aim(target)
  if (!Number.isInteger(found?.page) || !Array.isArray(found.elements)) return found
  // The tablet moves a picture only with its file, so each picture's PNG comes from this copy (#995).
  const pictures = found.elements.map((number) => {
    const png = open.picture(found.page, number)
    return png.length > 0 ? png : null
  })
  return pictures.some(Boolean) ? { ...found, pictures } : found
}

/**
 * `note`'s copy with the edit `change` made on `target` by the shared writer (#878), or null when the writer
 * cannot make it. A reader that failed on this note or this change is also null: the edit then waits.
 */
export async function writeOnCopy(note, target, change) {
  const open = await reader()
  try {
    open.open(new Uint8Array(await note.copy.arrayBuffer()))
    const bytes = open.written(target, change)
    return bytes.length > 0 ? bytes : null
  } catch (error) {
    if (error instanceof ReaderError) return null
    throw error
  }
}

/** The recognized words of a note's bytes, each page's lines, for the other copy of a conflict (#360). */
export async function wordsOfCopy(bytes) {
  return (await reader()).open(bytes).words
}
