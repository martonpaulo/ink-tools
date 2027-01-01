// Help (#910): the words of every part, one source for the dialog in Ink Pages (helping.js) and for the site's page
// (../scripts/site-help.mjs). No page and no address: it works offline, and Node reads it. The keys come from keys.js.
// Plain English, one fact a sentence; a state or a button is named as copy.js names it, which `help.test.mjs` checks.
import { COPY } from './copy.js'

/** The keys of Help, by where they work, each named by its entry in KEYS. */
export const KEY_GROUPS = [
  { title: 'Everywhere', names: ['open', 'help'] },
  { title: 'First screen', names: ['settings'] },
  { title: 'A note', names: ['find', 'print', 'undo', 'redo', 'menu', 'chooseElement'] },
  { title: 'What you selected', names: ['cut', 'copy', 'delete', 'moveLeft', 'moveRight', 'moveUp', 'moveDown', 'larger', 'smaller', 'nextElement', 'previousElement', 'addElement', 'selectAll', 'deselect'] },
  { title: 'Single Page and Two Pages', names: ['nextPage', 'previousPage', 'firstPage', 'lastPage'] },
  { title: 'Find in Note', names: ['nextResult', 'previousResult'] },
  { title: 'A list or a menu', names: ['nextItem', 'previousItem', 'firstItem', 'lastItem'] },
  { title: 'The page list', names: ['toNextPage', 'toPreviousPage', 'toFirstPage', 'toLastPage'] },
  { title: 'The edge of the page list', names: ['narrower', 'wider'] },
]

/** What each key does, where no command of the Edit menu names it. */
const KEY_NAMES = {
  help: 'Open Help', settings: 'Open Settings', open: 'Open Note…', print: COPY.print, find: 'Find in Note',
  nextResult: 'Next result', previousResult: 'Previous result', nextPage: 'Next page', previousPage: 'Previous page',
  firstPage: 'First page', lastPage: 'Last page', nextItem: 'Next', previousItem: 'Previous', firstItem: 'First', lastItem: 'Last',
  toNextPage: 'Select to the next page', toPreviousPage: 'Select to the previous page', toFirstPage: 'Select to the first page', toLastPage: 'Select to the last page',
  narrower: 'Narrower', wider: 'Wider', menu: 'Open the Edit menu', chooseElement: 'Select on the page', nextElement: 'Next element', previousElement: 'Previous element',
  addElement: 'Add the next element', undo: 'Undo', redo: 'Redo',
}
export const keyName = (name) => KEY_NAMES[name] ?? COPY.commands[name]

/**
 * The parts, in order: `id`, which a failure's Learn More opens, `title`, and `body`, each a paragraph `{ p }`, steps
 * `{ steps }`, a list of `[term, meaning]` in `{ terms }`, or `{ keys: true }`, the table of KEY_GROUPS.
 */
