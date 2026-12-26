/** A received file is kept in INBOX/ keeping both copies (#1009); a whole note is sent to the Mac whole (#504). */
import {ok} from '@ink-tools/sn-adapter/official';
import {capability, CAPABILITIES, requirements} from '../src/capabilities';
import {copy} from '../src/copy';
import {decideOffer, Device, readOffer} from '../src/localsend/protocol';
import {INBOX_DIR, inboxFileName, placeInboxFile} from '../src/receive/inboxFile';
import {NOTE_DIR} from '../src/receive/pdfNote';
import {NoteHost, receiveOne, resetPlacedForTests} from '../src/receive/receive';
import {baseName, sendNote} from '../src/send/sendNote';
import {fakeRelay} from '../test-support/fakeRelay';
import {fakeNote} from '../test-support/fakeNote';

const RECEIVED = '/plugin/tmp/received-sess.file';
const PLAN = `${NOTE_DIR}/Plan.note`;
const INBOXED = `${INBOX_DIR}/Plan.note`;

let logged: jest.SpyInstance;
beforeEach(() => {
  resetPlacedForTests();
  logged = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

function host(overrides: Partial<NoteHost> = {}): NoteHost {
  return fakeNote({pageKey: jest.fn(async () => ok(`${NOTE_DIR}/Other.note#0`)), ...overrides});
}

const noteOffer = (fileName: string, size = 2048) => ({
  kind: 'offer' as const,
  body: JSON.stringify({
    info: {alias: 'Mac'},
    files: {n: {fileName, fileType: 'application/octet-stream', size}},
  }),
  sessionId: 'sess',
  token: 'tok',
});

describe('the offer', () => {
  test('a .note of any type is taken for INBOX/ under its own name', () => {
    expect(readOffer(noteOffer('Plan.note').body)).toEqual({kind: 'file', fileId: 'n', name: 'Plan.note'});
    const decision = decideOffer(noteOffer('Plan.NOTE').body, 'sess', 'tok');
    expect(decision.status).toBe(200);
    expect(decision.extension).toBe('file');
  });

  test('a file over the size limit is refused', () => {
    expect(readOffer(noteOffer('Plan.note', 31 * 1024 * 1024).body)).toEqual({
      kind: 'refuse',
      reason: 'size',
    });
  });
});

describe('placing a received file', () => {
  test('a free name: the file moves into INBOX/', async () => {
    const {api, native} = fakeRelay();
    await expect(placeInboxFile(api, RECEIVED, 'Plan.note')).resolves.toBe(copy.receivedFile('Plan.note'));
    expect(native.move).toHaveBeenCalledWith(RECEIVED, INBOXED);
  });

  test('a name already in INBOX/ is never overwritten: the received file takes the next free name', async () => {
    const taken = new Set([INBOXED, `${INBOX_DIR}/${inboxFileName('Plan.note', 2)}`]);
    const {api, native, calls} = fakeRelay({exists: jest.fn(async (path: string) => taken.has(path))});
    await expect(placeInboxFile(api, RECEIVED, 'Plan.note')).resolves.toBe(
      copy.receivedFileKept('Plan.note', 'Plan 3.note'),
    );
    expect(native.move).toHaveBeenCalledWith(RECEIVED, `${INBOX_DIR}/Plan 3.note`);
    expect(native.move).toHaveBeenCalledTimes(1);
    expect(calls.removed).toEqual([]);
  });

  test('a name with no extension takes its copy number at the end', () => {
    expect(inboxFileName('Notes', 2)).toBe('Notes 2');
    expect(inboxFileName('.hidden', 2)).toBe('.hidden 2');
  });

  test('a failed move says so and leaves no received file', async () => {
    const {api, calls} = fakeRelay({move: jest.fn(async () => false)});
    await expect(placeInboxFile(api, RECEIVED, 'Plan.note')).resolves.toBe(copy.fileNotSaved('Plan.note'));
    expect(calls.removed).toEqual([RECEIVED]);
  });

  test('a receive takes the offer, then places its file under the offered name, the open note or not', async () => {
    const {api, native} = fakeRelay({}, [noteOffer('Plan.note'), {kind: 'file', path: RECEIVED}]);
    const open = host({pageKey: jest.fn(async () => ok(`${PLAN}#2`))});
    await expect(receiveOne(api, open, 'Supernote')).resolves.toBe(copy.receivedFile('Plan.note'));
    expect(native.move).toHaveBeenCalledWith(RECEIVED, INBOXED);
  });

  test('a PDF and an unknown kind are placed the same way', async () => {
    const offers = [
      {...noteOffer('Scan.pdf'), sessionId: 'a'},
      {kind: 'file' as const, path: '/plugin/tmp/received-a.file'},
      {...noteOffer('data.xyz'), sessionId: 'b'},
      {kind: 'file' as const, path: '/plugin/tmp/received-b.file'},
    ];
    const {api, native} = fakeRelay({}, offers);
    await receiveOne(api, host(), 'Supernote');
    expect(native.move).toHaveBeenCalledWith('/plugin/tmp/received-a.file', `${INBOX_DIR}/Scan.pdf`);
    expect(native.move).toHaveBeenCalledWith('/plugin/tmp/received-b.file', `${INBOX_DIR}/data.xyz`);
  });

  test('a file with no accepted offer is removed, never placed', async () => {
    const {api, native, calls} = fakeRelay({}, [{kind: 'file', path: RECEIVED}]);
    await receiveOne(api, host(), 'Supernote');
    expect(native.move).not.toHaveBeenCalled();
    expect(calls.removed).toContain(RECEIVED);
  });
});

describe('sending a note', () => {
  const sender = {alias: 'Supernote', fingerprint: 'self', identityFolder: '/plugin'};
  const mac: Device = {
    alias: 'Mac',
    ip: [192, 168, 1, 20].join('.'),
    port: 53317,
    protocol: 'https',
    fingerprint: 'mac-fp',
  };

  test('the open note goes whole, under its own name, as plain bytes', async () => {
    const post = jest
      .fn()
      .mockResolvedValueOnce({status: 200, body: JSON.stringify({sessionId: 's', files: {image: 't'}})})
      .mockResolvedValueOnce({status: 200, body: ''});
    const {api, calls} = fakeRelay({post});
    await expect(sendNote(api, sender, {device: mac}, PLAN)).resolves.toEqual({kind: 'toast', text: 'Sent to Mac.'});
    const offered = JSON.parse(post.mock.calls[0][2]);
    expect(offered.files.image).toMatchObject({
      fileName: 'Plan.note',
      fileType: 'application/octet-stream',
    });
    expect(post.mock.calls[1][3]).toBe(PLAN);
    expect(post.mock.calls[1][1]).toEqual({'Content-Type': 'application/octet-stream'});
    // The note itself is never removed or changed.
    expect(calls.removed).toEqual([]);
  });

  test('with no note open nothing is sent', async () => {
    const {api, native} = fakeRelay();
    await expect(sendNote(api, sender, {device: mac}, null)).resolves.toMatchObject({kind: 'failed', failure: copy.noNote});
    expect(native.post).not.toHaveBeenCalled();
  });

  test('an unreadable note says so', async () => {
    const {api} = fakeRelay({
      fileInfo: jest.fn(async () => {
        throw new Error('IO');
      }),
    });
    await expect(sendNote(api, sender, {device: mac}, PLAN)).resolves.toMatchObject({kind: 'failed', failure: copy.noNoteFile});
  });

  test('its file name is the note name with no folder', () => {
    expect(baseName(PLAN)).toBe('Plan.note');
  });
});

describe('the declared capabilities', () => {
  test('a whole note goes both ways', () => {
    expect(capability('sendWholeNote', 'toTablet')?.id).toBe('receiveNote');
    expect(capability('sendWholeNote', 'toMac')?.id).toBe('sendNote');
  });

  test('every requirement has its words: what is missing and the step that fixes it', () => {
    for (const cap of CAPABILITIES) {
      for (const need of requirements(cap)) {
        expect(need.what).toEqual(expect.any(String));
        expect(need.step).toEqual(expect.any(String));
      }
    }
  });
});
