/** «Send File…» (#761): a picked file goes whole, under its own name, within the send limit. */
import {fail, ok, Result} from '@ink-tools/sn-adapter/official';
import {copy} from '../src/copy';
import {Device, MAX_FILE_BYTES} from '../src/localsend/protocol';
import {offerType, pickToSend, SEND_SUFFIXES, sendPickedFile} from '../src/send/sendPickedFile';
import {fakeRelay} from '../test-support/fakeRelay';

const EXPORTED = '/storage/emulated/0/EXPORT/Plan.PDF';
const sender = {alias: 'Supernote', fingerprint: 'self', identityFolder: '/plugin'};
const mac: Device = {
  alias: 'Mac',
  ip: [192, 168, 1, 20].join('.'),
  port: 53317,
  protocol: 'https',
  fingerprint: 'mac-fp',
};

const quiet = () => jest.spyOn(console, 'log').mockImplementation(() => {});
beforeEach(quiet);
afterEach(() => jest.restoreAllMocks());

const accepted = () =>
  jest
    .fn()
    .mockResolvedValueOnce({status: 200, body: JSON.stringify({sessionId: 's', files: {image: 't'}})})
    .mockResolvedValueOnce({status: 200, body: ''});

const sized = (size: number) => jest.fn(async () => ({size, sha256: 'abc'}));
const sizedInfo = (size: number) => jest.fn(async () => ok({size, sha256: 'abc'}));

describe('the picker', () => {
  test('opens on the suffixes a phone or a Mac opens', async () => {
    const pick = jest.fn(async () => ok<string | null>(EXPORTED));
    await expect(pickToSend({pick, info: sizedInfo(2048), log: jest.fn()})).resolves.toEqual({path: EXPORTED});
    expect(pick).toHaveBeenCalledWith({suffixes: SEND_SUFFIXES, title: copy.sendFile});
    expect(SEND_SUFFIXES).toEqual(['pdf', 'png', 'jpg', 'jpeg', 'txt', 'docx', 'epub', 'note']);
  });

  test('cancel answers null: no view, no search', async () => {
    const pick = jest.fn(async () => ok<string | null>(null));
    await expect(pickToSend({pick, info: sizedInfo(2048), log: jest.fn()})).resolves.toBeNull();
  });

  test('a file over the limit is refused before the device list opens', async () => {
    const pick = jest.fn(async () => ok<string | null>(EXPORTED));
    await expect(pickToSend({pick, info: sizedInfo(MAX_FILE_BYTES + 1), log: jest.fn()})).resolves.toEqual({kind: 'failed', failure: copy.sendTooLarge});
  });

  test('a size not read yet goes on to the list, where the send asks for the permission', async () => {
    const pick = jest.fn(async () => ok<string | null>(EXPORTED));
    const info = jest.fn(async (): Promise<Result<{size: number; sha256: string}>> => fail(-1, 'denied'));
    await expect(pickToSend({pick, info, log: jest.fn()})).resolves.toEqual({path: EXPORTED});
  });

  test('a failed picker says so', async () => {
    const pick = jest.fn(async (): Promise<Result<string | null>> => fail(-1, 'no picker'));
    const log = jest.fn();
    await expect(pickToSend({pick, info: sizedInfo(2048), log})).resolves.toEqual({kind: 'failed', failure: copy.pickFailed});
    expect(log).toHaveBeenCalledWith(expect.stringContaining('the picker failed'));
  });
});

describe('the send', () => {
  test('the file goes whole, under its own name, typed by its suffix in any case', async () => {
    const post = accepted();
    const {api, calls} = fakeRelay({post, fileInfo: sized(2048)});
    await expect(sendPickedFile(api, sender, {device: mac}, EXPORTED)).resolves.toEqual({kind: 'toast', text: 'Sent to Mac.'});
    expect(JSON.parse(post.mock.calls[0][2]).files.image).toMatchObject({
      fileName: 'Plan.PDF',
      fileType: 'application/pdf',
      size: 2048,
    });
    expect(post.mock.calls[1][3]).toBe(EXPORTED);
    // The person's file is never removed or changed.
    expect(calls.removed).toEqual([]);
    // The log names the suffix, never the name or the folder.
    expect(jest.mocked(console.log).mock.calls.flat().join('\n')).not.toContain('Plan');
  });

  test('a file of exactly the limit is sent', async () => {
    const post = accepted();
    const {api} = fakeRelay({post, fileInfo: sized(MAX_FILE_BYTES)});
    await expect(sendPickedFile(api, sender, {device: mac}, EXPORTED)).resolves.toEqual({kind: 'toast', text: 'Sent to Mac.'});
  });

  test('one byte over the limit is refused before any offer', async () => {
    const {api, native} = fakeRelay({fileInfo: sized(MAX_FILE_BYTES + 1)});
    await expect(sendPickedFile(api, sender, {device: mac}, EXPORTED)).resolves.toMatchObject({kind: 'failed', failure: copy.sendTooLarge});
    expect(native.post).not.toHaveBeenCalled();
  });

  test('a file that cannot be read says so, with no offer', async () => {
    const {api, native} = fakeRelay({
      fileInfo: jest.fn(async () => {
        throw new Error('IO');
      }),
    });
    await expect(sendPickedFile(api, sender, {device: mac}, EXPORTED)).resolves.toMatchObject({kind: 'failed', failure: copy.noFile});
    expect(native.post).not.toHaveBeenCalled();
  });

  test.each([
    ['a.png', 'image/png'],
    ['a.jpg', 'image/jpeg'],
    ['a.JPEG', 'image/jpeg'],
    ['a.txt', 'text/plain'],
    ['a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['a.epub', 'application/epub+zip'],
    ['a.note', 'application/octet-stream'],
  ])('%s is offered as %s', (name, type) => {
    expect(offerType(`/storage/emulated/0/Document/${name}`)).toBe(type);
  });
});
