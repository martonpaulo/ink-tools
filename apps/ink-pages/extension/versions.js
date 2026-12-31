// A note's versions (#515): its backups, one opened beside it or brought back in its place. Bringing one back keeps the
// copy it replaces as a backup first, so it can itself be taken back, and says so in the list. A note of a connection
// is replaced there first, through save.js (#891), and here only once the connection has it; one the other side changed
// meanwhile, one with edits waiting and one whose connection cannot save a whole note stay as they are.
import { REFUSED } from './connection.js'
import { COPY } from './copy.js'
import { destinations } from './destinations.js'
import { $, element } from './dom.js'
import { backUpNote, backupOf, backupsOf, broughtBack, COMPUTER, noteOf, revertTo } from './library.js'
import { logFailure } from './log.js'
import { NoteWorker } from './note-worker.js'
import { waitingEdits, STATE } from './queue.js'
import { replaceNote } from './save.js'
import { announce } from './sync.js'

const failure = (kind) => Object.assign(new Error(`the version was not brought back: ${kind}`), { kind })

/**
 * Makes the backup `backupId` of the note `id` its copy again, at its connection too. `module` is the compiled reader,
 * which gives the version's words for Find. Rejects `waiting`, `cannot`, `changed`, `gone`, or a kind of save.js, with the note as it was.
 */
export async function bringBack(id, backupId, module) {
  const [note, backup] = [await noteOf(id), await backupOf(backupId)]
  if (backup.note !== id) throw failure('gone')
  if (note.stale || (await waitingEdits()).some((edit) => edit.note === id && edit.state !== STATE.refused)) throw failure('waiting')
  const worker = new NoteWorker(await module)
  try {
    // Read first: a version that cannot be opened replaces nothing.
    const { hash, words } = await worker.call('open', backup.copy)
    const kept = await backUpNote(id, new Set([backupId]))
    if (note.route !== COMPUTER) {
      const destination = destinations[note.route]
      if (!destination?.stage || typeof note.where !== 'string') throw failure('cannot')
      const result = await replaceNote(destination, {
        note: note.where, before: note.hash, bytes: new Uint8Array(await backup.copy.arrayBuffer()), backUp: async () => {},
      })
      if (result === REFUSED.changed) throw failure('changed')
    }
    if (!await revertTo(id, { from: note.hash, copy: backup.copy, hash, words })) throw failure('changed')
    if (kept !== backupId) await broughtBack(kept, backup.made)
    announce()
  } finally {
    worker.end()
  }
}

/** Opens the dialog of the versions of `note`, `{ id, name, route }`; `open(file)` opens one, `changed()` runs after one came back. */
export async function showVersions(note, { module, open, changed }) {
  const dialog = $('versions')
  const say = (sentence = '') => { $('versions-notice').textContent = sentence }
  const list = async () => {
    const backups = await backupsOf(note.id)
    $('versions-none').hidden = backups.length > 0
    $('versions-list').replaceChildren(...backups.map((backup) => {
      const [look, back] = [COPY.openVersion, COPY.bringBack].map((textContent) => element('button', { type: 'button', textContent }))
      look.setAttribute('aria-label', COPY.openVersionOf(backup.made))
      back.setAttribute('aria-label', COPY.bringBackOf(backup.made))
      look.addEventListener('click', async () => {
        try {
          const { copy } = await backupOf(backup.id)
          dialog.close()
          open(new File([copy], COPY.versionName(note.name, backup.made)))
        } catch (error) {
          logFailure(error)
          say(COPY.versionFailure(error.kind, note))
        }
      })
      back.addEventListener('click', async () => {
        const buttons = [...dialog.querySelectorAll('#versions-list button')]
        for (const button of buttons) button.disabled = true
        say()
        try {
          await bringBack(note.id, backup.id, module)
          await list()
          say(COPY.versionBack(backup.made))
          changed()
        } catch (error) {
          logFailure(error)
          for (const button of buttons) button.disabled = false
          say(COPY.versionFailure(error.kind, note))
        }
        $('versions-done').focus()
      })
      return element('li', {}, element('span', { className: 'words', textContent: COPY.version(backup) }), look, back)
    }))
  }
  $('versions-title').textContent = COPY.versionsTitle(note.name)
  $('versions-detail').textContent = COPY.versionsDetail
  $('versions-none').textContent = COPY.noVersions
  $('versions-done').textContent = COPY.done
  $('versions-done').onclick = () => dialog.close()
  say()
  await list()
  dialog.showModal()
}
