// The words the page writes by itself (#970); those that never change are in page.html. Their design:
// docs/design/ink-pages.md, The extension page.
import { SIGNED_OUT, WAITS } from './connection.js'

const number = { format: (value) => String(value).replace(/\B(?=(\d{3})+$)/g, ',') }
/** «the page» or «the 12 pages». */
const pagesOf = (count) => (count === 1 ? 'the page' : `the ${number.format(count)} pages`)
const percent = { format: (share) => `${number.format(Math.round(share * 100))}%` }
const list = {
  format: (items) => items.length <= 2 ? items.join(' and ') : `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`,
}
const UNCHANGED = 'The file was not changed.'
const KB = 1024
const SIZES = ['bytes', 'KB', 'MB', 'GB']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const NOON = 12
/** «Dec 23, 2026, 9:11 AM», in this computer's time zone. */
const when = {
  format: (time) => {
    const date = new Date(time)
    const hours = date.getHours()
    const minutes = String(date.getMinutes()).padStart(2, '0')
    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}, ${hours % NOON || NOON}:${minutes} ${hours < NOON ? 'AM' : 'PM'}`
  },
}
const counted = (count, one, many = `${one}s`) => `${count === 0 ? 'no' : number.format(count)} ${count === 1 ? one : many}`

/** «512 bytes», «1.4 MB»: one decimal from a kilobyte up, in units of 1,024. */
function size(bytes) {
  let unit = 0
  let value = bytes
  while (value >= KB && unit < SIZES.length - 1) {
    value /= KB
    unit += 1
  }
  if (unit > 0) return `${value.toFixed(1)} ${SIZES[unit]}`
  return `${number.format(value)} ${value === 1 ? 'byte' : 'bytes'}`
}

/** «2», «2 and 5» or «2, 4 to 6, and 9», of page indexes in order. */
function pageRanges(pages) {
  const runs = []
  for (const page of pages) {
    const last = runs.at(-1)
    if (last && page === last.end + 1) last.end = page
    else runs.push({ start: page, end: page })
  }
  return list.format(runs.flatMap(({ start, end }) => {
    const [first, last] = [number.format(start + 1), number.format(end + 1)]
    if (end - start > 1) return [`${first} to ${last}`]
    return start === end ? [first] : [first, last]
  }))
}

const ofPages = (pages) => `${pages.length === 1 ? 'page' : 'pages'} ${pageRanges(pages)}`

/**
 * What the reader's check found (#891), from «page 2 has a part…»: `page` counts from 1, null for the note. A note of a
 * tablet model the reader does not know names that model's code, or none when the note names none (#928).
 */
function problem({ problem: kind, part, page }) {
  if (kind === 'unknownModel') {
    return `the note was made on a tablet model that Ink Pages does not know${part ? `, ${part}` : ''}`
  }
  const where = page === null ? 'the note' : `page ${number.format(page)}`
  return kind === 'unknownPart'
    ? `${where} has a part that Ink Pages does not know, ${part}`
    : `${where} has a part that Ink Pages would not write back exactly`
}
const capital = (text) => text[0].toUpperCase() + text.slice(1)
/** The kinds a paste leaves out (#327), by the reader's `held` names. */
const HELD_KINDS = { shape: 'shapes' }
const heldNames = (held) => list.format(held.map((kind) => HELD_KINDS[kind] ?? 'some elements'))
/** The most notes a sentence names; the rest are counted (#519). */
const MOST_NAMED = 5
const namedNotes = (names) => list.format([...names.slice(0, MOST_NAMED).map((name) => `“${name}”`),
  ...(names.length > MOST_NAMED ? [counted(names.length - MOST_NAMED, 'other note')] : [])])
/** The most pages Check Note names one by one; the rest are counted. */
const NAMED_PAGES = 3

/** The pages whose elements cannot be read (#459), each with the record that fails: its place and its kind. */
function unreadable(pages) {
  if (pages.length === 0) return null
  const each = pages.slice(0, NAMED_PAGES).map(({ page, position, kind }) => `page ${number.format(page + 1)}`
    + (position === null ? '' : ` (element ${number.format(position)}${kind === null ? '' : `, of kind ${kind}`})`))
  const rest = pages.length - each.length
  const named = rest > 0 ? `${each.join(', ')} and ${counted(rest, 'more page')}` : each.join(' and ')
  return `nothing can be selected on ${named}: Ink Pages cannot read ${pages.length === 1 ? 'that element' : 'those elements'}.`
}
/** A place as a sentence names it: «the tablet». */
const placeTitle = (route) => (route === 'computer' ? 'this computer' : CONNECTIONS[route]?.place ?? route)
/** A folder of a connection's Note folder, as a sentence names it: «the Note folder», «the Note/Work folder» (#504). */
const inFolder = (folder) => `the ${folder ? `Note/${folder}` : 'Note'} folder`

/** A place as a title, on its list and on the line of a note opened from it: «On the Tablet». */
const placeName = (route) => (route === 'computer' ? 'On This Computer' : CONNECTIONS[route]?.listTitle ?? route)

/**
 * The words of each connection of `destinations.js`, by its route (#921, #493); `test/settings.test.mjs` checks
 * each has them. `failures` are its own failures by kind, and the refusals its far side names (#897), which
 * `test/failures.test.mjs` reads from the code; `signIn` starts the line of a note whose edits wait for it.
 */
export const CONNECTIONS = {
  tablet: {
    name: 'Tablet over Wi-Fi',
    place: 'the tablet',
    signIn: 'Pair again',
    needs: 'Not paired',
    account: ({ host }) => `Paired with the tablet at ${host}`,
    details: ({ host, port, made }) => `The tablet at ${host}, port ${port}, paired ${when.format(made)}. Every request is encrypted with the key of the pairing.`,
    setUp: 'Pair…',
    setUpTitle: 'Pair with the Tablet',
    forget: 'Forget Tablet…',
    forgetTitle: 'Forget the tablet?',
    forgetDetail: 'Ink Pages stops reaching the tablet. Kept notes and edits waiting stay here, and the edits are sent once you pair again.',
    forgetFailed: 'The tablet did not answer, so it keeps its key until you pair again. Ink Pages forgot it.',
    listTitle: 'On the Tablet',
    steps: {
      address: {
        label: 'Tablet’s Wi-Fi address',
        hint: 'On the tablet, open Import & Export › Receive and keep it open. Type the Wi-Fi address it shows, such as 192.168.1.20.',
        action: 'Continue',
      },
      code: { label: 'Code on the tablet', hint: 'Type the six digits that the tablet shows.', action: 'Pair' },
    },
    failures: {
      // The pairing and each request over Wi-Fi (`tablet.js`, `paired.js`).
      'bad-address': 'That is not the address of a device on a home network. Type the tablet’s Wi-Fi address, such as 192.168.1.20.',
      unreachable: 'The tablet did not answer. On the tablet, on this Wi-Fi, open Import & Export › Receive, then try again.',
      busy: 'The tablet already shows a code. Type that code, or try again in 2 minutes.',
      'wrong-code': 'That code does not match. Start the pairing again for a new code.',
      expired: 'That code is no longer valid. Start the pairing again for a new code.',
      locked: 'Pairing is off after three wrong codes. Stop and start Receive on the tablet, then pair again.',
      'bad-code': 'Type the six digits that the tablet shows.',
      'no-pairing': 'The pairing stopped. Start it again.',
      'not-the-tablet': 'Something other than the tablet answered. Check the address, then pair again.',
      refused: 'The tablet refused the request. Pair again from Settings.',
      unpaired: 'The tablet is not paired. Pair it in Settings.',
      replayed: 'The tablet refused a request it had seen before, so nothing changed. Try again.',
      'too-large': 'That note is too large to send over Wi-Fi. Copy it to this computer with a cable, then open the file.',
      'in-doubt': 'The tablet did not say whether the edit arrived. Keep Import & Export › Receive open on the tablet, and Ink Pages asks again.',
      signedOut: 'The tablet no longer knows this computer. In Settings, forget the tablet and pair it again; the edits waiting stay here.',
      'picture-too-large': 'This picture is too large to move over Wi-Fi, so it was not sent. Move it on the tablet, or make the picture smaller there.',
      'over-limit': 'This edit is larger than the tablet takes at once, so it was not sent. Make it in smaller parts.',
      // What Import & Export answers (plugins/device-link): the browser route's and each edit's refusals.
      'bad-request': 'The tablet did not understand the request, so nothing changed. Update Import & Export on the tablet, then try again.',
      'not-a-note': 'The tablet takes only the notes of its Note folder. Choose a note from the list On the Tablet.',
      'no-editor': 'Import & Export on the tablet is still starting. Try again in a moment.',
      'no-answer': 'Import & Export on the tablet did not answer. Open Receive on the tablet again, then try again.',
      'answer-too-large': 'The tablet’s answer was too large to send over Wi-Fi, so nothing was read. Try again.',
      'page-out-of-range': 'The page of this edit is no longer in the note on the tablet, so nothing changed. Make the edit again on the page you want.',
      'no-element': 'What this edit changes is no longer on its page on the tablet, so nothing changed. Make the edit again.',
      'pen-down': 'The pen stayed on the tablet’s page, so nothing changed. Lift the pen, then try again.',
      'save-failed': 'The tablet did not save the note after the edit. Check the note on the tablet, and make the edit again if it is missing.',
      'tablet-refused': 'The tablet refused this edit, so nothing changed. Try again.',
      'not-open': 'This edit needs the note open on the tablet. Open the note there, then try again.',
      'no-note-open': 'No note is open on the tablet, so the edits wait here. Open the note there, then come back to Ink Pages.',
      'page-not-shown': 'This edit needs its page on the tablet’s screen. Go to that page on the tablet, then try again.',
      open: 'The note is open on the tablet, so nothing changed. Close it there, then try again.',
      offset: 'The new copy of the note stopped partway, so nothing changed. Try again.',
      'no-copy': 'The new copy of the note is no longer on the tablet, so nothing changed. Try again.',
      'ledger-failed': 'The tablet could not record this edit, so nothing changed. Try again.',
      'edit-unknown': 'The tablet began this edit before and does not know how it ended. Check the note on the tablet, and make the edit again if it is missing.',
    },
  },
  // Supernote Cloud (#363), reading only until its saving half: `cloud.js`.
  cloud: {
    name: 'Supernote Cloud',
    place: 'Supernote Cloud',
    signIn: 'Sign in again',
    needs: 'Not signed in',
    account: ({ email }) => `Signed in as ${email}`,
    details: ({ email, made }) => `Supernote Cloud: signed in as ${email} on ${when.format(made)}. Ink Pages keeps the session on this computer, and never the password.`,
    setUp: 'Sign In…',
    setUpTitle: 'Sign In to Supernote Cloud',
    forget: 'Sign Out…',
    forgetTitle: 'Sign out of Supernote Cloud?',
    forgetDetail: 'Ink Pages deletes its session on this computer and stops reaching Supernote Cloud. The notes kept here stay.',
    forgetGo: 'Sign Out',
    forgetFailed: 'Supernote Cloud did not answer, so the session may stay open there until it ends by itself. Ink Pages deleted it on this computer.',
    listTitle: 'On Supernote Cloud',
    readOnly: 'Ink Pages cannot save to Supernote Cloud yet, so this note opens for reading only. To edit it, open it from the tablet.',
    steps: {
      account: {
        label: 'Email',
        hint: 'The email and password of your Supernote account. Ink Pages sends the password to Supernote Cloud only, and never keeps it.',
        secret: 'Password',
        action: 'Sign In',
      },
      code: { label: 'Code from the email', hint: 'Supernote Cloud sent a code to your email. Type it here.', action: 'Sign In' },
    },
    failures: {
      // Signing in, and each request to the cloud (`cloud.js`).
      'site-refused': 'Brave did not let Ink Pages reach Supernote Cloud, so nothing changed. To sign in, choose Sign In… again and allow it.',
      refused: 'Supernote Cloud did not accept that email and password. Check them, then try again.',
      'wrong-code': 'That code does not match. Type the code from the latest email from Supernote Cloud.',
      blocked: 'Supernote Cloud refused the request from Ink Pages. In Settings, turn Supernote Cloud off and on again, then try again.',
      signedOut: 'Supernote Cloud ended the session. Sign in again in Settings; the edits waiting stay here.',
      unreachable: 'Supernote Cloud did not answer. Check the connection to the internet, then try again.',
      incomplete: 'The note did not arrive whole from Supernote Cloud, so it was not opened. Try again.',
      'read-only': 'Ink Pages cannot save to Supernote Cloud yet, so this edit was not sent. To edit the note, open it from the tablet.',
    },
  },
}

/**
 * Every failure Ink Pages can give (#897), by where it comes from and its kind: what happened, what is safe,
 * and one action, in plain words. `test/failures.test.mjs` reads each kind from the code that gives it, and
 * fails when one has no row here or a sentence holds a code, a file path or an internal part. Each row takes
 * `{ name, place, page }`: the note's name, the connection as a sentence names it («the tablet»), and a page
 * from 1. A connection's own kinds are its `failures` in CONNECTIONS; raw words never reach a sentence.
 */
export const FAILURES = {
  // Opening a note: the reader (Sources/page-reader's `PageFailure`), its worker, and the page.
  open: {
    unsupported: ({ name }) => `“${name}” is not a note that Ink Pages can read, so the file was not changed. Open a note made on the tablet.`,
    // A note whose pages cannot be read, and whose header names a tablet model the reader does not know (#928).
    damaged: ({ name, check }) => (check?.problem === 'unknownModel'
      ? `“${name}” cannot be opened. ${capital(problem(check))}. ${UNCHANGED} Open it on the tablet.`
      : `“${name}” is damaged and cannot be opened. ${UNCHANGED} Open it on the tablet to check it.`),
    noDrawing: ({ name }) => `“${name}” has typed text, which Ink Pages cannot show in the browser yet. Open it on the tablet.`,
    unreadable: ({ name }) => `“${name}” could not be read. Check that the file is still there, then open it again.`,
    tooLarge: ({ name }) => `“${name}” is larger than 512 MB, the most this page can open. ${UNCHANGED} Open a smaller note.`,
    start: () => 'Ink Pages could not start. Reload this page and open the note again.',
    stopped: ({ name }) => `Ink Pages stopped while it opened “${name}”. ${UNCHANGED} Open the note again.`,
  },
  // Drawing one page of the open note.
  page: {
    unsupported: () => `Ink Pages cannot read this page. ${UNCHANGED} Look at it on the tablet.`,
    damaged: () => `This page is damaged and cannot be shown. ${UNCHANGED} Look at it on the tablet.`,
    noDrawing: () => 'This page has typed text, which Ink Pages cannot show in the browser yet. Look at it on the tablet.',
    stopped: () => `Ink Pages stopped while it drew this page. ${UNCHANGED} Open the note again.`,
  },
  // Selecting on a page (#459): why its elements cannot be selected, the reader's cause (`unselectable`), else the
  // failure of the call.
  select: {
    unreadableRecord: ({ page }) => `Page ${number.format(page)} is Read-Only: Ink Pages cannot read one of its elements, so nothing on it can be selected. ${UNCHANGED} To change this page, edit it on the tablet.`,
    damaged: () => 'Ink Pages could not read what is on this page, so nothing on it can be selected. You can still read it.',
    unsupported: () => 'Ink Pages cannot read what is on this page, so nothing on it can be selected. You can still read it.',
    noDrawing: () => 'Ink Pages cannot read what is on this page, so nothing on it can be selected. You can still read it.',
    stopped: () => 'Ink Pages stopped while it read this page, so nothing was selected. Open the note again.',
  },
  // The notes kept in Brave (`library.js`) and their space.
  library: {
    waiting: ({ name }) => `“${name}” has edits waiting, so it stays until they are sent. Turn its connection on in Settings to send them.`,
    gone: ({ name }) => `“${name}” is no longer kept in Ink Pages. Open the file again.`,
    full: ({ name }) => `Ink Pages could not keep a copy of “${name}”: there is no space left for it. The note is open. To free space, remove a note you no longer need.`,
    notKept: ({ name }) => `Ink Pages could not keep a copy of “${name}”. The note is open; open it again to keep it.`,
    // Keep This Copy of two copies of a note changed on both sides (#909).
    sending: ({ name }) => `“${name}” has an edit on its way, so nothing changed. Wait until it is sent, then try again.`,
  },
  // What every connection gives alike (`connection.js`), in the connection's own name.
  connection: {
    gone: ({ place }) => `${capital(place)} no longer has that note. Reload the list.`,
    signedOut: ({ place }) => `${capital(place)} ended the session. Sign in again in Settings; the edits waiting stay here.`,
    unreachable: ({ place }) => `${capital(place)} did not answer. Check that it can be reached, then try again.`,
    failed: ({ place }) => `Ink Pages could not reach ${place}. Try again.`,
  },
  // An edit that was not sent or not applied: the queue's reasons (`queue.js`) and a whole note's save (`save.js`).
  edit: {
    changed: ({ name, place }) => `“${name}” changed on ${place} too, so Ink Pages kept both copies and sent nothing. Open the newer copy and make the edit again there.`,
    unknownBase: ({ name, place }) => `This edit was made on a copy of “${name}” that Ink Pages no longer knows, and ${place} has the note as it is kept here, so nothing was sent. Make the edit again.`,
    gone: ({ name, place }) => `${capital(place)} no longer has “${name}”, so the edit was not sent. Its copy stays here; choose Save Backups… to keep it as a file.`,
    invalid: ({ name, place }) => `${capital(place)} could not apply this edit to “${name}”, so nothing changed there. Try again.`,
    unknown: ({ name, place }) => `${capital(place)} did not say whether this edit reached “${name}”. Check the note on ${place}, and make the edit again if it is missing.`,
    'missing-page': ({ name }) => `The page of this edit is no longer in “${name}”, so it was not sent. Make the edit again on the page you want.`,
    'missing-element': ({ name }) => `What this edit changes is no longer on its page of “${name}”, so it was not sent. Make the edit again.`,
    // A move or a removal made on a page with no lasting name, or of an element that shares its box with another (#892).
    noTarget: ({ name, place }) => `Ink Pages cannot tell ${place} what you changed in “${name}”, so nothing changed. Change it on ${place}.`,
    'refused-before': ({ name }) => `An earlier edit of the same part of “${name}” was not applied, so this one was not sent. Make both edits again.`,
    partly: ({ name, place }) => `Only part of this edit reached “${name}” on ${place}, so the page shows the note as ${place} has it now. Make the rest of the edit again.`,
    // A move or a resize that the tablet applied but that also moved or took other ink of its page (#701).
    inkMoved: ({ name, place }) => `${capital(place)} also moved other ink on this page of “${name}”, so Ink Pages put the note back as it was. Make this change on ${place}.`,
    inkMovedKept: ({ name, place }) => `${capital(place)} also moved other ink on this page of “${name}”, and Ink Pages could not put the note back. To get the note as it was, choose Save Backups… on the first screen.`,
    signedOut: ({ place }) => `${capital(place)} ended the session, so the edits wait here. Sign in again in Settings.`,
    'no-note-open': ({ name, place }) => `No note is open on ${place}, so the edits wait here. Open “${name}” there, then come back to Ink Pages.`,
    // A note of another model than the Manta, the Nomad first (#923): its edits are never sent.
    copyOnly: ({ name }) => `“${name}” was made on a model Ink Pages is not tested on yet, so it writes the edits only into a copy and never into the note. Choose Download a Copy to get “${COPY.copyName(name)}”.`,
    copyChanged: ({ name }) => `“${name}” was updated just as you made this edit, so the edit was not kept. Make it again.`,
    notSaved: () => 'Ink Pages could not keep this edit, so it was not sent. Reload this page and make the edit again.',
    editingOff: () => 'Editing is not turned on, so this edit was not kept. Make the edit again and choose Turn On Editing.',
    backup: ({ name }) => `Ink Pages could not keep a backup of “${name}”, so nothing was sent. Free some space, then try again.`,
    notSent: ({ name, place }) => `“${name}” was not replaced on ${place}, and it is as it was. Try again.`,
    // A template change adds a page at the end to store the template, and takes it out after (#337); an
    // edit that stopped in between can leave it.
    pageLeft: ({ name, place, page }) => `An edit that stopped left an empty page in “${name}” on ${place}: page ${number.format(page)}, the last one. To remove it, open “${name}” on ${place}, go to page ${number.format(page)} and delete that page.`,
  },
  // A whole note sent to a connection (#504), through `save.js`: its `SaveError` kinds.
  send: {
    notSent: ({ name, place }) => `“${name}” was not sent to ${place}, and nothing was left there. Try again.`,
    unknown: ({ name, place }) => `${capital(place)} did not say whether “${name}” arrived. Look for it in the list, and send it again if it is missing.`,
  },
  // An export of what the page shows (#901): a page as a PNG, the note as a PDF or as text.
  export: {
    damaged: ({ name }) => `Ink Pages could not read “${name}” to export it, so nothing was downloaded or copied. ${UNCHANGED} Open the note again, then try again.`,
    stopped: ({ name }) => `Ink Pages stopped while it exported “${name}”, so nothing was downloaded or copied. ${UNCHANGED} Try again.`,
  },
  // Export Notes (#914): why one note is not in the file, and why there is no file.
  notes: {
    damaged: ({ name }) => `“${name}” is damaged. Open it on the tablet to check it.`,
    unsupported: ({ name }) => `“${name}” has a part that Ink Pages cannot read. Look at it on the tablet.`,
    noDrawing: ({ name }) => `“${name}” has typed text, which Ink Pages cannot draw yet. Export it as a note file.`,
    unreadable: ({ name }) => `“${name}” could not be read from Ink Pages' own copy. Open the note again.`,
    gone: ({ name }) => `“${name}” is no longer kept in Ink Pages. Open the file again.`,
    noPage: ({ name }) => `No page of “${name}” can be drawn. Export it as a note file.`,
    stopped: ({ name }) => `Ink Pages stopped while it read “${name}”. Export it again.`,
    zipFull: () => 'The notes are larger than one ZIP file can hold, 4 GB, so nothing was downloaded. Select fewer notes.',
    failed: () => 'Ink Pages could not make the file, so nothing was downloaded. Your notes did not change. Try again.',
  },
  // Bringing a version back (#515), and the kinds of save.js.
  versions: {
    waiting: ({ name }) => `“${name}” has edits waiting, so no version was brought back. Wait until they are sent, or undo them, then try again.`,
    cannot: ({ name, place }) => `Ink Pages cannot replace a whole note on ${place} yet, so “${name}” stays as it is. Open the version to look at it.`,
    changed: ({ name, place }) => `“${name}” changed on ${place} meanwhile, so no version was brought back. Open the note again, then try again.`,
    gone: ({ name }) => `That version of “${name}” is no longer kept. Close this list and open it again.`,
    damaged: ({ name }) => `That version of “${name}” is damaged, so nothing changed. Choose another version.`,
    backup: ({ name }) => `Ink Pages could not keep “${name}” as it is now, so nothing changed. Free some space, then try again.`,
    notSent: ({ name }) => `The version was not brought back, and “${name}” is as it was. Try again.`,
    unknown: ({ name, place }) => `${capital(place)} did not say whether it has the version. Check “${name}” on ${place}, then try again.`,
  },
  // The comparison of two copies of a note changed on both sides (#909), its choices, and the kinds of save.js.
  compare: {
    gone: ({ name }) => `The two copies of “${name}” are one note again, so nothing changed. Close this and look at the list.`,
    sending: ({ name }) => `“${name}” has an edit on its way, so nothing changed. Wait until it is sent, then try again.`,
    doubt: ({ name, place }) => `${capital(place)} did not say whether it has an edit of “${name}”, so nothing changed. Check the note on ${place}, then try again.`,
    waiting: ({ name, place }) => `The copy of “${name}” on ${place} has an edit waiting, which this choice would lose, so nothing changed. Wait until it is sent, or choose Keep Both.`,
    cannot: ({ name, place }) => `Ink Pages cannot replace a whole note on ${place} yet, so “${name}” stays as it is. Choose Keep Both to keep your edits.`,
    changed: ({ name, place }) => `“${name}” changed on ${place} again meanwhile, so nothing changed there. Open the note from the list to see the newest copy.`,
    unwritten: ({ name, place }) => `Ink Pages cannot write every edit of your copy of “${name}” yet, so it did not replace the note on ${place}. Choose Keep Both to keep your edits.`,
    damaged: ({ name }) => `One of the two copies of “${name}” is damaged, so Ink Pages cannot compare them. Both copies stay. Open the note on the tablet to check it.`,
    unsupported: ({ name }) => `Ink Pages cannot read one of the two copies of “${name}”, so it cannot compare them. Both copies stay. Look at the note on the tablet.`,
    noDrawing: ({ name }) => `One of the two copies of “${name}” has typed text, which Ink Pages cannot show in the browser yet. Both copies stay. Look at the note on the tablet.`,
    unreadable: ({ name }) => `Ink Pages could not read its own copy of “${name}”. Both copies stay. Close this, then try again.`,
    stopped: ({ name }) => `Ink Pages stopped while it compared the two copies of “${name}”. Both copies stay. Try again.`,
    backup: ({ name }) => `Ink Pages could not keep a backup of “${name}”, so nothing changed. Free some space, then try again.`,
    notSent: ({ name, place }) => `“${name}” was not replaced on ${place}, and both copies stay as they were. Try again.`,
    unknown: ({ name, place }) => `${capital(place)} did not say whether it has the new copy of “${name}”. Check the note on ${place}; both copies stay here.`,
  },
  // Print (#939): the pages drawn for the paper; a page that cannot be drawn is named by its row of `page`.
  print: {
    noPage: ({ name }) => `No page of “${name}” can be drawn, so nothing was printed. ${UNCHANGED} Look at it on the tablet.`,
    stopped: ({ name }) => `Ink Pages stopped while it prepared “${name}” to print, so nothing was printed. Open the note again, then choose Print… again.`,
  },
  // Join with Another Note (#338): the open note's copy, as Download a Copy makes it, then the other note of `other`.
  join: {
    unsupported: ({ name, other }) => `“${other}” is not a note that Ink Pages can read, so it was not joined with “${name}”. Nothing was downloaded. Choose a note made on the tablet.`,
    damaged: ({ name, other }) => `Ink Pages could not make one note of “${name}” and “${other}” that passes its check, so nothing was downloaded. Neither note changed. Open the notes on the tablet to check them.`,
    noDrawing: ({ name, other }) => `Ink Pages could not make one note of “${name}” and “${other}” that passes its check, so nothing was downloaded. Neither note changed. Open the notes on the tablet to check them.`,
    unreadable: ({ other }) => `“${other}” could not be read, so nothing was downloaded. Check that the file is still there, then try again.`,
    stopped: ({ name, other }) => `Ink Pages stopped while it joined “${name}” and “${other}”, so nothing was downloaded. Neither note changed. Try again.`,
  },
  // Turn a page between portrait and landscape (#341): the note replaced through `save.js`, its kinds, and the reader's.
  turn: {
    waiting: ({ name }) => `“${name}” has edits waiting, so the page was not turned. Turn it once they are sent.`,
    computer: ({ name }) => `Ink Pages turns a page only in a note it saves to the tablet, so the page was not turned. Open “${name}” from the tablet to turn it.`,
    cannot: ({ name, place }) => `Ink Pages cannot replace a whole note on ${place} yet, so the page of “${name}” was not turned.`,
    changed: ({ name, place }) => `“${name}” changed on ${place} meanwhile, so the page was not turned. Open the note again, then try again.`,
    gone: ({ name }) => `“${name}” is no longer kept in Ink Pages, so the page was not turned. Open the file again.`,
    backup: ({ name }) => `Ink Pages could not keep a backup of “${name}”, so the page was not turned. Free some space, then try again.`,
    notSent: ({ name, place }) => `The page was not turned, and “${name}” is as it was on ${place}. Try again.`,
    unknown: ({ name, place }) => `${capital(place)} did not say whether it has “${name}” with the page turned. Check the note on ${place}, then open it again.`,
    stopped: ({ name }) => `Ink Pages could not turn the page of “${name}” and check the result, so nothing changed. Open the note again, then try again.`,
  },
  // Pages with Background (#340): the note replaced through `save.js`, as a turned page is, and the reader's own failures.
  backgrounds: {
    waiting: ({ name }) => `“${name}” has edits waiting, so no page was added. Add the pages once they are sent.`,
    computer: ({ name }) => `Ink Pages adds pages only to a note it saves to the tablet, so no page was added. Open “${name}” from the tablet to add them.`,
    cannot: ({ name, place }) => `Ink Pages cannot replace a whole note on ${place} yet, so no page was added to “${name}”.`,
    changed: ({ name, place }) => `“${name}” changed on ${place} meanwhile, so no page was added. Open the note again, then add the pages again.`,
    gone: ({ name }) => `“${name}” is no longer kept in Ink Pages, so no page was added. Open the file again.`,
    backup: ({ name }) => `Ink Pages could not keep a backup of “${name}”, so no page was added. Free some space, then try again.`,
    notSent: ({ name, place }) => `No page was added, and “${name}” is as it was on ${place}. Try again.`,
    unknown: ({ name, place }) => `${capital(place)} did not say whether it has “${name}” with the new pages. Check the note on ${place}, then open it again.`,
    stopped: ({ name }) => `Ink Pages could not add the pages to “${name}” and check the result, so nothing changed. Open the note again, then try again.`,
  },
  // Download a Copy (#887): the reader's `copy`, which reads its copy back and checks it before the download.
  copy: {
    damaged: ({ name }) => `Ink Pages could not make a copy of “${name}” that passes its check, so nothing was downloaded. The note and its edits waiting did not change. Open the note again, then try again.`,
    stopped: ({ name }) => `Ink Pages stopped while it made a copy of “${name}”, so nothing was downloaded. The note and its edits waiting did not change. Open the note again, then try again.`,
  },
}

