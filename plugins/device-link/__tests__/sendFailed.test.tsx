/**
 * A failed send stays on screen (#840): each send button, driven to a receiver that does not
 * answer and is found nowhere else, holds the Error state with no toast and no close.
 */
import {ok} from '@ink-tools/sn-adapter/official';
import * as sdk from '@ink-tools/sn-adapter/official';
import {showToast} from '@ink-tools/ui-kit/toast';
import {copy} from '../src/copy';
import {Device, MAX_FILE_BYTES} from '../src/localsend/protocol';
import {afterPick, pickDeps, textDeps} from '../src/run';
import {cancelPick, Capture, confirmChoice, pickDevice, startPick} from '../src/send/pickSession';
import {pickToSend} from '../src/send/sendPickedFile';
import {confirmTextSend, startTextSend} from '../src/send/textSession';
import {working} from '../src/working';
import {fakeRelay} from '../test-support/fakeRelay';

jest.mock('@ink-tools/sn-adapter/official', () => ({
  ...jest.requireActual('@ink-tools/sn-adapter/official'),
  showPluginView: jest.fn(async () => true),
  closePluginView: jest.fn(async () => true),
  getPluginDirPath: jest.fn(),
  getCurrentFilePath: jest.fn(),
  getCurrentPageNum: jest.fn(),
  pageImage: jest.fn(),
  lassoImage: jest.fn(),
  saveBeforeExport: jest.fn(async () => {}),
}));
jest.mock('@ink-tools/ui-kit/toast', () => ({...jest.requireActual('@ink-tools/ui-kit/toast'), showToast: jest.fn()}));

const NOTE = '/storage/emulated/0/Note/Tests/Plan.note';
const FILE = '/storage/emulated/0/Note/Tests/Plan.pdf';
const mac: Device = {
  alias: 'Mac',
  ip: [192, 168, 1, 20].join('.'),
  port: 53317,
  protocol: 'https',
  fingerprint: 'mac-fp',
};

const unanswered = {what: copy.unreachable('Mac'), reason: copy.openReceiverReason('Mac')};
const io = () => Object.assign(new Error('IO'), {code: 'IO'});
const closeView = jest.fn();
const toast = jest.fn();

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.mocked(sdk.getPluginDirPath).mockResolvedValue(ok('/plugin'));
  jest.mocked(sdk.getCurrentFilePath).mockResolvedValue(ok(NOTE));
  jest.mocked(sdk.getCurrentPageNum).mockResolvedValue(ok(0));
  jest.mocked(sdk.pageImage).mockImplementation(async (_note, _page, path) => ok(path));
  jest.mocked(sdk.lassoImage).mockImplementation(async path => ok(path));
});

afterEach(async () => {
  cancelPick({closeView: () => {}});
  await working.dismiss();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

/** The tablet's pick over a receiver that answers `post`; `findAgain` finds nothing. */
function tablet(post: jest.Mock) {
  const {api} = fakeRelay({post});
  return {...pickDeps(closeView, toast, api), read: async () => ({text: 'Buy milk', kind: 'text' as const})};
}

const refusing = () => jest.fn().mockRejectedValue(io());

function expectHeld(problem: {what: string; reason: string}) {
  expect(working.heldState()).toBe('error');
  expect(working.problem()).toEqual(problem);
  expect(toast).not.toHaveBeenCalled();
  expect(showToast).not.toHaveBeenCalled();
  expect(closeView).not.toHaveBeenCalled();
  expect(sdk.closePluginView).not.toHaveBeenCalled();
}

test.each<[string, Capture]>([
  ['Send Page…', 'page'],
  ['Send Note…', 'note'],
  ['Send File…', {file: FILE}],
])('«%s» with no answer holds the Error state', async (_button, capture) => {
  const deps = tablet(refusing());
  startPick(capture, [mac]);
  await pickDevice(deps, mac);
  expectHeld(unanswered);
});

test.each(['text', 'image'] as const)('«Send Selection…» as %s with no answer holds it too', async kind => {
  const deps = tablet(refusing());
  deps.read = async () => ({text: 'Buy milk', kind: kind as 'text'});
  startPick('selection', [mac]);
  await pickDevice(deps, mac);
  await confirmChoice(deps);
  expectHeld(unanswered);
});

test('«Send Text…» with no answer holds it on its open view', async () => {
  const {api} = fakeRelay({post: refusing()});
  const deps = {
    ...textDeps(closeView, toast, api),
    permissions: async () => null,
    read: async () => 'Buy milk',
    devices: async () => ({devices: [mac], saved: true}),
  };
  await startTextSend(deps);
  await confirmTextSend(deps, mac);
  expectHeld(unanswered);
});

test('«Send File…» over the limit is refused on the Error state, before any list', async () => {
  const send = jest.fn();
  const picked = await pickToSend({
    pick: async () => ok<string | null>(FILE),
    info: async () => ok({size: MAX_FILE_BYTES + 1, sha256: 'abc'}),
    log: () => {},
  });
  afterPick(picked, send);
  expectHeld({what: copy.sendTooLarge, reason: copy.sendFailedReason});
  expect(send).not.toHaveBeenCalled();
});

test('«Send Note…» with no note open says to open one', async () => {
  jest.mocked(sdk.getCurrentFilePath).mockResolvedValue(ok('/storage/emulated/0/Document/a.pdf'));
  const deps = tablet(jest.fn());
  startPick('note', [mac]);
  await pickDevice(deps, mac);
  expectHeld({what: copy.noNote, reason: copy.sendFailedReason});
});

test('a send that passes shows only its toast', async () => {
  const deps = tablet(jest.fn().mockResolvedValue({status: 204, body: ''}));
  deps.read = async () => ({text: 'Buy milk', kind: 'text' as const});
  startPick('selection', [mac]);
  await pickDevice(deps, mac);
  await confirmChoice(deps);
  expect(toast.mock.calls).toEqual([['Sent to Mac.']]);
  expect(working.problem()).toBeNull();
});
