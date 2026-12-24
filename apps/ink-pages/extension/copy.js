// The words the page writes by itself (#970); those that never change are in page.html. Their design:
// docs/design/ink-pages.md, The extension page.

const number = { format: (value) => String(value).replace(/\B(?=(\d{3})+$)/g, ',') }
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

/** What the reader's check found (#891), from «page 2 has a part…»: `page` counts from 1, null for the note. */
function problem({ problem: kind, part, page }) {
  const where = page === null ? 'the note' : `page ${number.format(page)}`
  return kind === 'unknownPart'
    ? `${where} has a part that Ink Pages does not know, ${part}`
    : `${where} has a part that Ink Pages would not write back exactly`
}
const capital = (text) => text[0].toUpperCase() + text.slice(1)
/** A place as a sentence names it: «the tablet». */
const placeTitle = (route) => (route === 'computer' ? 'this computer' : CONNECTIONS[route]?.place ?? route)

/** A place as a title, on its list and on the line of a note opened from it: «On the Tablet». */
const placeName = (route) => (route === 'computer' ? 'On This Computer' : CONNECTIONS[route]?.listTitle ?? route)

/** The words of each connection of `destinations.js`, by its route (#921, #493); `test/settings.test.mjs` checks each has them. */
const CONNECTIONS = {
  tablet: {
    name: 'Tablet over Wi-Fi',
    place: 'the tablet',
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
        label: 'Tablet address',
        hint: 'On the tablet, open Import & Export › Receive and keep it open. Type the tablet’s Wi-Fi address, such as 192.168.1.20.',
        action: 'Continue',
      },
      code: { label: 'Code on the tablet', hint: 'Type the six digits that the tablet shows.', action: 'Pair' },
    },
  },
}

/** Why a step of a setup or a call to a connection failed, by the error's `kind`: what happened and one action. */
const CONNECTION_FAILURES = {
  'bad-address': 'That is not the address of a device on a home network. Type the tablet’s address, such as 192.168.1.20.',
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
  gone: 'That note is no longer on the tablet. Reload the list.',
}

export const COPY = {
  title: (name) => `${name} - Ink Pages`,
  place: (page, pages, route) => `Page ${number.format(page + 1)} of ${number.format(pages)} · Read-Only · ${placeName(route)}`,
  opening: (name) => `Opening “${name}”…`,
  page: (page) => `Page ${number.format(page + 1)}`,
  percent: (step) => percent.format(step),
  smallest: (step) => `Zoom Out: ${percent.format(step)} is the smallest size`,
  largest: (step) => `Zoom In: ${percent.format(step)} is the largest size`,
  zoomOut: 'Zoom Out',
  zoomIn: 'Zoom In',
  pagesTitle: 'Pages',
  resultsTitle: 'Results',
  pageList: 'Page List',
  resultList: 'Result List',

  noWords: 'No recognized words',
  wordsNotRead: 'Its words could not be read',
  templateMissing: 'Template not shown',

  readOnly: (check) => `${capital(problem(check))}, so Ink Pages never writes this note. You can still read it and find words in it.`,
  checked: (check) => (check.problem ? `Check Note: ${problem(check)}. Ink Pages never writes this note.` : 'Check Note: no problem found.'),

  oneNote: 'Drop one note at a time.',
  failure: (kind, name) => ({
    unsupported: `“${name}” is not a note that Ink Pages can read. ${UNCHANGED}`,
    damaged: `“${name}” is damaged and cannot be opened. ${UNCHANGED}`,
    unreadable: `“${name}” could not be read. Check that the file is still there, then open it again.`,
    tooLarge: `“${name}” is larger than 512 MB, the most this page can open. ${UNCHANGED}`,
    start: 'Ink Pages could not start. Reload this page and open the note again.',
  })[kind] ?? `“${name}” could not be opened, because the reader stopped. ${UNCHANGED}`,
  pageFailure: (kind) => ({
    damaged: `This page is damaged and cannot be shown. ${UNCHANGED}`,
    noDrawing: `This page has typed text, which Ink Pages cannot show in the browser yet. ${UNCHANGED}`,
  })[kind] ?? `This page could not be shown, because the reader stopped. ${UNCHANGED}`,

  // A note changed on both sides is two kept notes, and an ended session keeps the edits waiting (#360):
  // that comes first, so a narrow row still shows it.
  kept: ({ size: bytes, opened, edits, signIn, conflict, route }) => [
    signIn && `Sign in again to send ${counted(edits, 'edit')}`,
    conflict?.side === 'edited' && 'Two copies: changed on both sides',
    conflict?.side === 'place' && `Two copies: the newer one from ${placeTitle(route)}`,
    size(bytes), `Opened ${when.format(opened)}`, !signIn && edits > 0 && `${counted(edits, 'edit')} waiting`,
  ].filter(Boolean).join(' · '),
  space: ({ notes, backups, edits, usage }) => [
    `${capital(counted(notes, 'note'))}, ${counted(backups, 'backup')} and ${counted(edits, 'edit')} waiting.`,
    usage === null ? '' : ` Brave counts ${size(usage)} for Ink Pages.`,
  ].join(''),
  noBackups: 'Save Backups: there is no backup yet',
  savingBackups: 'Saving Backups…',
  backupsName: (date) => `Ink Pages backups ${date.toISOString().slice(0, 10)}.zip`,
  removeNote: (name) => `Remove “${name}”…`,
  removeTitle: (name) => `Remove “${name}” from Ink Pages?`,
  removeDetail: (backups) => `${backups === 0 ? 'Its copy and its words leave' : `Its copy, its words and its ${counted(backups, 'backup')} leave`} Brave. The file on this computer stays.`,
  libraryFailure: (kind, name) => ({
    waiting: `“${name}” has edits waiting, so it stays until they are sent.`,
    gone: `“${name}” is no longer kept in Ink Pages.`,
    full: `Ink Pages could not keep a copy of “${name}”: there is no space left for it. The note is open.`,
  })[kind] ?? `Ink Pages could not keep a copy of “${name}”. The note is open.`,
  backupsFailed: 'The backups could not be saved. They are still kept in Ink Pages.',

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
  connection: (route) => CONNECTIONS[route],
  on: 'On',
  off: 'Off',
  stateUnknown: 'Its state could not be read. Reload this page.',
  turnFailed: 'The setting could not be saved. Reload this page and try again.',
  waitingFor: (edits, on) => (edits === 0 ? '' : `${counted(edits, 'edit')} waiting${on ? '' : ' until it is on'}`),
  used: ({ notesBytes, backupsBytes }) => [`Notes: ${size(notesBytes)}`, `Backups: ${size(backupsBytes)}`],
  freeSpace: 'To free space, remove a note from the list on the first screen. Its backups leave with it.',
  allowed: ({ usage, quota }) => (usage === null ? 'Brave does not say how much space Ink Pages uses.'
    : `Brave counts ${size(usage)} for Ink Pages${quota === null ? '' : `, of ${size(quota)} that it allows`}.`),
  cancel: 'Cancel',
  forget: 'Forget',
  connectionFailure: (kind) => CONNECTION_FAILURES[kind] ?? 'Ink Pages could not reach the tablet. Try again.',
  moreThere: 'Only the first notes are listed.',
  reload: 'Reload',
  reading: (route, name) => `Opening “${name}” from ${placeTitle(route)}…`,
}
