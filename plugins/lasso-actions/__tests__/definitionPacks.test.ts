/**
 * «Insert Definition» over the shared pack store (#830): a fake store holds a synthetic pack, read
 * through pack-store's own `openPack`; with no pack, the press shows the Needs state with the
 * download step. «Translate» asks the same pack's translation table first, then the online sources.
 */
import {createHash} from 'crypto';
import {LassoPlace, PinyinIndex, translateFirst} from '@ink-tools/ink-core';
import {HostResult, PackHost, PACK_CATALOG_PATH, serializeCatalog, storePath} from '@ink-tools/pack-store';
import {ok} from '@ink-tools/sn-adapter/official';
import {DefineDeps, defineLasso, definitionText, noPackProblem, packedDefine} from '../src/definition';
import {packOpener} from '../src/packHost';
import {translators} from '../src/dictionaries';
import {TranslateDeps, translateLasso} from '../src/translation';
import {copy} from '../src/copy';

/** A synthetic pt pack in `build_pack.py`'s format 1. */
const PT_PACK = JSON.stringify({
  format: 1,
  language: 'pt',
  grid: true,
  alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  words: ['MACA'],
  scores: [1],
  clues: {MACA: 'fruto da macieira'},
  translations: {MACA: {es: 'manzana'}},
  avoid: [],
});

const done = <T>(value: T): HostResult<T> => ({ok: true, value});

/** An in-memory pack store: files in a map, the installed catalog naming each pack by its hash. */
function fakeStore(packs: Record<string, string>): PackHost & {files: Map<string, string>} {
  const files = new Map<string, string>();
  const installed = Object.entries(packs).map(([language, text]) => {
    const file = `${language}-1.pack`;
    files.set(storePath(file), text);
    return {
      language,
      version: '1',
      size: Buffer.byteLength(text),
      sha256: createHash('sha256').update(text).digest('hex'),
      licence: 'CC-BY-SA-4.0',
      file,
    };
  });
  files.set(PACK_CATALOG_PATH, serializeCatalog({packs: installed}));
  const missing = (path: string) => ({ok: false as const, message: `${path} does not exist`});
  return {
    files,
    download: async url => ({ok: false, message: `no download in this test: ${url}`}),
    sha256: async path => {
      const text = files.get(path);
      return text === undefined ? missing(path) : done(createHash('sha256').update(text).digest('hex'));
    },
    size: async path => {
      const text = files.get(path);
      return text === undefined ? missing(path) : done(Buffer.byteLength(text));
    },
    move: async () => ({ok: false, message: 'no move in this test'}),
    remove: async () => done(true),
    readText: async path => done(files.get(path) ?? null),
    writeText: async () => ({ok: false, message: 'no write in this test'}),
    makeFolder: async () => done(null),
  };
}

/** The tablet offline: Wiktionary cannot be reached. */
const offline = jest.fn(async () => {
  throw new Error('offline');
}) as unknown as typeof fetch;

const place: LassoPlace = {
  rect: {left: 372, top: 300, right: 572, bottom: 380},
  page: 0,
  pageSize: {width: 1920, height: 2560},
};

function press(store: PackHost, word = 'maçã') {
  const deps: DefineDeps = {
    read: async () => ({ok: true, value: {query: word, place}}),
    define: packedDefine(packOpener(store), offline),
    insert: jest.fn(async () => ok(true)),
    log: () => {},
    fail: jest.fn(),
    needs: jest.fn(),
    now: () => 0,
  };
  return deps;
}

beforeEach(() => jest.clearAllMocks());

test('the installed pack defines the word offline, credited to Wiktionary', async () => {
  const result = await packedDefine(packOpener(fakeStore({pt: PT_PACK})), offline)('maçã', ['pt', 'es']);
  expect(result).toMatchObject({providerId: 'pack', language: 'pt', definitions: [{text: 'fruto da macieira'}], noPack: []});
  expect(offline).not.toHaveBeenCalled();
  expect(definitionText('maçã', result)).toBe('maçã\n1. fruto da macieira\n(Wiktionary)');
});

test('a press inserts the pack definition with no network', async () => {
  const deps = press(fakeStore({pt: PT_PACK}));
  expect(await defineLasso(deps)).toEqual({ok: true, text: 'maçã\n1. fruto da macieira\n(Wiktionary)'});
  expect(deps.needs).not.toHaveBeenCalled();
});

test('with no pack and no answer, the press shows the reason and the download step on the Needs state', async () => {
  const deps = press(fakeStore({}));
  const pressed = await defineLasso(deps);
  expect(pressed).toEqual({ok: false, text: copy['definition.noPack.what']('maçã')});
  expect(deps.insert).not.toHaveBeenCalled();
  expect(deps.needs).toHaveBeenCalledWith({
    what: 'No definition of maçã was found.',
    reason: 'Lookup defines words offline from the language pack of each language. No pack of Português, Español is installed.',
    fix: {
      steps: [
        'Open Lasso Actions Settings\u00A0> Language Packs.',
        'Tap Download beside Português.',
        'Tap Download beside Español.',
        'Lasso the word and tap Insert Definition again.',
      ],
    },
  });
});

test('a missing pack of one language names only that one', () => {
  expect(noPackProblem('casa', ['es']).fix).toEqual({
    steps: [copy['definition.noPack.open'], 'Tap Download beside Español.', 'Lasso the word and tap Insert Definition again.'],
  });
});

test('a word the packs lack, with every pack installed, keeps the sentence below the word, not the download step', async () => {
  const esPack = PT_PACK.replace('"pt"', '"es"');
  const deps = press(fakeStore({pt: PT_PACK, es: esPack}), 'janela');
  expect((await defineLasso(deps)).text).toBe(copy['definition.failed']('janela'));
  expect(deps.needs).not.toHaveBeenCalled();
});

test('a pack whose bytes changed is refused by its hash, logged, and the online source is asked', async () => {
  const store = fakeStore({pt: PT_PACK});
  store.files.set(storePath('pt-1.pack'), PT_PACK.replace('macieira', 'maciera!'));
  const result = await packedDefine(packOpener(store), offline)('maçã', ['pt']);
  expect(result.definitions).toEqual([]);
  expect(result.noPack).toEqual([]);
  expect(result.errors[0]).toMatch(/^pack pt: HASH_MISMATCH/);
  expect(offline).toHaveBeenCalled();
});

function translatePress(store: PackHost, word: string) {
  const insert = jest.fn(async () => ok(true));
  const deps: TranslateDeps = {
    read: async () => ({ok: true, value: {query: word, place}}),
    translate: query => translateFirst(translators(packOpener(store), offline), query),
    pinyin: () => new PinyinIndex({entries: []}),
    insert,
    log: () => {},
    fail: jest.fn(),
  };
  return {deps, insert};
}

test('the installed pack translates the word offline, credited to Wiktionary', async () => {
  const {deps, insert} = translatePress(fakeStore({pt: PT_PACK}), 'maçã');
  expect(await translateLasso({from: 'pt', to: 'es'}, deps)).toEqual({ok: true, text: 'PT→ES maçã → manzana (Wiktionary)'});
  expect(insert).toHaveBeenCalledTimes(1);
  expect(offline).not.toHaveBeenCalled();
});

test('with no pack of the word language, the translation asks the online sources', async () => {
  const {deps} = translatePress(fakeStore({}), 'maçã');
  const result = await translateLasso({from: 'pt', to: 'es'}, deps);
  expect(result).toEqual({ok: false, text: copy['translation.failed']('maçã')});
  expect(offline).toHaveBeenCalled();
});
