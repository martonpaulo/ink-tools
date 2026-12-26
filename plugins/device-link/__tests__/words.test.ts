/**
 * Every Device Link name follows the Words rule of packages/ui-kit/README.md (#529, owner D99 A).
 * The text field's placeholder is a hint and the toasts are sentences, so they are left out; the
 * permission names are the tablet's own words.
 */
import {namesBreakingRule, namesByKey, sentencesBreakingRule} from '@ink-tools/ui-kit/wordsTest';
import {copy} from '../src/copy';

const NAMES =
  /^(title|storage[A-Z]\w*|send(Page|Selection|Text|Note)(Button)?|receive(Button|InBackground)?|asImage|devices|otherDevices|listedFirst|savedHeading|searchHeading|searchAgain|stop|send)$/;

test('names take title case and no closing mark', () => {
  const names = namesByKey(copy, NAMES);
  expect(Object.keys(names).length).toBeGreaterThan(20);
  expect(namesBreakingRule(names)).toEqual([]);
});

/**
 * The status lines and toasts are sentences and end with a full stop (#529). Each line that takes
 * values is called with sample ones; a Needs state's `what` is a title and is left out.
 */
test('status lines and toasts end with their closing mark', () => {
  const alias = 'Mac';
  const sentences: Record<string, string> = {
    ...namesByKey(
      copy,
      /^(workingTimeout|readingText|noText|textPreviewHint|noOtherDevices|noSaved|searching|noDevice\w*|nothingSelected|readyHint|starting|received(Text|Image)|pairRefused|nothingArrived|receiveStopped|notAnImage|refusedOffer|tooLarge|noNote|keptForNote|receiveInBackground(Hint|Note)|permissionReason)$/,
    ),
    chosen: copy.chosen(alias),
    sending: copy.sending(alias),
    unreachable: copy.unreachable(alias),
    noAnswer: copy.noAnswer(alias),
    identityChanged: copy.identityChanged(alias),
    notLocal: copy.notLocal(alias),
    ready: copy.ready(alias),
    receivedTextPages: copy.receivedTextPages(3),
    receivedTextPagesKept: copy.receivedTextPagesKept(3, 'Text.txt'),
    textSavedAs: copy.textSavedAs('Text.txt', 3),
    textKeptWaiting: copy.textKeptWaiting(3),
    pairCode: copy.pairCode(alias, '1234'),
    paired: copy.paired(alias),
    receivedPdf: copy.receivedPdf('Paper', 2),
    pdfTooManyPages: copy.pdfTooManyPages(200),
    receivedNote: copy.receivedNote('Plan'),
    receivedNoteKept: copy.receivedNoteKept('Plan', 'Plan 2'),
    noteOpen: copy.noteOpen('Plan'),
    backgroundStopped: copy.backgroundStopped('the network went away'),
    backgroundStoppedWithStop: copy.backgroundStopped('The network went away.'),
    removeQuestion: copy.removeQuestion(alias),
    permissionRefused: copy.permissionRefused('Network'),
    sent: copy.result({kind: 'sent'}, alias),
    declined: copy.result({kind: 'declined'}, alias),
    refused: copy.result({kind: 'refused'}, alias),
    busy: copy.result({kind: 'busy'}, alias),
    failed: copy.result({kind: 'failed', status: 500}, alias),
  };
  expect(Object.keys(sentences).length).toBeGreaterThan(40);
  expect(sentencesBreakingRule(sentences)).toEqual([]);
  expect(copy.backgroundStopped('The network went away.')).not.toMatch(/\.\.$/);
});
