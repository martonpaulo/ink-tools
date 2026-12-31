/** The language pack as an offline source (#830, #1050): its clue and translation tables, as the store opens them. */
import {defineFirst, DictionaryProvider, translateFirst} from '../src/dictionary';
import {packKey, packProvider, PackTables, PACK_PROVIDER_ID} from '../src/packDictionary';

/** The tables of a synthetic pack: words folded to the grid letters, upper case. */
const ptPack: PackTables = {
  grid: true,
  clues: {CASA: 'edifício onde se mora', MACA: 'fruto da macieira'},
  translations: {es: {MACA: [{text: 'manzana'}]}, zh: {MACA: [{text: '苹果', reading: 'píngguǒ'}]}},
};

test('a written word is looked up by its folded key: accents folded, case ignored', async () => {
  const definer = packProvider(async language => (language === 'pt' ? ptPack : null));
  expect(await definer.define?.({word: ' Maçã ', language: 'pt'})).toEqual([{text: 'fruto da macieira'}]);
  expect(await definer.define?.({word: 'casa', language: 'pt'})).toEqual([{text: 'edifício onde se mora'}]);
});

test('a word the pack does not hold is an empty list', async () => {
  const definer = packProvider(async () => ptPack);
  expect(await definer.define?.({word: 'janela', language: 'pt'})).toEqual([]);
});

test('a language with no pack is an empty list and is reported, never a failure', async () => {
  const missing: string[] = [];
  const definer = packProvider(async () => null, language => missing.push(language));
  expect(await definer.define?.({word: 'casa', language: 'es'})).toEqual([]);
  expect(missing).toEqual(['es']);
});

test('a pack that fails its check throws, so the chain logs it and asks the next source', async () => {
  const definer = packProvider(async () => {
    throw new Error('HASH_MISMATCH');
  });
  const online: DictionaryProvider = {id: 'wiktionary', translate: async () => [], define: async () => [{text: 'online'}]};
  const result = await defineFirst([definer, online], 'casa', ['pt']);
  expect(result.providerId).toBe('wiktionary');
  expect(result.errors).toEqual(['pack pt: HASH_MISMATCH']);
});

test('the pack answers before the online source', async () => {
  const definer = packProvider(async () => ptPack);
  const online: DictionaryProvider = {id: 'wiktionary', translate: async () => [], define: jest.fn(async () => [])};
  const result = await defineFirst([definer, online], 'casa', ['pt']);
  expect(result).toMatchObject({providerId: PACK_PROVIDER_ID, language: 'pt', definitions: [{text: 'edifício onde se mora'}]});
  expect(online.define).not.toHaveBeenCalled();
});

test('a word is translated by its folded key, with the reading a source gives', async () => {
  const provider = packProvider(async () => ptPack);
  expect(await provider.translate({word: 'Maçã', from: 'pt', to: 'es'})).toEqual([{text: 'manzana'}]);
  expect(await provider.translate({word: 'maçã', from: 'pt', to: 'zh'})).toEqual([{text: '苹果', reading: 'píngguǒ'}]);
  expect(await provider.translate({word: 'casa', from: 'pt', to: 'zh'})).toEqual([]);
  expect(await provider.translate({word: 'constructor', from: 'pt', to: 'es'})).toEqual([]);
});

test('a pack with no translation table is a failure the chain logs, never «no translation»', async () => {
  const provider = packProvider(async () => ({...ptPack, translations: null}));
  const online: DictionaryProvider = {id: 'wiktionary', translate: async () => [{text: 'manzana'}]};
  const result = await translateFirst([provider, online], {word: 'maçã', from: 'pt', to: 'es'});
  expect(result.providerId).toBe('wiktionary');
  expect(result.errors).toEqual([expect.stringMatching(/^pack: .*holds no translations/)]);
});

test('a pack with no grid keys its words in their own letters, upper case', () => {
  expect(packKey('casa', 'pt', false)).toBe('CASA');
  expect(packKey('maçã', 'pt', true)).toBe('MACA');
});
