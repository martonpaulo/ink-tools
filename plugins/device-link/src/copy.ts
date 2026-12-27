/** Every line Relay shows (#98, #49), in one place. */
import {closeThen} from '@ink-tools/ui-kit/problem';
import {CANCEL_TEXT, REMOVE_LABEL, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, STORAGE_CAPTION, endsSentence, stoppedText} from '@ink-tools/ui-kit/controlsCopy';
import {SendResult} from './localsend/protocol';
import {resultLine} from './handover/signInResult';

/** `text` as a sentence: with its own closing mark, or a full stop (#529). */
function sentence(text: string): string {
  return endsSentence(text) ? text : `${text}.`;
}

export const copy = {
  /** The display name (#718); the folder, pluginID and pluginKey keep Device Link's. */
  title: 'Import & Export',
  /** The Settings' sections, each one screen (#715, #710); «Toolbar Buttons» is `insertHeading`. */
  devicesSection: 'Devices',
  receiveSection: 'Receiving',
  storageSection: STORAGE_CAPTION,
  /**
   * «Connect an Account» (#714, #770): an account reaches a tool from the phone through a one-time
   * page the tablet serves on the Wi-Fi, by the service's own sign-in or a pasted token, so nothing
   * is typed on the tablet.
   */
  connectSection: 'Connect an Account',
  connectNote: 'Connect an account from your phone, so nothing is typed on the tablet. The phone must be on the same Wi-Fi.',
  connectTodoist: 'Todoist for Account Sync',
  connectGoogle: 'Google Calendar for Account Sync',
  /** Google's page in a build with no Google client (#788): a local or test build. */
  googleUnavailable: 'This build of Import & Export cannot connect Google. Install a release build to connect it.',
  /** The sign-in route (#770): the code holds the service's own sign-in page. */
  /** The steps #770's Specify sets (owner, Settings standard #772): the same Wi-Fi first. */
  signInSteps: ['Join the same Wi-Fi as the tablet.', 'Scan the code.', 'Sign in and allow all it asks for.'],
  signInOpen: 'The code works once, for 5 minutes.',
  /** What the sign-in code opens, under it in place of its long address. */
  signInCaption: (service: string) => `${service} sign-in page`,
  /** The token route (#714), kept as the fallback. */
  useToken: 'Use an API Token Instead',
  useSignIn: (service: string) => `Sign In with ${service} Instead`,
  handoverSteps: [
    'On your phone, open Todoist > Settings > Integrations > Developer and copy the API token.',
    'Scan this code with the phone camera, or type the address under it.',
    'Paste the token on the page and press Send.',
  ],
  handoverStarting: 'Opening the page…',
  handoverOpen: 'The page stays open for 5 minutes and takes one token.',
  handoverFinishing: (service: string) => `Finishing the connection with ${service}…`,
  handoverNoWifi: 'The tablet is not on Wi-Fi. Join the same Wi-Fi as your phone, then press Start Again.',
  handoverSent: (service: string) => `${service} is connected for Account Sync. Open Account Sync to finish.`,
  /** The sign-in's end lines are its result states, from `handover/signInStates.json` (#770). */
  handoverEnded: (service: string) => resultLine('timeRanOut', service),
  handoverRefused: 'The token was not valid, so nothing was sent. Start again and paste the whole token.',
  handoverFailed: 'The page could not open, so nothing was sent. Start again.',
  handoverWriteFailed: (service: string) =>
    `${service} answered, but the tablet did not save the connection, so Account Sync did not get it. Start again.`,
  handoverCancelled: (service: string) => resultLine('canceled', service),
  handoverReadOnly: (service: string) => resultLine('permissionMissing', service),
  handoverOffline: (service: string) => resultLine('didNotFinish', service),
  handoverSignInFailed: (service: string) => resultLine('didNotFinish', service),
  handoverStaleLink: (service: string) => resultLine('linkOld', service),
  handoverAgain: 'Start Again',
  /** The page the phone opens: one field, Send, and what happens to the token. */
  handoverPage: (service: string) =>
    '<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Send to Ink Tools</title>' +
    '<style>body{font:18px system-ui,sans-serif;margin:24px;max-width:32em}input,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;margin:8px 0}</style>' +
    `<h1>Send your ${service} token</h1><p>Paste the token and press Send. It goes only to your tablet, once.</p>` +
    `<form method="post"><label for="token">${service} token</label><input id="token" name="token" type="password" required autocomplete="off"><button type="submit">Send</button></form>`,
  /** The answer to the token or the sign-in the page took (#770): the tablet shows the rest. */
  handoverDone:
    '<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sent to Ink Tools</title>' +
    '<style>body{font:18px system-ui,sans-serif;margin:24px;max-width:32em}</style><h1>Sent to your tablet</h1><p>Look at the tablet to see the result. You can close this page.</p>',
  /** The places of the Storage group (#645). */
  storageSettings: 'Settings',
  storageReceived: 'Received Files',
  storageEditor: 'Ink Pages Requests',
  /** The shared folder, item by item, which every Ink Tools plugin reads (#645). */
  storagePacks: SHARED_PACKS_LABEL,
  storageShared: SHARED_FILES_LABEL,
  sendPage: 'Send Page',
  sendSelection: 'Send Selection',
  sendText: 'Send Text',
  /**
   * The button names of the views they open, with «…» (#666): after the press, Send Page, Send
   * Selection and Send Note open a view: the device list, or Settings or the Needs state when none
   * can be listed.
   */
  sendPageButton: 'Send Page…',
  sendSelectionButton: 'Send Selection…',
  sendNoteButton: 'Send Note…',
  sendFileButton: 'Send File…',
  sendTextButton: 'Send Text…',
  receiveButton: 'Receive…',
  /** Toasts that replace the «Loading…» strip (#103). */
  workingFailed: stoppedText('Import & Export'),
  workingTimeout: 'Import & Export is still working.',
  readingText: 'Reading the handwriting…',
  noText: 'No text recognized.',
  cancel: CANCEL_TEXT,
  /** «Send Selection»'s choice of text or image (#307). */
  sendTo: (alias: string) => `To ${alias}`,
  asImage: 'Send as Image',
  asImageHint: 'An image of the selection instead of its text',
  textPreview: 'Text to send',
  textPreviewHint: 'Correct the text before you send it.',
  send: 'Send',
  devices: 'Send to',
  /** The last row under the saved devices: it searches for the others (#670, #666's «…» rule). */
  otherDevices: 'Other Devices…',
  /** The second line of a receiver whose alias another one shares (#307). */
  twinDevice: (model: string | undefined, tail: string) =>
    model === undefined ? `ends ${tail}` : `${model} · ends ${tail}`,
  listedFirst: 'Show First When Sending',
  /** Settings' saved devices, the ones a send lists (#670). */
  savedHeading: 'Saved Devices',
  /** «Other Devices…» found only the saved ones: the line under the saved list (#670). */
  noOtherDevices: 'No other device found.',
  noSaved: 'None yet. A device is saved when you send to it.',
  remove: REMOVE_LABEL,
  removeLabel: (label: string) => `Remove ${label}`,
  removeQuestion: (label: string) =>
    `Remove ${label}? Sends no longer list it until you send to it again from «Other Devices…».`,
  /** The heading over the device search's result line (#608). */
  searchHeading: 'LocalSend Devices',
  searching: 'Searching for LocalSend devices…',
  searchAgain: 'Search Again',
  noDevice: 'No LocalSend device found.',
  /** The same result after a send that found no receiver (#638). */
  noDeviceNothingSent: 'No LocalSend device found. Nothing was sent.',
  chosen: (alias: string) => `${alias} shows first when you send.`,
  sending: (alias: string) => `Sending to ${alias}…`,
  noImage: 'Unable to Make the Image',
  nothingSelected: 'Nothing selected.',
  unreachable: (alias: string) => `${alias} not reachable.`,
  noAnswer: (alias: string) => `${alias} did not accept in time.`,
  identityChanged: (alias: string) =>
    `${alias} identity changed, not sent. Pick it in Import & Export Settings to trust it again.`,
  notLocal: (alias: string) => `${alias} is not on this network.`,
  receive: 'Receive',
  ready: (alias: string) => `Ready to receive as ${alias}.`,
  readyHint: 'Send a text, an image, a PDF or a note from LocalSend on the iPhone or the Mac.',
  /** The tablet's Wi-Fi address, which Ink Pages in the browser asks for (#493). */
  wifiAddress: (address: string) => `For Ink Pages in the browser, this tablet's Wi-Fi address is ${address}.`,
  noWifiAddress: 'For Ink Pages in the browser, connect the tablet to Wi-Fi, then start Receive again.',
  starting: 'Starting…',
  stop: 'Stop',
  receivedText: 'Text added to the note.',
  receivedTextPages: (pages: number) => `Text added to the note, over ${pages} pages.`,
  receivedTextPagesKept: (pages: number, name: string) =>
    `Text added to the note, over ${pages} pages. A copy is kept beside the note as ${name}.`,
  textSavedAs: (name: string, pages: number) =>
    `Text over ${pages} pages, not all added: saved whole as ${name}, beside the note.`,
  textKeptWaiting: (pages: number) => `Text over ${pages} pages, not all added: kept for the next note.`,
  /** Ink Pages' pairing (#493): the code the person types on the Mac, and how it went. */
  pairCode: (alias: string, code: string) => `Pair with ${alias}: type ${code} in Ink Pages.`,
  paired: (alias: string) => `${alias} is paired with this tablet.`,
  pairRefused: 'Pairing refused: the code did not match. Ask Ink Pages for a new code.',
  /** Ink Pages in the browser over Wi-Fi (#972): the code to type there, and how the pairing ended. */
  /** The Receive view's heading over a pairing's code, and what to do with it (#977). */
  pairingTitle: 'Pairing code',
  pairingEndedTitle: 'Pairing ended',
  browserCode: (code: string) => `Pair with Ink Pages in the browser: type ${code} there.`,
  browserPaired: 'Ink Pages in the browser is paired with this tablet.',
  browserPairFailed: 'Pairing with the browser ended: the code did not match or came too late.',
  browserPairLocked: 'Pairing with the browser is off after three wrong codes. Stop and start Receive to try again.',
  receivedImage: 'Image added to the note.',
  /** «Insert Picture…» (#710): the picker's title, and why a pick did not land. */
  insertPictureButton: 'Insert Picture…',
  insertPictureTitle: 'Insert Picture',
  pickFailed: 'Unable to Open the File Picker',
  pictureKindRefused: (kind: string) => `A ${kind} picture cannot be added to a note. Pick a PNG or a JPEG.`,
  /** «Insert PDF Page…» (#710): the picker's and the page view's title, and why a press did not land. */
  insertPageButton: 'Insert PDF Page…',
  insertPageTitle: 'Insert PDF Page',
  insertPageAction: 'Insert',
  insertPageHint: "Page 1 is the PDF's first page.",
  pagesBack: (step: number) => `${step} Pages Back`,
  pagesForward: (step: number) => `${step} Pages Forward`,
  fileUnreadable: 'Unable to Read the File',
  pageOutOfRange: 'The PDF Has No Such Page',
  insertPageFailed: 'Unable to Insert the Page',
  /** «Add Page to Note» (#710): the Document toolbar's button, and where the page goes. */
  addPageButton: 'Add Page to Note',
  /** Settings' group of the insert buttons' switches (#710). */
  insertHeading: 'Toolbar Buttons',
  insertNote:
    'Each switch shows or hides its button. Insert Picture… and Insert PDF Page… are in the note toolbar\'s Plugins menu; Add Page to Note is in the Document app\'s toolbar.',
  insertSwitchNotSaved: 'Unable to save the switch. Try again.',
  insertSwitchFailed: (name: string, on: boolean) =>
    `The tablet did not ${on ? 'add' : 'remove'} «${name}». Try again.`,
  pageKeptForNote: (page: number) => `Page ${page} goes into the next note you write in.`,
  addPageFailed: 'Unable to Add the Page',
  nothingArrived: 'Nothing arrived.',
  receiveStopped: 'Receiving stopped.',
  receiveFailed: 'Unable to Start Receiving',
  refusedOffer: 'Import & Export takes one file at a time.',
  tooLarge: 'The file is over 30 MB.',
  receivedPdf: (name: string, pages: number) =>
    `${name} made with ${pages} ${pages === 1 ? 'page' : 'pages'}.`,
  pdfBroken: 'Unable to Read the PDF',
  pdfTooManyPages: (max: number) => `The PDF has more than ${max} pages.`,
  pdfNoNote: 'Unable to Make the Note',
  /** Any other file received (#1009): kept in INBOX. */
  receivedFile: (name: string) => `${name} saved in INBOX.`,
  receivedFileKept: (name: string, saved: string) =>
    `${name} is already in INBOX: kept both, the received one as ${saved}.`,
  fileNotSaved: (name: string) => `Unable to Save ${name} in INBOX`,
  sendNote: 'Send Note',
  noNoteFile: 'Unable to Read the Note',
  /** «Send File…» (#761): the title of the picker and of the device list, and an unreadable pick. */
  sendFile: 'Send File',
  sendFileTo: (name: string) => `Send ${name} to`,
  noFile: 'Unable to Read the File',
  sendTooLarge: 'Send a file of 30 MB or less.',
  /** Each requirement `capability-table.json` names (#504): what is missing, then the one step that fixes it. */
  requirements: {
    sameNetwork: {
      what: 'The tablet and the Mac are not on the same Wi-Fi',
      step: 'Join the same Wi-Fi network on both.',
    },
    localSendOnMac: {
      what: 'LocalSend is not open on the Mac',
      step: 'Open LocalSend on the Mac.',
    },
    receiveOn: {
      what: 'Import & Export is not receiving',
      step: 'Press Receive in the note sidebar, or turn on Receive in the Background.',
    },
    noteOpen: {
      what: 'No note is open',
      step: 'Open the note to send.',
    },
  } as Record<string, {what: string; step: string}>,
  noNote: 'Open a note first.',
  /** A background receive with no note open (#289): the item waits for the next open note. */
  keptForNote: 'Received: it goes into the next note you write in.',
  receiveInBackground: 'Receive in the Background',
  receiveInBackgroundHint: 'Takes what LocalSend sends while the tablet is awake.',
  receiveInBackgroundNote:
    'You do not need to open Receive. Each text or image goes into the open note, or waits for the next note you write in. This switch turns it on and off.',
  /** A background receive that failed (#289): the switch now reads off, and this says why. */
  backgroundStopped: (why: string) => `Receiving in the background stopped: ${sentence(why)}`,
  insertFailed: 'Unable to Add It to the Note',
  permissionReason:
    'Import & Export sends and receives pages, images and texts over LocalSend.',
  permissionNames: {
    'plugin.permission.INTERNET': 'Network',
    'plugin.permission.FILE:READ': 'File read',
    'plugin.permission.FILE:WRITE': 'File write',
    'plugin.permission.FILE:DELETE': 'File delete',
  } as Record<string, string>,
  /** The Needs state of a refused permission (#256): what is missing, then the steps that allow it. */
  permissionNeeded: (name: string) =>
    `Import & Export needs the ${name} permission`,
  permissionSteps: (name: string) => [
    'Open Settings\u00A0> Apps\u00A0> Plugins\u00A0> Import & Export.',
    `Allow ${name}.`,
    'Press the button again.',
  ],
  /** The Error state's reason under a send that failed on the tablet (#256). */
  sendFailedReason: closeThen('press the button again.'),
  openReceiverReason: (alias: string) => closeThen(`open LocalSend on ${alias}, then press the button again.`),
  /** Where the tablet sets the plugin's permissions, in a status line (#866); a no-break space before each «>» keeps it off a line's start. */
  'needs.place': 'Settings\u00A0> Apps\u00A0> Plugins\u00A0> Import & Export\u00A0> Permissions',
  permissionRefused: (name: string) =>
    `${name} permission not allowed: allow it in Settings\u00A0> Apps\u00A0> Plugins\u00A0> Import & Export.`,
  result(result: SendResult, alias: string): string {
    switch (result.kind) {
      case 'sent':
        return `Sent to ${alias}.`;
      case 'declined':
        return `${alias} declined.`;
      case 'refused':
        return `${alias} refused the file.`;
      case 'busy':
        return `${alias} is busy with another transfer.`;
      case 'failed':
        return `${alias} answered ${result.status}.`;
    }
  },
};