export const HELP = [
  {
    id: 'start', title: 'Start', body: [
      { p: 'Ink Pages is a browser extension that opens Supernote notes. It shows each page as the tablet does, finds words, and edits what is on a page.' },
      { steps: [
        'Choose Open Note…, or drop a .note file on the page.',
        'Click what you want to change. Drag it to move it, or open Edit for every command.',
        'The first edit asks you to turn on editing. Ink Pages keeps a backup of the note before each edit it sends.',
        'To get your edits as a file, choose Download a Copy.',
      ] },
      { p: 'A note you opened stays in the library on the first screen, so you can open it again with no file.' },
    ],
  },
  {
    id: 'tablet', title: 'The tablet over Wi-Fi', body: [
      { p: 'Ink Pages reads and edits notes on the tablet through the Import & Export plugin. The computer and the tablet must be on the same Wi-Fi.' },
      { steps: [
        'On the tablet, open Import & Export › Receive, and keep it open.',
        'In Ink Pages, open Settings and choose Pair… beside Tablet over Wi-Fi.',
        'Type the Wi-Fi address that the tablet shows, then the six digits.',
      ] },
      { p: 'You pair once. After that, Ink Pages reaches the tablet while Receive is open on it.' },
      { terms: [
        ['The tablet does not answer', 'Wake the tablet, open Import & Export › Receive again, and check that both devices are on the same Wi-Fi. A guest network or a VPN can keep them apart.'],
        ['The address is another one', 'The router can give the tablet a new address. In Settings, forget the tablet, then pair it again with the address it shows now.'],
        ['The code is refused', 'A code works for 2 minutes. After three wrong codes, stop Receive on the tablet, start it again and pair again.'],
        ['The tablet no longer knows this computer', 'The tablet keeps a few pairings, and a new one can replace the oldest. Forget the tablet in Settings and pair it again. The edits waiting stay here and are sent after that.'],
      ] },
    ],
  },
  {
    id: 'cloud', title: 'Supernote Cloud', body: [
      { p: 'Ink Pages can read the notes of your Supernote Cloud account. It cannot save there yet, so these notes open for reading only.' },
      { steps: ['Open Settings and choose Sign In… beside Supernote Cloud.', 'Let the browser reach Supernote Cloud when it asks.', 'Type your email and your password, then the code if one comes by email.'] },
      { terms: [
        ['The session ended', 'Supernote Cloud ends a session after some time. Sign in again in Settings.'],
        ['The request was refused', 'The browser must let Ink Pages reach Supernote Cloud. In Settings, turn Supernote Cloud off and on again, and allow it.'],
      ] },
    ],
  },
  {
    id: 'states', title: 'What each state means', body: [
      { p: 'The line under an open note says where your edits are.' },
      { terms: [
        ['Synced', 'The tablet said that it wrote every edit.'],
        ['Sending', 'An edit is on its way.'],
        ['Edits Waiting', 'The edits are kept on this computer. Ink Pages sends them when it reaches the tablet.'],
        ['Cannot Sync', 'An edit was refused or its answer was lost. Select the word to read why and what to do.'],
        ['Not Downloaded', 'The note is only on this computer. Choose Download a Copy to get a file with your edits.'],
        ['Read-Only', 'Ink Pages never changes this note: it has a part that Ink Pages does not know, or its connection only reads.'],
      ] },
    ],
  },
  {
    id: 'both', title: 'A note changed on both sides', body: [
      { p: 'When a note changed on the tablet after Ink Pages read it, Ink Pages sends nothing over it. It keeps both copies in the library: yours with your edits, and the newer one from the tablet.' },
      { steps: ['Choose Compare… in the row of either copy. Only the pages that differ show, side by side, with what changed.', 'Keep This Copy keeps one copy as the note, and the other as a version of it. Keep Both keeps yours as a note of this computer.', 'Add as New Page puts one page of yours into the note on the tablet, and no page there changes. Close changes nothing.'] },
    ],
  },
  {
    id: 'models', title: 'Notes Ink Pages does not edit', body: [
      { p: 'Ink Pages is tested on notes of the Manta. A note of the Nomad is read and changed only in a copy that you download. A note of a model it does not know can be read when its pages have a known form, and is never changed.' },
      { p: 'Typed text, and some drawings, can be missing here. Ink Pages then says so in place of the page, and never shows half of it.' },
    ],
  },
  { id: 'keys', title: 'Keys', body: [
    { p: 'A field, a list or a menu keeps its own keys while you are in it.' },
    { p: 'You can edit with no mouse: go to the pages with Tab and press Enter to select the first element. Tab then goes to the next one, in reading order; one line of handwriting is one element. Escape clears the selection, and Tab leaves the pages again.' },
    { keys: true },
  ] },
  {
    id: 'data', title: 'Where your notes are', body: [
      { p: 'The notes you opened, their backups and the edits waiting are in the browser on this computer. Ink Pages has no server and collects nothing.' },
      { p: 'It calls only the tablet you paired and the Supernote Cloud account you signed in to.' },
      { p: 'Removing Ink Pages from the browser deletes the notes, the backups and the edits kept here. Choose Save Backups… or Export Notes… on the first screen first.' },
    ],
  },
  {
    id: 'space', title: 'Free space', body: [
      { p: 'Settings shows how much space the notes and the backups use. To free space, remove a note you no longer need with the × in its row. Its file on this computer or on the tablet stays.' },
      { p: 'A note with edits waiting is not removed, as the edits would be lost.' },
    ],
  },
]

/** The title of a part, by its id. */
export const partTitle = (id) => HELP.find((part) => part.id === id).title
