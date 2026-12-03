/** Every line Relay shows (#98, #49), in one place. */
import {closeThen} from '@ink-tools/ui-kit/problem';
import {CANCEL_TEXT, REMOVE_LABEL, stoppedText} from '@ink-tools/ui-kit/controlsCopy';
import {SendResult} from './localsend/protocol';

/** `text` as a sentence: with its own closing mark, or a full stop (#529). */
function sentence(text: string): string {
  return /[.?!…]$/.test(text.trim()) ? text : `${text}.`;
}

/** The display name a person reads (#718); the folder, pluginID and pluginKey keep Device Link's. */
const NAME = 'Import & Export';

export const copy = {
  title: NAME,
  /** The places of the Storage group (#645). */
  storageSettings: 'Settings',
  storageReceived: 'Received Files',
  storageEditor: 'Note Editor Requests',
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
  sendTextButton: 'Send Text…',
  receiveButton: 'Receive…',
  /** Toasts that replace the «Loading…» strip (#103). */
  workingFailed: stoppedText(NAME),
  workingTimeout: `${NAME} is still working.`,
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
    `${alias} identity changed, not sent. Pick it in ${NAME} Settings to trust it again.`,
  notLocal: (alias: string) => `${alias} is not on this network.`,
  receive: 'Receive',
  ready: (alias: string) => `Ready to receive as ${alias}.`,
  readyHint: 'Send a text, an image, a PDF or a note from LocalSend on the iPhone or the Mac.',
  starting: 'Starting…',
  stop: 'Stop',
  receivedText: 'Text added to the note.',
  receivedTextPages: (pages: number) => `Text added to the note, over ${pages} pages.`,
  receivedTextPagesKept: (pages: number, name: string) =>
    `Text added to the note, over ${pages} pages. A copy is kept beside the note as ${name}.`,
  textSavedAs: (name: string, pages: number) =>
    `Text over ${pages} pages, not all added: saved whole as ${name}, beside the note.`,
  textKeptWaiting: (pages: number) => `Text over ${pages} pages, not all added: kept for the next note.`,
  /** Note Editor's pairing (#493): the code the person types on the Mac, and how it went. */
  pairCode: (alias: string, code: string) => `Pair with ${alias}: type ${code} in Note Editor.`,
  paired: (alias: string) => `${alias} is paired with this tablet.`,
  pairRefused: 'Pairing refused: the code did not match. Ask Note Editor for a new code.',
  receivedImage: 'Image added to the note.',
  nothingArrived: 'Nothing arrived.',
  receiveStopped: 'Receiving stopped.',
  receiveFailed: 'Unable to Start Receiving',
  notAnImage: 'Send a JPEG, a PNG, a PDF or a note.',
  refusedOffer: `${NAME} takes one text, one image, one PDF or one note.`,
  tooLarge: 'The file is over 30 MB.',
  receivedPdf: (name: string, pages: number) =>
    `${name} made with ${pages} ${pages === 1 ? 'page' : 'pages'}.`,
  pdfBroken: 'Unable to Read the PDF',
  pdfTooManyPages: (max: number) => `The PDF has more than ${max} pages.`,
  pdfNoNote: 'Unable to Make the Note',
  /** A whole note received (#504). */
  receivedNote: (name: string) => `${name} saved in Note.`,
  receivedNoteKept: (name: string, saved: string) =>
    `${name} is already in Note: kept both, the received one as ${saved}.`,
  noteOpen: (name: string) => `${name} is open on the screen: close it, then send it again.`,
  noteNotSaved: (name: string) => `Unable to Save ${name} in Note`,
  sendNote: 'Send Note',
  noNoteFile: 'Unable to Read the Note',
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
      what: `${NAME} is not receiving`,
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
    `${NAME} sends and receives pages, images and texts over LocalSend`,
  permissionNames: {
    'plugin.permission.INTERNET': 'Network',
    'plugin.permission.FILE:READ': 'File read',
    'plugin.permission.FILE:WRITE': 'File write',
    'plugin.permission.FILE:DELETE': 'File delete',
  } as Record<string, string>,
  /** The Needs state of a refused permission (#256): what is missing, then the steps that allow it. */
  permissionNeeded: (name: string) =>
    `${NAME} needs the ${name} permission`,
  permissionSteps: (name: string) => [
    `Open Settings > Apps > Plugins > ${NAME}.`,
    `Allow ${name}.`,
    'Press the button again.',
  ],
  /** The Error state's reason under a send that failed on the tablet (#256). */
  sendFailedReason: closeThen('press the button again.'),
  permissionRefused: (name: string) =>
    `${name} permission not allowed: allow it in Settings > Apps > Plugins > ${NAME}.`,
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