/**
 * The part of Help (`HELP` of help.js) with the longer answer of a failure (#910), by its connection's route or its
 * group, then its kind. A kind that is not here is answered whole by its own sentence. `help.test.mjs` checks each.
 */
export const LONGER = {
  tablet: Object.fromEntries(['unreachable', 'wrong-code', 'expired', 'locked', 'not-the-tablet', 'refused', 'unpaired', 'signedOut', 'in-doubt', 'no-answer'].map((kind) => [kind, 'tablet'])),
  cloud: Object.fromEntries(['site-refused', 'blocked', 'signedOut'].map((kind) => [kind, 'cloud'])),
  library: { full: 'space', waiting: 'space' },
  edit: { changed: 'both', copyOnly: 'models' },
}
/** The part of each sentence said that has one: the page shows sentences, and asks this for Learn More. */
const parts = new Map()
const longer = (group, kind, sentence) => {
  const part = LONGER[group]?.[kind]
  if (part) parts.set(sentence, part)
  return sentence
}
export const helpPart = (sentence) => parts.get(sentence) ?? null

/** A connection's own sentence for `kind`, else the one every connection gives, in its own name. */
function connectionSaid(kind, route) {
  const own = CONNECTIONS[route]?.failures
  if (own && Object.hasOwn(own, kind)) return longer(route, kind, own[kind])
  const row = Object.hasOwn(FAILURES.connection, kind) ? FAILURES.connection[kind] : FAILURES.connection.failed
  return longer(route, kind, row({ place: placeTitle(route) }))
}

