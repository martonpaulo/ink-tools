// The extension's own database (#971): the kept notes, their words, the waiting edits and the backups;
// since version 2 the paired tablet too (#972), since version 3 each note's recent sends (#448), and since
// version 4 the person's settings, such as the choice to edit (#927), and since version 5 each note's history of
// edits for Undo and Redo (#314), which names the backups an Undo needs (#890), since version 6 the session
// of an account, Supernote Cloud's (#363), and since version 7 the lines Developer Tools keep for Export Logs (#767).
// The page and the background worker open it alike. A transaction is atomic, so a stopped worker or a
// closed tab leaves the whole change or none of it. A new version needs an upgrade step here and its test.

const NAME = 'ink-pages'
const VERSION = 7
/** The version that added each note's recent sends (#448). */
const WITH_SENDS = 3
/** The version that added the person's settings (#927). */
const WITH_SETTINGS = 4
/** The version that added each note's history of edits (#314). */
const WITH_HISTORY = 5
/** The version that added the sessions of accounts (#363). */
const WITH_SESSIONS = 6
/** The version that added the lines Developer Tools keep (#767). */
const WITH_LOGS = 7

/** Each version's stores and their indexes, from the version the database had, `from`. */
function upgrade(database, from) {
  if (from < 1) version1(database)
  // The tablet paired over Wi-Fi (#972), by its route: the address, the pairing's id, its two keys that
  // cannot be exported, and the counter of the last request.
  if (from < 2) database.createObjectStore('tablets', { keyPath: 'route' })
  // Each note's last sends and their outcomes, by note (#448, `sync.js`): no text of the note.
  if (from < WITH_SENDS) database.createObjectStore('events', { keyPath: 'seq', autoIncrement: true }).createIndex('note', 'note')
  // The person's settings, one record each by its name (`editing.js`): what they chose, never a cache.
  if (from < WITH_SETTINGS) database.createObjectStore('settings', { keyPath: 'name' })
  // Each note's history of edits, by note (`history.js`): what Undo and Redo take back, and their backups.
  if (from < WITH_HISTORY) database.createObjectStore('history', { keyPath: 'note' })
  // The session of each account, by its route (`cloud.js`): the email, the token and the device's id; never a password.
  if (from < WITH_SESSIONS) database.createObjectStore('sessions', { keyPath: 'route' })
  // The lines Developer Tools keep while they are shown, oldest first (`developer.js`): no name, text or key of a note.
  if (from < WITH_LOGS) database.createObjectStore('logs', { keyPath: 'seq', autoIncrement: true })
}

function version1(database) {
  database.createObjectStore('notes', { keyPath: 'id' }).createIndex('hash', 'hash')
  database.createObjectStore('words', { keyPath: 'id' })
  const edits = database.createObjectStore('edits', { keyPath: 'seq', autoIncrement: true })
  edits.createIndex('key', 'key', { unique: true })
  edits.createIndex('note', 'note')
  database.createObjectStore('backups', { keyPath: 'id' }).createIndex('note', 'note')
}

let opened = null

/** The database, opened once for this page or worker. */
export function database() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.addEventListener('upgradeneeded', (event) => upgrade(request.result, event.oldVersion))
    request.addEventListener('success', () => {
      // Another page that opens a newer version closes this one, which opens again on the next call.
      request.result.addEventListener('versionchange', () => {
        request.result.close()
        opened = null
      })
      // Brave closes it by itself when the extension's data is cleared: it opens again on the next call too.
      request.result.addEventListener('close', () => { opened = null })
      resolve(request.result)
    })
    request.addEventListener('error', () => {
      opened = null
      reject(request.error)
    })
  })
  return opened
}

/** The answer of one request. */
export const answer = (request) => new Promise((resolve, reject) => {
  request.addEventListener('success', () => resolve(request.result))
  request.addEventListener('error', () => reject(request.error))
})

/**
 * Runs `work(stores)` in one transaction over `names` and resolves its value once the transaction is
 * written. `work` may await only requests of this transaction, else the transaction ends early.
 */
export async function transaction(names, mode, work) {
  const run = (await database()).transaction(names, mode, { durability: 'strict' })
  const done = new Promise((resolve, reject) => {
    run.addEventListener('complete', resolve)
    run.addEventListener('abort', () => reject(run.error ?? new Error('the transaction was abandoned')))
    run.addEventListener('error', () => reject(run.error))
  })
  const stores = Object.fromEntries(names.map((name) => [name, run.objectStore(name)]))
  let value
  try {
    value = await work(stores)
  } catch (error) {
    // A failed step leaves nothing written.
    try { run.abort() } catch { /* the transaction had already ended */ }
    await done.catch(() => {})
    throw error
  }
  await done
  return value
}
