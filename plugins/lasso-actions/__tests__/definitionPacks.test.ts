/**
 * «Insert Definition» and the translate buttons over the shared pack store (#830): a fake store holds a synthetic pack, read
 * through pack-store's own `readPack`; with no pack, the press shows the Needs state with the
 * download step (#1050 for the translations).
 */
import {createHash} from 'crypto';
import {LassoPlace, PinyinIndex} from '@ink-tools/ink-core';
import {HostResult, PackHost, PACK_CATALOG_PATH, serializeCatalog, storePath} from '@ink-tools/pack-store';
import {ok} from '@ink-tools/sn-adapter/official';
import {DefineDeps, defineLasso, definitionText, noPackProblem, packedDefine} from '../src/definition';
import {packOpener} from '../src/packHost';
import {copy} from '../src/copy';
import {packedTranslate, TranslateDeps, translateLasso} from '../src/translation';

/** A synthetic pt pack in `build_pack.py`'s format 2. */
const PT_PACK = JSON.stringify({
  format: 2,
  language: 'pt',
  grid: true,
  alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  words: ['MACA'],
  scores: [1],
  clues: {MACA: 'fruto da macieira'},
  avoid: [],
  translations: {es: {MACA: [['manzana']]}, zh: {MACA: [['苹果', 'píngguǒ']]}},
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
    reason: 'Lookup defines and translates words offline from the language pack of each language. No pack of Português, Español is installed.',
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
  expect(noPackProblem('', ['es'], copy['button.define']).fix).toEqual({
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

const PT_ES = {from: 'pt', to: 'es'} as const;

function translatePress(store: PackHost, word = 'Maçã') {
  const deps: TranslateDeps = {
    read: async () => ({ok: true, value: {query: word, place}}),
    translate: packedTranslate(packOpener(store), offline),
    pinyin: () => new PinyinIndex({entries: []}),
    insert: jest.fn(async () => ok(true)),
    log: jest.fn(),
    fail: jest.fn(),
    needs: jest.fn(),
  };
  return deps;
}

test('the installed pack translates the word offline, credited to Wiktionary, with its reading', async () => {
  const store = fakeStore({pt: PT_PACK});
  expect(await translateLasso(PT_ES, translatePress(store))).toEqual({ok: true, text: 'PT→ES Maçã → manzana (Wiktionary)'});
  expect((await translateLasso({from: 'pt', to: 'zh'}, translatePress(store))).text).toBe('PT→ZH Maçã → 苹果 (píngguǒ) (Wiktionary)');
  expect(offline).not.toHaveBeenCalled();
});

test('with no pack and no answer, a translate press shows the reason and the download step', async () => {
  const deps = translatePress(fakeStore({}));
  expect(await translateLasso(PT_ES, deps)).toEqual({ok: false, text: copy['translation.noPack.what']('Maçã')});
  expect(deps.insert).not.toHaveBeenCalled();
  expect(deps.needs).toHaveBeenCalledWith({
    what: 'No translation of Maçã was found.',
    reason: copy['definition.noPack.reason']('Português'),
    fix: {
      steps: [
        copy['definition.noPack.open'],
        'Tap Download beside Português.',
        'Lasso the word and tap Translate Português → Español again.',
      ],
    },
  });
});

test('an older pack with no translation table is logged, and the online sources are asked', async () => {
  const {translations: _none, ...older} = JSON.parse(PT_PACK);
  const deps = translatePress(fakeStore({pt: JSON.stringify({...older, format: 1})}));
  expect((await translateLasso(PT_ES, deps)).text).toBe(copy['translation.failed']('Maçã'));
  expect(offline).toHaveBeenCalled();
  expect(deps.needs).not.toHaveBeenCalled();
  expect(deps.log).toHaveBeenCalledWith(expect.stringContaining('the installed pt pack holds no translations'));
});
