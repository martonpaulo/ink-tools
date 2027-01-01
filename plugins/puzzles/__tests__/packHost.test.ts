/**
 * Puzzles' pack host (#506): the file module `PuzzlesFiles` sizes, hashes and reads an installed
 * pack, so puzzle-core's `readWordPack` reads a pack of a synthetic language, none of the bundled
 * ones, on the tablet's binding; a changed pack, a missing module and every write are refused.
 */
import {createHash} from 'crypto';
import {readFileSync} from 'fs';
import {join} from 'path';
import {installPack} from '@ink-tools/pack-store';
import {generateWordSearch} from '@ink-tools/puzzle-core';
import {packWordList, readWordPack} from '@ink-tools/puzzle-core/pack';
import {fakeHost} from '../../../packages/pack-store/testing/host';
import {devicePackHost, PACK_FILES_MODULE, READ_ONLY} from '../src/play/packHost';

const BYTES = new Uint8Array(readFileSync(join(__dirname, '../../../packages/puzzle-core/__tests__/fixtures/pack.json')));
const LANGUAGE = JSON.parse(new TextDecoder().decode(BYTES)).language as string;
const URL = 'https://example.test/packs/fixture.json';

/** A store holding the fixture pack, and the file module that answers from its files. */
async function tablet() {
  const store = fakeHost({[URL]: BYTES});
  const sha256 = createHash('sha256').update(BYTES).digest('hex');
  const installed = await installPack(store, {language: LANGUAGE, version: '1', size: BYTES.length, sha256, licence: 'CC0-1.0', url: URL});
  if (!installed.ok) {throw new Error(installed.message);}
  const answer = async <T>(result: Promise<{ok: true; value: T} | {ok: false; message: string}>): Promise<T> => {
    const done = await result;
    if (!done.ok) {throw Object.assign(new Error(done.message), {code: 'NOT_FOUND'});}
    return done.value;
  };
  const files = {
    sha256File: (path: string) => answer(store.sha256(path)),
    fileSize: (path: string) => answer(store.size(path)),
    readText: (path: string) => answer(store.readText(path)),
  };
  return {store, modules: {[PACK_FILES_MODULE]: files}};
}

test('the module has one name in Java and TypeScript', () => {
  const java = readFileSync(join(__dirname, '../native/com/puzzles/view/PuzzlesPackage.java'), 'utf8');
  expect(java).toContain(`PACK_FILES_MODULE = "${PACK_FILES_MODULE}"`);
  const build = readFileSync(join(__dirname, '../scripts/native-build.cjs'), 'utf8');
  expect(build).toContain('packages/plugin-files/plugin-config');
});

test('an installed pack of a language none of the bundled lists holds is read and makes a word search', async () => {
  const {modules} = await tablet();
  const read = await readWordPack(devicePackHost(modules), LANGUAGE);
  if (!read.ok) {throw new Error(read.message);}
  const list = packWordList(read.value);
  const words = list.words.filter(word => [...word].length >= 4 && [...word].length <= 6).slice(0, 6);
  const puzzle = generateWordSearch('7K2Q9X', 12, 'medium', words, {alphabet: list.alphabet, avoid: read.value.avoid});
  expect(puzzle.words.map(placed => placed.word).sort()).toEqual([...words].sort());
});

test('a pack whose bytes changed after its install is refused, never read', async () => {
  const {store, modules} = await tablet();
  const [path] = [...store.files.keys()].filter(file => file.endsWith('.pack'));
  store.files.set(path, new Uint8Array(BYTES.map((byte, index) => (index === 0 ? (byte + 1) % 256 : byte))));
  const read = await readWordPack(devicePackHost(modules), LANGUAGE);
  expect(read).toEqual({ok: false, problem: 'unreadable', message: expect.stringContaining('SHA-256')});
});

test('with no pack of the language installed, the read says so', async () => {
  const {modules} = await tablet();
  const read = await readWordPack(devicePackHost(modules), `${LANGUAGE}x`);
  expect(read).toMatchObject({ok: false, problem: 'not-installed'});
});

test('a missing module fails each read with its reason, never an empty answer', async () => {
  const host = devicePackHost({});
  expect(await host.readText('/any')).toEqual({ok: false, message: expect.stringContaining(`MISSING: ${PACK_FILES_MODULE}`)});
  expect(await host.size('/any')).toMatchObject({ok: false});
});

test('a module rejection keeps its code in the message', async () => {
  const {modules} = await tablet();
  expect(await devicePackHost(modules).size('/gone')).toEqual({ok: false, message: expect.stringMatching(/^NOT_FOUND: /)});
});

test('Puzzles never downloads, moves, deletes or writes a pack', async () => {
  const host = devicePackHost((await tablet()).modules);
  for (const result of [host.download('https://example.test/a', '/a'), host.move('/a', '/b'), host.remove('/a'), host.writeText('/a', 'x'), host.makeFolder('/a')]) {
    expect(await result).toEqual({ok: false, message: READ_ONLY});
  }
});
