// The picture of each kept note's first page, for the library (#333). One reader worker of its own makes
// them, one note at a time, so the list never waits for one; the page asks only for the rows near the view.
// The origin private file system keeps each picture as a file named by the note's SHA-256, its version: a
// picture can be made again, so it stays out of the IndexedDB database of store.js, which holds only
// canonical data. The Cache Storage refuses the extension's own addresses (Brave 159, chrome-extension://).
import { noteOf } from './library.js'
import { NoteWorker } from './note-worker.js'

const FOLDER = 'covers'
/** The width of a picture, in pixels: twice the 2.25 rem of a row's picture (page.css), so that it stays sharp. */
export const COVER_WIDTH = 72

const fileName = (hash) => `${hash}.png`
const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true })

/** The cover worker, started at the first picture that is not kept yet. */
let worker = null
/** The pictures asked for, by hash, each a promise of a Blob; one is made at a time. */
const asked = new Map()
let last = Promise.resolve()

/** The picture of a kept note `{ id, hash }`: a Blob, kept or made now; rejects with `kind` when it cannot be made. */
export function coverOf({ id, hash }, module) {
  if (!asked.has(hash)) {
    const made = keptCover(hash).then((kept) => kept ?? (last = last.catch(() => {}).then(() => make(id, hash, module))))
    // A failed picture is asked again at the next showing, as the reader may start then.
    made.catch(() => asked.delete(hash))
    asked.set(hash, made)
  }
  return asked.get(hash)
}

/** The kept picture of a version, a Blob, or null when none is kept. */
export async function keptCover(hash) {
  try {
    return await (await (await folder()).getFileHandle(fileName(hash))).getFile()
  } catch (error) {
    if (error.name === 'NotFoundError') return null
    throw error
  }
}

async function make(id, hash, module) {
  const { copy, hash: now } = await noteOf(id)
  // The note's copy may have been renewed since its row asked (#508): the picture is kept under the version it
  // shows, never under an older one, which an Undo can bring back; that older one is made again when it is asked.
  if (now !== hash) asked.delete(hash)
  worker ??= new NoteWorker(await module)
  const picture = await worker.call('cover', copy, COVER_WIDTH).catch((error) => {
    // A stopped reader starts again for the next picture.
    if (error.kind === 'stopped') {
      worker.end()
      worker = null
    }
    throw error
  })
  // Written whole, then swapped in by the browser: a picture is never kept half written.
  const writing = await (await (await folder()).getFileHandle(fileName(now), { create: true })).createWritable()
  await writing.write(picture)
  await writing.close()
  return picture
}

/** Removes every picture (#523): each is made again when its row is seen. */
export async function forgetCovers() {
  asked.clear()
  await (await navigator.storage.getDirectory()).removeEntry(FOLDER, { recursive: true }).catch((error) => {
    if (error.name !== 'NotFoundError') throw error
  })
}

/** Removes the picture of a version no kept note has any more. */
export async function forgetCover(hash) {
  asked.delete(hash)
  await (await folder()).removeEntry(fileName(hash)).catch((error) => {
    if (error.name !== 'NotFoundError') throw error
  })
}
