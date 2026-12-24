// The choice to edit (#927): editing turns on once, after one notice, and stays on. The choice is one record
// of the database's store `settings`. `keep` of queue.js reads it in the transaction that keeps an edit, so no
// edit is kept before it, whichever command made the edit; the page's `edit` shows the notice when `keep`
// refuses. Reading never reads it.
import { answer, transaction } from './store.js'

const EDITING = 'editing'

/** Whether the person turned editing on, read in a transaction that holds the store `settings`. */
export const editingIsOn = async (settings) => (await answer(settings.get(EDITING)))?.on === true

/** Turns editing on for good: the choice of the notice's Turn On Editing, with when it was made. */
export const turnOnEditing = (now = Date.now()) => transaction(['settings'], 'readwrite', ({ settings }) =>
  answer(settings.put({ name: EDITING, on: true, chosen: now })))
