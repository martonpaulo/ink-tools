// The aim of a waiting edit (#892): where its target is on its note's kept copy now, found by the reader,
// for the queue (`queue.js`) in the background worker; the note with that edit made by the shared writer, for a
// connection with no note open (#878); where a waiting edit's elements are once an edit before it reached the
// note (#314); and the words of the other copy of a note that changed on both sides, which the queue keeps
// beside it (#360). Nothing is kept between calls but the compiled reader, which a stopped worker compiles again.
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
 * Whether `note`'s copy may be written only as a copy, never over the note there (#923), as the reader's `copyOnly`;
 * null when the reader cannot read the copy, so its model is not known. The shared writer never writes such a copy.
 * shortcut: opens the copy again for each round, as `aimOnCopy` does; keep the answer with the note once a round of
 * many notes is measured against the 3 s ceiling of #263.
 */
export async function copyOnlyCopy(note) {
  const open = await reader()
  try {
    open.open(new Uint8Array(await note.copy.arrayBuffer()))
    return open.copyOnly()
  } catch (error) {
    if (error instanceof ReaderError) return null
    throw error
  }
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

/**
 * The number of the first element of `note`'s copy that the note `bytes`, read again after a tablet applied the move
 * or resize of `target`, moved or took besides the target's own, else null (#701), as the reader's `inkMoved`.
 * Rejects with a ReaderError when the reader cannot read either.
 */
export async function inkMovedOnCopy(note, target, bytes) {
  const open = await reader()
  open.open(new Uint8Array(await note.copy.arrayBuffer()))
  return open.inkMoved(target, bytes)
}

/** The recognized words of a note's bytes, each page's lines, for the other copy of a conflict (#360). */
export async function wordsOfCopy(bytes) {
  return (await reader()).open(bytes).words
}

/** Where each element of `target` is after `edits`, as the reader's `placed` answers: a box, or null (#314). */
export async function placedAfter(target, edits) {
  return (await reader()).placed(target, edits)
}