/** The row of `kind` in `group`, else the group's own `fallback`, said with `facts`. */
const said = (group, kind, fallback, facts) => longer(group, kind, (Object.hasOwn(FAILURES[group], kind) ? FAILURES[group][kind] : FAILURES[group][fallback])(facts))

/**
 * What an insert adds, for the name of its edit: `picture` or `text` when every element is one, else `ink` (a shape, a
 * table, pasted ink, #351).
 */
export const insertKind = (elements) => (['picture', 'text'].find((kind) => elements.every((one) => one.kind === kind)) ?? 'ink')
/** The name of an insert that also removes its target: a Convert to Text that replaces the ink (#342). */
const CONVERTED = 'converted'
/** What an edit's `change` inserts, for the name of its edit: `insertKind`, `CONVERTED`, or false for no insert. */
export const insertedBy = (change) => Array.isArray(change?.insert) && (Array.isArray(change.remove) ? CONVERTED : insertKind(change.insert))

/** The name of an insert's edit, by `insertKind` or `CONVERTED`. */
const INSERT_NAMES = { picture: 'Insert Picture', text: 'Insert Text', ink: 'Insert Ink', [CONVERTED]: 'Convert to Text' }

export const COPY = {
  title: (name) => `${name} - Ink Pages`,
  // «Read-Only» only on a note Ink Pages cannot edit (#898): one whose connection is gone, or one it never writes (#891).
  // Each part by its name, so a narrow window lets the note's place go first (#919).
  place: (page, pages, route, readOnly = true) => [
    { part: 'number', words: `Page ${number.format(page + 1)} of ${number.format(pages)}` },
    readOnly && { part: 'state', words: 'Read-Only' }, { part: 'where', words: placeName(route) },
  ].filter(Boolean),
  opening: (name) => `Opening “${name}”…`,
  page: (page) => `Page ${number.format(page + 1)}`,
  percent: (step) => percent.format(step),
  smallest: (step) => `Zoom Out: ${percent.format(step)} is the smallest size`,
  largest: (step) => `Zoom In: ${percent.format(step)} is the largest size`,
  zoomOut: 'Zoom Out',
  zoomIn: 'Zoom In',
  pagesTitle: 'Pages',
  // The page list's selection of several pages (#920): what a selected page's name adds, and the count said.
  pageSelected: 'Selected',
  pagesSelected: (count) => `${number.format(count)} pages selected`,
  resultsTitle: 'Results',
  pageList: 'Page List',
  resultList: 'Result List',
  // The side list's other view (#331): the note's Headings, with a level of 1 to 4.
  headingsTitle: 'Headings',
  headingList: 'Heading List',
  noHeadings: 'This note has no Headings.',
  headingsFailed: 'The Headings of this note cannot be read. Its pages still show; look at the Headings on the tablet.',
  heading: (level, words, page) => `Heading ${number.format(level)}, ${words ?? 'handwriting not recognized'}, page ${number.format(page + 1)}`,
  // The side list's third view (#349): the note's five-star marks, as the tablet's Stars list.
  starsTitle: 'Stars',
  starList: 'Star List',
  noStars: 'This note has no Stars.',
  starsFailed: 'The Stars of this note cannot be read. Its pages still show; look at the Stars on the tablet.',
  starMark: (words, page) => `Star, ${words ?? 'handwriting not recognized'}, page ${number.format(page + 1)}`,

  noWords: 'No recognized words',
  wordsNotRead: 'Its words could not be read',
  templateMissing: 'Template not shown',

  // A note whose edits go only into a copy (#923) says why when it opens.
  copyOnly: (name) => FAILURES.edit.copyOnly({ name }),
  readOnly: (check) => `${capital(problem(check))}, so Ink Pages never writes this note. You can still read it and find words in it.`,
  // Each page whose elements cannot be read is named with the record's place and kind, and no word of the note (#459).
  // `unselectable` is null when the pages could not be read for it: then nothing is said to be fine.
  checked: (check, unselectable = []) => (check.problem || unselectable?.length !== 0
    ? `Check Note: ${[check.problem && `${problem(check)}. Ink Pages never writes this note.`,
      unselectable === null ? 'Ink Pages could not check what can be selected on each page.' : unreadable(unselectable)]
      .filter(Boolean).map((part, at) => (at === 0 ? part : capital(part))).join(' ')}`
    : 'Check Note: no problem found.'),

  oneNote: 'Drop one note at a time.',
  // Each failure's sentence, from the one table above (#897).
  failure: (kind, name, check = null) => said('open', kind, 'stopped', { name, check }),
  pageFailure: (kind) => said('page', kind, 'stopped', {}),

  // A note changed on both sides is two kept notes, and an ended session keeps the edits waiting (#360):
  // that comes first, so a narrow row still shows it.
  kept: ({ size: bytes, opened, edits, signIn, conflict, route, notDownloaded }) => [
    signIn && `${CONNECTIONS[route]?.signIn ?? 'Sign in again'} to send ${counted(edits, 'edit')}`,
    // A note only on this computer keeps its edits until a downloaded copy holds them (#683).
    notDownloaded && `${capital(counted(edits, 'edit'))} not downloaded`,
    conflict?.side === 'edited' && 'Two copies: changed on both sides',
    conflict?.side === 'place' && `Two copies: the newer one from ${placeTitle(route)}`,
    size(bytes), `Opened ${when.format(opened)}`, !signIn && edits > 0 && (route === 'computer' ? !notDownloaded && `${capital(counted(edits, 'edit'))} downloaded` : `${counted(edits, 'edit')} waiting`),
  ].filter(Boolean).join(' · '),
  space: ({ notes, backups, edits, usage }) => [
    `${capital(counted(notes, 'note'))}, ${counted(backups, 'backup')} and ${counted(edits, 'edit')} waiting.`,
    usage === null ? '' : ` Brave counts ${size(usage)} for Ink Pages.`,
  ].join(''),
  noBackups: 'Save Backups: there is no backup yet',
  savingBackups: 'Saving Backups…',
  // A note's versions (#515): its backups, by when each was kept.
  versions: 'Versions…',
  versionsOf: (name) => `Versions of “${name}”…`,
  versionsTitle: (name) => `Versions of “${name}”`,
  versionsDetail: 'Ink Pages keeps the note as it was before each edit it sends. Bringing a version back keeps the present note as a version first.',
  noVersions: 'There is no version of this note yet.',
  version: ({ made, size: bytes, before }) => [when.format(made), size(bytes), ...(before ? [`Kept when you brought back ${when.format(before)}`] : [])].join(' · '),
  openVersion: 'Open',
  openVersionOf: (made) => `Open the version of ${when.format(made)}`,
  bringBack: 'Bring Back',
  bringBackOf: (made) => `Bring back the version of ${when.format(made)}`,
  /** The name of a version opened as a note of its own: «Garden, 2026-12-23 09-11.note», in this computer's time. */
  versionName: (name, made) => {
    const date = new Date(made)
    const [day, time] = [[date.getFullYear(), date.getMonth() + 1, date.getDate()], [date.getHours(), date.getMinutes()]]
      .map((parts) => parts.map((part) => String(part).padStart(2, '0')).join('-'))
    return `${name.replace(/\.note$/i, '')}, ${day} ${time}.note`
  },
  versionBack: (made) => `The version of ${when.format(made)} is the note again. The note as it was is now the first version in this list.`,
  versionFailure: (kind, { name, route }) => said('versions', kind, 'notSent', { name, place: placeTitle(route) }),
  // The two copies of a note changed on both sides, side by side (#909): only the pages that differ, with their kinds
  // of change, as the core's `PageDifference.Kind` names them; `test/compare.test.mjs` checks each kind has its words.
  compare: 'Compare…',
  compareOf: (name) => `Compare the two copies of “${name}”…`,
  compareTitle: (name) => `Two Copies of “${name}”`,
  compareDetail: (name, route) => `“${name}” changed in Ink Pages and on ${placeTitle(route)}. Only the pages that differ are listed. Nothing changes until you choose.`,
  compareYours: 'Your Copy',
  compareYoursDetail: (edits) => (edits === 0 ? 'As Ink Pages kept it' : `With your ${counted(edits, 'edit')} not sent`),
  compareTheirs: (route) => `Newer, on ${placeTitle(route)}`,
  compareTheirsDetail: 'As Ink Pages read it there',
  comparing: 'Comparing the two copies…',
  compareCount: (count) => (count === 0 ? 'No page differs between the two copies.' : `${capital(counted(count, 'page'))} ${count === 1 ? 'differs' : 'differ'}.`),
  changeKinds: {
    onlyFirst: () => 'Only in your copy',
    onlySecond: (route) => `Only on ${placeTitle(route)}`,
    moved: () => 'Moved to another place',
    ink: () => 'Ink changed',
    text: () => 'Text boxes changed',
    marks: () => 'Headings, keywords or links changed',
    template: () => 'Template changed',
    orientation: () => 'Turned to another orientation',
    words: () => 'Recognized words changed',
  },
  changes: (kinds, route) => kinds.map((kind) => COPY.changeKinds[kind]?.(route) ?? 'Changed').join(' · '),
  comparedPage: (page, yours, route) => `Page ${number.format(page + 1)} ${yours ? 'of your copy' : `on ${placeTitle(route)}`}`,
  notIn: (yours, route) => (yours ? 'Not in your copy' : `Not on ${placeTitle(route)}`),
  pictureFailed: 'No picture of this page',
  addPage: 'Add as New Page',
  // Each name starts with the words the button shows, so a person who says them reaches it.
  addPageOf: (page, route) => `Add as new page on ${placeTitle(route)}: page ${number.format(page + 1)} of your copy`,
  pageAdded: (page, at, route) => `Page ${number.format(page + 1)} of your copy is now page ${number.format(at + 1)} on ${placeTitle(route)}. No other page there changed.`,
  compareRefusals: {
    pageSize: () => 'This page has another size than the pages of the other copy, so it cannot be added there. Nothing changed.',
    storage: () => 'The two copies were saved by two versions of the tablet\'s software, which store pages in two ways, so this page cannot be added. Nothing changed. Open and save the note on the tablet, then compare again.',
    samePages: () => 'The other copy already holds this page, so it was not added. Nothing changed.',
    unmeasured: () => 'Ink Pages cannot add this page yet: it is a landscape page, a page another note links to, or a page of another model than the Manta. Nothing changed. Copy it on the tablet.',
  },
  compareRefused: (refusal) => (COPY.compareRefusals[refusal] ?? COPY.compareRefusals.unmeasured)(),
  compareUnwritten: (count, route) => `Ink Pages cannot write ${count === 1 ? 'one of your edits' : `${number.format(count)} of your edits`} into a copy yet, so your copy shows without ${count === 1 ? 'it' : 'them'} and cannot replace the note on ${placeTitle(route)}. Keep Both keeps every edit.`,
  keepThisCopy: 'Keep This Copy',
  keepYoursOf: (name) => `Keep this copy of “${name}”, yours`,
  keepTheirsOf: (name, route) => `Keep this copy of “${name}”, the one on ${placeTitle(route)}`,
  keepBothDetail: (name, route) => `Keep Both keeps your copy as “${COPY.copyName(name)}”, a note of this computer with your edits, and the note on ${placeTitle(route)} as it is.`,
  compareClose: 'Close',
  keepYoursTitle: (name, route) => `Replace “${name}” on ${placeTitle(route)} with your copy?`,
  keepYoursDetail: (route) => `The note on ${placeTitle(route)} gets your copy and your edits. Ink Pages keeps the copy that was there as a version of the note, which Versions… shows.`,
  keepTheirsTitle: (route) => `Keep the copy on ${placeTitle(route)} and remove yours?`,
  keepTheirsDetail: 'Your copy leaves the list. Ink Pages keeps it, with your edits, as a version of the note, which Versions… shows.',
  keptYours: (name, route) => `“${name}” on ${placeTitle(route)} is now your copy. The copy that was there is its newest version.`,
  keptTheirs: (name, route) => `“${name}” is the copy on ${placeTitle(route)} now. Your copy is its newest version.`,
  keptBoth: (name, route) => `Both copies stay: “${COPY.copyName(name)}” is a note of this computer with your edits, and “${name}” is the note on ${placeTitle(route)}.`,
  compareFailure: (kind, { name, route }) => said('compare', kind, 'notSent', { name, place: placeTitle(route) }),
  // Export Notes (#914): the notes chosen, in one ZIP file, and what the file does not hold as the note is.
  exportNotes: 'Export Notes…',
  exportNotesTitle: 'Export Notes',
  exportForm: 'Format',
  exportForms: { note: 'Note Files', pdf: 'PDF', text: 'Text' },
  exportChanged: 'Only notes changed since the last export in this format',
  exportAll: 'Select All',
  exportGo: 'Export',
  exportSelected: (count, notes) => `${capital(counted(count, 'note'))} of ${number.format(notes)} selected`,
  exportNoneChanged: 'No note changed since the last export in this format.',
  exportProgress: (done, notes, name) => `Note ${number.format(done + 1)} of ${number.format(notes)}: ${name}`,
  exportsName: (date) => `Ink Pages notes ${date.toISOString().slice(0, 10)}.zip`,
  exportedNotes: (count, file) => `${capital(counted(count, 'note'))} ${count === 1 ? 'is' : 'are'} in ${file}.`,
  exportedNone: 'No note could be exported, so nothing was downloaded.',
  exportFailed: (count) => `${capital(counted(count, 'note'))} ${count === 1 ? 'is' : 'are'} not in the file:`,
  exportRenamed: (count) => `${count === 1 ? 'One name was' : `${number.format(count)} names were`} changed, as a folder cannot hold ${count === 1 ? 'it' : 'them'}:`,
  exportRename: ({ name, file }) => `“${name}” is ${file}`,
  exportPartly: (count) => `${count === 1 ? 'One note is' : `${number.format(count)} notes are`} not whole in the file:`,
  exportPart: ({ name, pages, edits }) => `“${name}” is without ${list.format([
    ...(pages.length > 0 ? [ofPages(pages.map(({ page }) => page))] : []), ...(edits > 0 ? [counted(edits, 'edit waiting', 'edits waiting')] : [])])}`,
  exportNotRecorded: 'Ink Pages could not keep which notes it exported, so the next export offers them again.',
  notesFailure: (kind, name) => said('notes', kind, 'stopped', { name }),
  backupsName: (date) => `Ink Pages backups ${date.toISOString().slice(0, 10)}.zip`,
  removeNote: (name) => `Remove “${name}”…`,
  // Send a whole note to a connection (#504): it never replaces a note there without asking.
  sendNote: (name, route) => `Send “${name}” to ${placeTitle(route)}…`,
  sendTitle: (name, route) => `Send “${name}” to ${placeTitle(route)}`,
  sendDetail: 'Ink Pages puts a copy of the note in this folder. It never replaces a note there without asking.',
  folderName: (folder) => folder || 'Note',
  sendTaken: (name, folder) => `A note named “${name}” is already in ${inFolder(folder)}`,
  sendTakenDetail: (copy, canReplace) => `Keep Both sends this note as “${copy}”, and the note that is there stays.${canReplace ? ' Replace puts this note in its place.' : ''}`,
  keepBoth: 'Keep Both',
  send: 'Send',
  sending: (name, route) => `Sending “${name}” to ${placeTitle(route)}…`,
  sendBusy: (name, route) => `“${name}” is still being sent to ${placeTitle(route)}. Wait for it to end.`,
  sent: (name, folder, route) => `“${name}” is now in ${inFolder(folder)} on ${placeTitle(route)}.`,
  sentAlready: (name, folder, route) => `“${name}” is already in ${inFolder(folder)} on ${placeTitle(route)}, the same note, so nothing was sent.`,
  sendFailed: (kind, name, route) => said('send', kind, 'notSent', { name, place: placeTitle(route) }),
  removeTitle: (name) => `Remove “${name}” from Ink Pages?`,
  removeDetail: (backups) => `${backups === 0 ? 'Its copy and its words leave' : `Its copy, its words and its ${counted(backups, 'backup')} leave`} Brave. The file on this computer stays.`,
  libraryFailure: (kind, name) => said('library', kind, 'notKept', { name }),
  lastNoteGone: (name) => `Ink Pages could not open “${name}” again. Choose a note in the list, or open a file.`,

  // Download a Copy (#887): the file's name, and the dialog that names each edit the copy cannot hold.
  copyName: (name) => `${name.replace(/\.note$/i, '')} copy.note`,
  copyFailure: (kind, name) => said('copy', kind, 'stopped', { name }),
  downloadedNotKept: (name) => `The copy of “${name}” was downloaded, but Ink Pages could not keep that it was, so the note still says Not Downloaded. Download a Copy again.`,
  // Download a Copy's list (#901), what an export leaves out, named before it, and the pages not read (#941).
  downloads: { note: 'Note File', joined: 'Joined with Another Note…', png: 'This Page as PNG', pdf: 'Note as PDF', selectedPdf: 'Selected Pages as PDF', text: 'Note as Text', copyText: 'Copy Text of Note' },
  exportName: (name, kind, page = 0) => {
    const base = name.replace(/\.note$/i, '')
    return kind === 'png' ? `${base} page ${number.format(page + 1)}.png` : `${base}.${kind === 'pdf' ? 'pdf' : 'txt'}`
  },
  exportFailure: (kind, name) => said('export', kind, 'stopped', { name }),
  // Join with Another Note (#338): the name of the note it downloads, what a screen reader hears, and why the core
  // refused the two notes, by the core's `PageTransferRefusal`.
  joinedName: (name, other) => `${name.replace(/\.note$/i, '')} and ${other.replace(/\.note$/i, '')}.note`,
  joined: (file, name, count, other, otherCount) => `“${file}” was downloaded: ${pagesOf(count)} of “${name}”, then ${pagesOf(otherCount)} of “${other}”. Neither note changed.`,
  joinRefusals: {
    pageSize: ({ name, other }) => `“${other}” has pages of another size than “${name}”, as it was made on another tablet model, so the two notes cannot be joined. Nothing was downloaded. Choose a note made on the same model.`,
    storage: ({ name, other }) => `“${other}” and “${name}” were saved by two versions of the tablet's software, which store pages in two ways, so Ink Pages cannot join them yet. Nothing was downloaded. Open and save both notes on the tablet, then try again.`,
    samePages: ({ name, other }) => `“${other}” holds pages of “${name}” itself, as a copy of the same note does, so the two notes cannot be joined. Nothing was downloaded. Choose another note.`,
    unmeasured: ({ name, other }) => `“${name}” or “${other}” has a page that Ink Pages cannot join yet: a landscape page, a page another note links to, or a note made on another model than the Manta. Nothing was downloaded. Join them on the tablet.`,
  },
  joinRefused: (refusal, name, other) => COPY.joinRefusals[refusal]({ name, other }),
  joinFailure: (kind, name, other) => said('join', kind, 'stopped', { name, other }),
  exportWithoutTitle: (name, count) => `Download “${name}” without ${count === 1 ? 'one part' : `${number.format(count)} parts`}?`,
  exportWithoutDetail: (count) => `Ink Pages cannot draw ${count === 1 ? 'it yet, so the download leaves it' : 'them yet, so the download leaves them'} out. The note and its edits waiting do not change.`,
  pageLeftOut: ({ page, kind }) => `Page ${number.format(page + 1)}: ${COPY.pageFailure(kind)}`,
  nothingExported: (name) => `No page of “${name}” can be drawn, so nothing was downloaded. Look at the note on the tablet.`,
  unreadLine: (page) => `[Page ${number.format(page + 1)}: no recognized words]`,
  textCopied: (name) => `The text of “${name}” was copied.`,
  unwrittenTitle: (name, count) => `Download a copy of “${name}” without ${count === 1 ? 'one edit' : `${number.format(count)} edits`}?`,
  unwrittenDetail: (count) => `Ink Pages cannot write ${count === 1 ? 'this edit' : 'these edits'} into a file yet. ${count === 1 ? 'It stays' : 'They stay'} waiting, and the note does not change.`,
  /** An edit the copy does not hold, by the reader's `kind`, on `page` from 0, or null when no page is known. */
  unwritten: ({ kind, page }) => {
    const on = page === null ? '' : ` on page ${number.format(page + 1)}`
    return {
      move: `A move, resize or turn${on}`,
      delete: `A deletion${on}`,
      change: page === null ? 'A change of the pages of the note' : `A change${on}`,
      missing: 'An edit of something that is no longer in the note',
      readOnly: `An edit${on}: Ink Pages never writes this note`,
      insert: `A picture${on}`,
    }[kind] ?? `An edit${on}`
  },
  downloadAnyway: 'Download Anyway',
  // Print (#939): every page drawn before the print window, with its progress, and each page not drawn whole named first.
  print: 'Print…',
  printingTitle: (name) => `Preparing “${name}” to print`,
  printingCount: (done, pages) => `Page ${number.format(done + 1)} of ${number.format(pages)}`,
  printFailure: (kind, name) => said('print', kind, 'stopped', { name }),
  unprintedTitle: (name, count) => `Print “${name}” with ${count === 1 ? 'one page' : `${number.format(count)} pages`} not drawn whole?`,
  /** `left`: a page that cannot be drawn is among them; `bare`: one drawn without its template is; `edits`: one with an edit not drawn yet is. */
  unprintedDetail: ({ left, bare, edits }) => `${[left && 'A page that cannot be drawn is not printed.', bare && 'A page without its template is printed without it.', edits && 'An edit that Ink Pages cannot draw yet is not on the paper.'].filter(Boolean).join(' ')} The note does not change.`,
  /** A page not drawn whole for the paper: `kind`, why it could not be drawn, or null when only its template is missing. */
  unprinted: ({ page, kind }) => `${COPY.page(page)}: ${kind === null ? 'printed without its template, which Ink Pages does not show yet.' : COPY.pageFailure(kind)}`,
  printAnyway: 'Print Anyway',
  backupsFailed: 'The backups could not be saved. They are still kept in Ink Pages.',
  // The one notice before the first edit (#927); its buttons are in page.html.
  editingTitle: 'Turn On Editing?',
  editingDetail: [
    'Editing in Ink Pages is a beta, so an edit may not work as you expect.',
    'Ink Pages keeps a backup of the note before each edit is written.',
    'The backups are kept in Brave on this computer, with the copies of your notes. Removing Ink Pages from Brave deletes them. Save Backups… keeps them as files.',
  ],

  // The library's places and filters (#333).
  placeName,
  placeNeeds: (route) => `${CONNECTIONS[route]?.needs ?? 'Not set up'}, so its notes are not listed. Set it up in Settings.`,
  placeOff: (route) => `${capital(placeTitle(route))} is turned off, so its notes are not listed. Turn it on in Settings.`,
  placeNoList: (route) => `${capital(placeTitle(route))} does not give its list of notes yet. The other lists still work.`,
  placeLooking: 'Looking for notes…',
  listed: ({ kept, total, lacks }, filtered, route) => {
    if (lacks.length > 0) {
      const asked = lacks.map((lack) => ({ starred: 'stars', date: 'dates' })[lack])
      return `${capital(placeTitle(route))} has not given the ${list.format(asked)} of its notes yet, so the filters show none of its ${counted(total, 'note')}.`
    }
    if (total === 0) return 'No notes yet.'
    if (!filtered) return `${capital(counted(total, 'note'))}.`
    return kept.length === 0 ? `None of ${counted(total, 'note')} match the filters.` : `${number.format(kept.length)} of ${counted(total, 'note')}.`
  },
  star: (name) => `Star “${name}”`,
  unstar: (name) => `Remove the Star of “${name}”`,
  noCover: 'No picture of the first page',
  starFailure: (name) => `The star of “${name}” could not be kept.`,
  findFailed: 'Find stopped. Open the note again to find words in it.',
  // The search over every note (#519): what it found, what it could not search, and where each line is.
  found: (lines, notes, complete) => (lines === 0 ? 'No results.'
    : complete ? `${capital(counted(lines, 'line'))} in ${counted(notes, 'note')}.`
      : `The first ${counted(lines, 'line')}, in ${counted(notes, 'note')}. Add a word to find fewer.`),
  foundOn: (name, page) => `${name} · Page ${number.format(page + 1)}`,
  noWordsIn: (names) => `No recognized words in ${namedNotes(names)}, so ${names.length === 1 ? 'it was' : 'they were'} not searched.`,
  unreadIn: (names) => `The words of ${namedNotes(names)} could not be read, so the search can miss some. Open ${names.length === 1 ? 'it' : 'one'} to read its words again.`,
  notHere: (route, names, more) => `${more ? 'At least ' : ''}${more ? counted(names.length, 'note') : capital(counted(names.length, 'note'))} on ${placeTitle(route)} ${names.length === 1 && !more ? 'is' : 'are'} not on this computer, so ${names.length === 1 && !more ? 'it was' : 'they were'} not searched: ${namedNotes(names)}. Open one to search it.`,
  notListed: (route) => `The notes of ${placeTitle(route)} could not be listed, so none of them were searched.`,
  searching: 'Searching…',
  searchFailed: 'The search stopped. Type again to search.',
  // Selecting and moving what is on a page (#898). The commands are in the order of the menu, by their names
  // in `COMMANDS` of page.js; each one's keys are its row of keys.js.
  commands: {
    cut: 'Cut', copy: 'Copy', duplicate: 'Duplicate', delete: 'Delete', convertText: 'Convert to Text…', moveLeft: 'Move Left', moveRight: 'Move Right', moveUp: 'Move Up', moveDown: 'Move Down', larger: 'Make Larger', smaller: 'Make Smaller',
    // Align and Distribute (#336), as Keynote's Arrange menu names them.
    alignLeft: 'Align Left', alignCenter: 'Align Center', alignRight: 'Align Right', alignTop: 'Align Top', alignMiddle: 'Align Middle', alignBottom: 'Align Bottom',
    distributeHorizontally: 'Distribute Horizontally', distributeVertically: 'Distribute Vertically',
    selectAll: 'Select All', deselect: 'Deselect',
    // Shown as `turnTo` names it for the page it acts on (#341).
    turnPage: 'Turn Page to Landscape',
  },
  // Turn a page between portrait and landscape (#341): the Edit menu's entry for the page it acts on, why it is
  // dimmed, by the core's `PageTurnRefusal`, what a screen reader hears, and the ink the turn would take off the page.
  turnTo: (landscape) => (landscape ? 'Turn Page to Landscape' : 'Turn Page to Portrait'),
  turnRefusals: {
    unmeasured: 'Ink Pages can turn only a page of a note made on the Manta, in portrait or landscape.',
    template: 'Only a page with the white template can be turned here yet.',
    pageParts: 'A page with a Heading, a keyword, a link or a text box cannot be turned here yet.',
    elements: 'Only a page of pen strokes can be turned here yet, and this one holds a picture, a shape or another part.',
  },
  turnWaits: 'Edits of this note are waiting. Turn the page once they are sent.',
  turnHidesWhy: (count) => `${capital(counted(count, 'element'))} would leave the page. Choose this to select ${count === 1 ? 'it' : 'them'}.`,
  turnHides: (count, page, landscape) => `${capital(counted(count, 'element'))} of page ${number.format(page + 1)} would leave the page once it is turned to ${landscape ? 'landscape' : 'portrait'}, so nothing changed. ${count === 1 ? 'It is' : 'They are'} selected: move ${count === 1 ? 'it' : 'them'} ${landscape ? 'up' : 'to the left'}, then turn the page again.`,
  turning: (page) => `Turning page ${number.format(page + 1)}…`,
  turned: (page, landscape) => `Page ${number.format(page + 1)} turned to ${landscape ? 'landscape' : 'portrait'}. Undo turns it back.`,
  turnFailure: (kind, { name, route }) => said('turn', kind, 'stopped', { name, place: placeTitle(route) }),
  // Delete, Backspace and Cut (#883): what a screen reader hears once the elements are gone, and the two
  // sentences of a removal that does not happen. Each says that nothing was removed.
  removed: (count, page) => `${capital(counted(count, 'element'))} removed from page ${number.format(page + 1)}. Undo brings ${count === 1 ? 'it' : 'them'} back.`,
  cutFailed: 'Ink Pages could not copy the selection to the clipboard, so nothing was cut. Try Cut again.',
  // Copy (#327): what a screen reader hears once the clipboard took the selection, and its failure.
  copied: (count, page) => `${capital(counted(count, 'element'))} of page ${number.format(page + 1)} copied.`,
  copyFailed: 'Ink Pages could not copy the selection to the clipboard. Try Copy again.',
  copiedAsPicture: (held) => `Ink Pages copied ${heldNames(held)} only as a picture for other apps, because it cannot paste them yet.`,
  resizeRefused: 'Ink Pages cannot resize a picture yet, so nothing changed. To resize the ink and text, select them without the picture.',
  // Under Make Larger and Make Smaller in the Edit menu, while they are dimmed for a picture (#1018).
  resizeWhy: 'A picture cannot be resized here yet. Select the ink and text without it.',
  // Under the last Align and the last Distribute entry, while too few elements are selected for them (#336).
  alignWhy: 'Select two or more elements to align them.',
  distributeWhy: 'Select three or more elements to space them evenly.',
  arrangedAlready: 'The selection is already in place, so nothing moved.',
  deleteRefused: 'Ink Pages cannot delete a picture, a text box, a shape or ink under one yet, so nothing was removed. Delete it on the tablet.',
  editMenu: 'Edit',
  // Convert to Text (#342): its dialog, its refusals, and what a screen reader hears once the text box is made.
  convertTitle: 'Convert to Text',
  convertFound: 'The words the tablet recognized in the selection. Correct them, then choose Convert.',
  convertNone: 'The tablet recognized no words in this selection. Type the text for the text box, or choose Cancel.',
  convertTextLabel: 'Text',
  convertInk: 'Handwriting',
  convertReplace: 'Replace it with the text box',
  convertKeep: 'Keep it, and put the text box under it',
  convertGo: 'Convert',
  convertCancel: 'Cancel',
  convertEmpty: 'Type the text for the text box first.',
  convertTooLong: (most) => `A text box holds at most ${number.format(most)} characters. Make the text shorter.`,
  convertKeepOnly: 'Ink Pages cannot remove a picture, a text box or a shape yet, so it cannot replace this selection. Choose to keep the handwriting, or select only the ink.',
  convertUnread: 'Ink Pages could not read the selection, so nothing changed. Select it again, then choose Convert to Text again.',
  converted: (page, replaced) => `Text box made on page ${number.format(page + 1)}${replaced ? ' in place of the handwriting' : ' under the handwriting'}. Undo ${replaced ? 'brings the handwriting back' : 'takes it back'}.`,
  // Insert (#919, #264): what it lists, and the sentences of a picture picked, dropped or pasted (#881).
  inserts: {
    picture: 'Picture…', line: 'Line', arrow: 'Arrow', rectangle: 'Rectangle', roundedRectangle: 'Rounded Rectangle',
    ellipse: 'Ellipse', triangle: 'Triangle', diamond: 'Diamond', pentagon: 'Pentagon', hexagon: 'Hexagon', star: 'Star',
    bracketLeft: 'Left Bracket', bracketRight: 'Right Bracket', table: 'Table…',
    backgrounds: 'Pages with Background…',
  },
  // Pages with Background (#340): why the entry is dimmed, by the reader's `backgroundRefusal`, the dialog that fits
  // each picture to the page as its preview, and what the bar and a screen reader say once the pages are added.
  backgroundRefusals: {
    unmeasured: 'Ink Pages can add pages with a background only beside a portrait page of a note made on the Manta.',
  },
  backgroundsWait: 'Edits of this note are waiting. Add the pages once they are sent.',
  backgroundsTitle: 'Add Pages with Background',
  backgroundsDetail: 'Each picture becomes the background of one new page, fitted to the page in the tablet’s 16 grays. The note does not change until you choose Add.',
  backgroundsAt: 'Where the Pages Go',
  backgroundsBefore: 'Before Page 1',
  backgroundsAfter: (page) => `After Page ${number.format(page + 1)}`,
  backgroundsList: 'New pages',
  backgroundsFitting: (done, total, name) => `Picture ${number.format(done + 1)} of ${number.format(total)}: ${name}`,
  backgroundsReady: (count, total) => (count === total ? `${capital(counted(count, 'page'))} ready. Clear a page to leave it out.` : `${capital(counted(count, 'page'))} ready of ${counted(total, 'file')}. Clear a page to leave it out.`),
  backgroundsNone: 'None of these files could be read as a picture, so there is nothing to add. Choose PNG, JPEG or WebP pictures.',
  backgroundUnread: (name) => `Ink Pages cannot read “${name}” as a picture, so it is left out. Choose a PNG, JPEG or WebP file.`,
  backgroundPicture: (at, name) => `Picture ${number.format(at + 1)}: ${name}`,
  backgroundsGo: (count) => (count === 0 ? 'Add Pages' : count === 1 ? 'Add 1 Page' : `Add ${number.format(count)} Pages`),
  backgroundsAdding: (count) => `Adding ${counted(count, 'page')}…`,
  backgroundsAdded: (count, at) => `${capital(counted(count, 'page'))} added ${at === 0 ? 'before page 1' : `after page ${number.format(at)}`}. Undo takes ${count === 1 ? 'it' : 'them'} out.`,
  backgroundsFailure: (kind, { name, route }) => said('backgrounds', kind, 'stopped', { name, place: placeTitle(route) }),
  // A shape or a table inserted (#351): made of pen strokes, one edit, so one Undo.
  shapeInserted: (name, page) => `${name} inserted on page ${number.format(page + 1)}. Undo takes it back.`,
  shapeTooLarge: 'This does not fit the area of the page that can hold ink, so nothing was inserted. Try fewer rows or columns.',
  tableTitle: 'Insert Table',
  tableDetail: (most) => `Equal cells, drawn as lines. A table has at most ${number.format(most)} lines in all: its rows plus its columns plus 2.`,
  tableRows: 'Rows',
  tableColumns: 'Columns',
  tableInsert: 'Insert',
  tableCancel: 'Cancel',
  tableTooMany: (most) => `A table can have at most ${number.format(most)} lines in all, its rows plus its columns plus 2. Choose fewer rows or columns.`,
  insertShapesFailed: 'The shapes could not be listed. Picture is still available.',
  tableNeedsNumbers: 'Rows and columns are whole numbers from 1.',
  insertCopyOnly: (name) => `“${name}” was made on a model Ink Pages is not tested on yet, so a picture cannot be added to it here. Add it on the tablet.`,
  pictureUnread: (name) => `Ink Pages cannot read “${name}” as a picture, so nothing was inserted. Choose a PNG or a JPEG file.`,
  pictureTooLarge: (name) => `“${name}” is too large to send to the tablet even when made smaller, so nothing was inserted. Choose a smaller picture.`,
  pictureSmaller: (width, height, toSend) => `The picture was made smaller to fit ${toSend ? 'one edit' : 'the page'}: it is now ${number.format(width)} × ${number.format(height)} pixels.`,
  pictureInserted: (page) => `Picture inserted on page ${number.format(page + 1)}. Undo takes it back.`,
  noPageSeen: 'No page is in view, so nothing was inserted. Scroll to a page, then try again.',
  onePicture: 'Drop or paste one picture at a time.',
  // A note of this computer is never sent (#683): its picture is in a downloaded copy alone.
  insertedWaits: (own) => `The picture you inserted is ${own ? 'not in this note’s file' : 'not sent yet'}, so it cannot be moved or deleted ${own ? 'here' : 'now'}. Undo takes it back.`,
  // A paste of what Ink Pages cut or copied (#327): pasteCut for one whose clipping cannot be read, as an older
  // Ink Pages wrote none.
  pasteCut: 'Ink Pages cannot read what was cut or copied, so nothing changed. To get a cut back, choose Undo.',
  pasted: (count, page) => `${capital(counted(count, 'element'))} pasted on page ${number.format(page + 1)}. Undo takes ${count === 1 ? 'it' : 'them'} back.`,
  pasteHeld: (held, some) => `Ink Pages cannot paste ${heldNames(held)} yet, so ${some ? 'they were left out' : 'nothing changed'}. Add them on the tablet.`,
  // Duplicate (#335): the selection once more beside itself, as one edit.
  duplicated: (count, page) => `${capital(counted(count, 'element'))} duplicated on page ${number.format(page + 1)}. Undo takes the ${count === 1 ? 'copy' : 'copies'} back.`,
  duplicateHeld: (held, some) => `Ink Pages cannot duplicate ${heldNames(held)} yet, so ${some ? 'they were left out' : 'nothing changed'}. Duplicate them on the tablet.`,
  duplicateNoRoom: 'The page has no room for a copy beside the selection, so nothing changed. Move the selection, then duplicate it again.',
  duplicateFailed: 'Ink Pages could not read the selection, so nothing was duplicated. Select it again, then try once more.',
  pasteTooLarge: 'What you cut or copied is larger than the area of this page that can hold ink, so nothing changed. Cut or copy less, then paste again.',
  pasteText: 'Ink Pages cannot paste text on a page yet, so nothing changed. Paste a picture, or type the text on the tablet.',
  pasteNothing: 'There is nothing on the clipboard that Ink Pages can paste, so nothing changed. Copy a picture, then paste again.',
  // What a screen reader hears for the element Tab reached (#916): its kind, its words or strokes, and its place.
  element: ({ kind, words, count }, place, page, at, stops) => `${{ picture: 'Picture', textBox: 'Text box' }[kind] ?? 'Handwriting'}${
    kind === 'handwriting' ? ` ${words ? `“${words}”` : 'with no recognized words'}, ${counted(count, 'stroke')}` : ''}, ${place} of page ${number.format(page + 1)}. ${number.format(at + 1)} of ${number.format(stops)}.`,
  /** Where a box is on its page, by thirds: «top left», «middle right», «center». */
  elementPlace: (across, down) => {
    const [side, height] = [['left', 'center', 'right'][across], ['top', 'middle', 'bottom'][down]]
    return side === 'center' && height === 'middle' ? 'center' : `${height} ${side}`
  },
  elementAdded: (words, count) => `${words} ${capital(counted(count, 'element'))} selected.`,
  noElements: 'There is nothing to select in this note.',
  lastElement: 'This is the last element.',
  firstElement: 'This is the first element.',
  selected: (count, page) => (count === 0 ? 'Nothing selected.'
    : `${capital(counted(count, 'element'))} selected on page ${number.format(page + 1)}.`),
  /** What a screen reader hears once a resize of the selection is kept (#1011). */
  resized: (count, page) => `${capital(counted(count, 'element'))} resized on page ${number.format(page + 1)}.`,
  /** Why nothing on `page`, from 0, can be selected, by the reader's cause `kind` (#459). */
  selectFailure: (kind, page) => said('select', kind, 'stopped', { page: page + 1 }),
  readOnlyHere: 'This note is read-only, as Ink Pages has no connection to its place. Open its file again from this computer.',
  /** Why a note of `route` is read-only: its connection's own words, else those of a note with no connection. */
  readOnlyAt: (route) => CONNECTIONS[route]?.readOnly ?? COPY.readOnlyHere,
  /** The open note changed at its connection since Ink Pages read it (#363). */
  changedThere: ({ name, route }) => `“${name}” changed on ${placeTitle(route)} since Ink Pages read it. Open it again from the list ${placeName(route)} to see the new copy.`,
  count: (index, total) => (total === 0 ? 'No results' : `${number.format(index + 1)} of ${number.format(total)}`),
  notRead: (pages) => `, ${number.format(pages)} ${pages === 1 ? 'page' : 'pages'} not read`,
  nothingToFind: 'This note has no recognized words, so there is nothing to find.',
  without: (pages) => `No recognized words on ${ofPages(pages)}.`,
  wordsFailed: (pages) => `The words could not be read on ${ofPages(pages)}.`,

  // Settings (#921): the connections, the space, and the rest behind Details.
  settings: 'Settings',
  done: 'Done',
  connectionsTitle: 'Connections',
  spaceTitle: 'Space on This Computer',
  details: 'Details',
  // Report a Bug (#659): a link to the bug form with the version, the browser and the system filled in.
  reportTitle: 'Report a Bug',
  reportAbout: 'Opens the bug form on GitHub, with the Ink Pages version, browser and system filled in. Your notes are never included. You review the form and submit it yourself.',
  reportBug: 'Report a Bug…',
  // Developer Tools (#767): the plugins' words (ui-kit's DEVELOPER_TEXT) where they say the same thing.
  developer: {
    section: 'Developer Tools',
    show: 'Show Developer Tools',
    showNote: 'Adds the Developer Tools section with the logs and their options.',
    detailed: 'Detailed Logs',
    detailedNote: 'Adds each send and the time of each of its steps to the logs.',
    detailedOff: 'They turn off by themselves one day after you turn them on.',
    detailedUntil: (at) => `On until ${when.format(at)}, then they turn off by themselves.`,
    export: 'Export Logs',
    exportNote: (count) => `Saves the logs, ${counted(count, 'line')} now, as a text file in your downloads. The file holds no note name, text or key.`,
    exported: (name) => `Saved as ${name}`,
    exportFailed: 'The logs were not saved. Reload this page and try again.',
    structure: 'Note Structure',
    structureNote: 'Shows how Ink Pages reads a kept note: its pages, the kind and box of each element, and what it cannot read. It shows no text of the note.',
    structureNone: 'No note is kept yet. Open a note first.',
    structurePick: 'Kept note',
    structureShow: 'Show Structure…',
    structureTitle: (name) => `Structure of “${name}”`,
    structureAbout: ({ bytes, pages, check, copyOnly }) => [
      `${size(bytes)}, ${counted(pages, 'page')}.`,
      check.problem === null ? 'Ink Pages can write it again unchanged.'
        : `Read-only: ${check.problem}${check.part === null ? '' : ` (${check.part})`}${check.page === null ? '' : ` on page ${number.format(check.page)}`}.`,
      ...(copyOnly ? ['Its edits leave only as a copy.'] : []),
    ].join(' '),
    structurePage: ({ width, height, elements, unselectable }, page) => `Page ${number.format(page + 1)}: ${number.format(width)} × ${number.format(height)} pixels, `
      + (unselectable ? `record ${unselectable.position === null ? 'unknown' : number.format(unselectable.position)} (${unselectable.kind ?? 'unknown kind'}) cannot be read: ${unselectable.cause}`
        : counted(elements.length, 'element')),
    // The reader's own values, as it gives them: a developer compares them with a note's records.
    structureElement: ({ number: at, kind, frame }) => `${at}: ${kind}, left ${frame.left}, top ${frame.top}, right ${frame.right}, bottom ${frame.bottom}`,
    structureMore: (count) => `and ${counted(count, 'element')} more`,
    structureFailed: (kind, name) => COPY.failure(kind, name),
    close: 'Close',
    turnOff: 'Turn Off Developer Tools',
    turnOffNote: 'Hides this section, turns Detailed Logs off and removes the kept lines.',
  },
  connection: (route) => CONNECTIONS[route],
  on: 'On',
  off: 'Off',
  stateUnknown: 'Its state could not be read. Reload this page.',
  turnFailed: 'The setting could not be saved. Reload this page and try again.',
  waitingFor: (edits, on) => (edits === 0 ? '' : `${counted(edits, 'edit')} waiting${on ? '' : ' until it is on'}`),
  used: ({ notesBytes, backupsBytes }) => [`Notes: ${size(notesBytes)}`, `Backups: ${size(backupsBytes)}`],
  freeSpace: 'Free Space removes older backups and the small pictures of the library, which Ink Pages makes again. To free more, remove a note from the list on the first screen; its backups leave with it.',
  // Free Space (#523), and the sentence said while a save still fits.
  freeSpaceGo: 'Free Space…',
  freeSpaceTitle: ({ count, bytes }) => (count === 0 ? 'Remove the pictures of the library?' : `Remove ${counted(count, 'older backup')}, ${size(bytes)}?`),
  freeSpaceDetail: 'Every note, each note’s newest backup, the backups that Undo needs and the edits waiting stay. The small pictures of the library leave too, and come back when you look at them.',
  freeSpaceDo: 'Free Space',
  freedSpace: ({ count, bytes }) => (count === 0 ? 'The pictures of the library were removed. There was no older backup to remove.' : `${capital(counted(count, 'older backup'))} and the pictures of the library were removed: ${size(bytes)} of backups.`),
  freeSpaceFailed: 'Ink Pages could not free space, so nothing more was removed. Try again.',
  lowSpace: (left) => `Only ${size(left)} are left for Ink Pages on this computer. Before a save fails, choose Free Space… in Settings, or free some space on the disk.`,
  allowed: ({ usage, quota }) => (usage === null ? 'Brave does not say how much space Ink Pages uses.'
    : `Brave counts ${size(usage)} for Ink Pages${quota === null ? '' : `, of ${size(quota)} that it allows`}.`),
  cancel: 'Cancel',
  // Help (#910): its words are in help.js.
  help: 'Help',
  helpParts: 'Parts of Help',
  helpOr: 'or',
  learnMore: 'Learn More',
  forget: 'Forget',
  connectionFailure: (kind, route) => connectionSaid(kind, route),
  /**
   * Why an edit was not sent: `reason`, as the queue keeps it, and `why`, the refusal's own name at its
   * connection, said in that connection's words when it has them. `page` is the page an edit left, from 1.
   */
  editFailure: ({ reason, why }, { name, route, page }) => {
    // A session that ended, or no open note, is said as its connection says it, as its edits wait for that step.
    const ownKind = typeof why === 'string' ? why : [SIGNED_OUT, WAITS.noNote].includes(reason) ? reason : null
    const own = CONNECTIONS[route]?.failures
    if (ownKind && own && Object.hasOwn(own, ownKind)) return longer(route, ownKind, own[ownKind])
    return said('edit', reason, 'invalid', { name, place: placeTitle(route), page })
  },
  // The open note's sync state and its recent sends (#448): a word on the status line, a sentence for a
  // screen reader, and one line for each event, with its place and time.
  // A note only on this computer (#683) leaves only as a downloaded copy: Not Downloaded, then Downloaded.
  sync: ({ is, count, download }) => (download ? { synced: 'Downloaded', waiting: 'Not Downloaded' } : {
    synced: 'Synced', sending: `Sending ${counted(count, 'Edit')}`, waiting: `${capital(counted(count, 'Edit'))} Waiting`, cannot: 'Cannot Sync',
  })[is],
  syncSaid: ({ is, count, download }, route, failure) => (download ? {
    synced: 'Downloaded: the last copy downloaded holds every edit.',
    waiting: `${capital(counted(count, 'edit'))} not downloaded yet. Download a Copy saves them in a new file, and the note's own file does not change.`,
  } : {
    synced: `Synced: every edit reached ${placeTitle(route)}.`,
    sending: `Sending ${counted(count, 'edit')} to ${placeTitle(route)}.`,
    waiting: `${capital(counted(count, 'edit'))} waiting for ${placeTitle(route)}.${failure ? ` ${failure}` : ''}`,
    cannot: `Cannot sync. ${failure}`,
  })[is],
  syncEvent: ({ kind, route }) => ({
    sent: `Reached ${placeTitle(route)}`,
    refused: `Refused by ${placeTitle(route)}`,
    unknown: `Not known to have reached ${placeTitle(route)}`,
    lost: `${capital(placeTitle(route))} did not answer; the edit waits`,
  })[kind],
  syncTime: (at) => when.format(at),
  syncShow: 'Show Recent Sends',
  syncTitle: 'Recent Sends',
  syncNone: 'No sends yet.',
  // Waiting edits in the same list, each with Discard and the result said on its row (#838).
  syncEditsTitle: 'Edits Not Sent',
  discard: 'Discard',
  discardLabel: (name) => `Discard ${name}`,
  discarding: 'Discarding…',
  discarded: {
    removed: 'Removed before it left. It will not be sent.',
    sent: (route) => `Already on ${placeTitle(route)}.`,
    unknown: (route) => `Not known whether it reached ${placeTitle(route)}. Reload this page to find out.`,
    pending: 'Still being sent. Discard it again in a moment.',
    failed: 'It could not be discarded. Reload this page and try again.',
  },
  discardUndo: 'Undo',
  moreThere: 'Only the first notes are listed.',
  reload: 'Reload',
  reading: (route, name) => `Opening “${name}” from ${placeTitle(route)}…`,

  // Each edit drawn at once, a refused one taken back, and Undo and Redo (#314).
  retry: 'Try Again',
  notShownYet: 'An edit here shows once it is sent',
  /** An edit's name, by what it does to its elements: pages with a background added (#340), a page turned (#341), an insert of a picture (#264), of a text box or of ink, as a shape or a table (#351; `insertKind`), a Convert to Text (#342), a deletion, each element's own shift (#336), a shift, any other map, or none. */
  editName: (effect, inserted = false, turned = false, backgrounds = false) => (backgrounds ? 'Add Pages' : turned ? 'Turn Page' : inserted ? INSERT_NAMES[inserted] ?? INSERT_NAMES.picture : effect === 'removed' ? 'Delete' : !Array.isArray(effect) ? 'Edit'
    : Array.isArray(effect[0]) ? 'Arrange' : effect[0] === 1 && effect[1] === 0 && effect[2] === 0 && effect[3] === 1 ? 'Move' : 'Resize'),
  undo: (name) => (name ? `Undo ${name}` : 'Nothing to Undo'),
  redo: (name) => (name ? `Redo ${name}` : 'Nothing to Redo'),
  undone: (name, page) => `${name} undone.${page === null ? '' : ` ${COPY.page(page)}.`}`,
  redone: (name, page) => `${name} done again.${page === null ? '' : ` ${COPY.page(page)}.`}`,
  // Why a step changed nothing: `step` is its name, Undo or Redo.
  step: (redo) => (redo ? 'Redo' : 'Undo'),
  undoUnknown: ({ name, route, step }) => `Ink Pages does not know whether “${name}” on ${placeTitle(route)} has this edit, so ${step} changed nothing. Check the note on ${placeTitle(route)}.`,
  undoNeedsBackup: ({ name, route, step }) => `${capital(placeTitle(route))} cannot replace “${name}” yet, so ${step} changed nothing. Its backup stays here. To keep it as a file, choose Save Backups… on the first screen.`,
  undoWaits: ({ step }) => `${step} works on this edit once the edits waiting are sent. Try again then.`,
  undoFailed: ({ step }) => `${step} could not be kept. Reload this page and try again.`,
}
