/** The language pack as an offline definer and translator (#830): its clue and translation tables, read from the text the store opens. */
import {defineFirst, DictionaryProvider, translateFirst} from '../src/dictionary';
import {packDefiner, packKey, parsePackClues, PACK_PROVIDER_ID} from '../src/packDictionary';

/** A synthetic pack in `build_pack.py`'s format 1: words folded to the grid letters, upper case. */
const ptPack = JSON.stringify({
  format: 1,
  language: 'pt',
  grid: true,
  alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  words: ['CASA', 'MACA'],
  scores: [1, 2],
  clues: {CASA: 'edifício onde se mora', MACA: 'fruto da macieira'},
  translations: {CASA: {es: 'casa', zh: '房子'}, MACA: {es: 'manzana'}},
  avoid: [],
});

test('a written word is looked up by its folded key: accents folded, case ignored', async () => {
  const definer = packDefiner(async language => (language === 'pt' ? ptPack : null));
  expect(await definer.define?.({word: ' Maçã ', language: 'pt'})).toEqual([{text: 'fruto da macieira'}]);
  expect(await definer.define?.({word: 'casa', language: 'pt'})).toEqual([{text: 'edifício onde se mora'}]);
});

test('a word the pack does not hold is an empty list', async () => {
  const definer = packDefiner(async () => ptPack);
  expect(await definer.define?.({word: 'janela', language: 'pt'})).toEqual([]);
});

test('a language with no pack is an empty list and is reported, never a failure', async () => {
  const missing: string[] = [];
  const definer = packDefiner(async () => null, language => missing.push(language));
  expect(await definer.define?.({word: 'casa', language: 'es'})).toEqual([]);
  expect(missing).toEqual(['es']);
});

test('a pack that fails its check throws, so the chain logs it and asks the next source', async () => {
  const definer = packDefiner(async () => {
    throw new Error('HASH_MISMATCH');
  });
  const online: DictionaryProvider = {id: 'wiktionary', translate: async () => [], define: async () => [{text: 'online'}]};
  const result = await defineFirst([definer, online], 'casa', ['pt']);
  expect(result.providerId).toBe('wiktionary');
  expect(result.errors).toEqual(['pack pt: HASH_MISMATCH']);
});

test('the pack answers before the online source', async () => {
  const definer = packDefiner(async () => ptPack);
  const online: DictionaryProvider = {id: 'wiktionary', translate: async () => [], define: jest.fn(async () => [])};
  const result = await defineFirst([definer, online], 'casa', ['pt']);
  expect(result).toMatchObject({providerId: PACK_PROVIDER_ID, language: 'pt', definitions: [{text: 'edifício onde se mora'}]});
  expect(online.define).not.toHaveBeenCalled();
});

test('a translation comes from the pack of the word language, by its folded key', async () => {
  const opened: string[] = [];
  const definer = packDefiner(async language => (opened.push(language), language === 'pt' ? ptPack : null));
  expect(await definer.translate({word: 'Maçã', from: 'pt', to: 'es'})).toEqual([{text: 'manzana'}]);
  expect(await definer.translate({word: 'maçã', from: 'pt', to: 'zh'})).toEqual([]);
  expect(await definer.translate({word: 'janela', from: 'pt', to: 'es'})).toEqual([]);
  expect(opened).toEqual(['pt', 'pt', 'pt']);
});

test('the pack translates before the online source; a pack without the table, or no pack, asks it', async () => {
  const online: DictionaryProvider = {id: 'wiktionary', translate: jest.fn(async () => [{text: 'online'}])};
  const packed = await translateFirst([packDefiner(async () => ptPack), online], {word: 'casa', from: 'pt', to: 'zh'});
  expect(packed).toMatchObject({providerId: PACK_PROVIDER_ID, translations: [{text: '房子'}]});
  expect(online.translate).not.toHaveBeenCalled();
  const {translations: _, ...older} = JSON.parse(ptPack);
  const missing: string[] = [];
  for (const open of [async () => JSON.stringify(older), async () => null]) {
    const result = await translateFirst([packDefiner(open, language => missing.push(language)), online], {word: 'casa', from: 'pt', to: 'zh'});
    expect(result).toMatchObject({providerId: 'wiktionary', translations: [{text: 'online'}], errors: []});
  }
  expect(missing).toEqual(['pt']);
});

test('a pack of another format, language or shape is refused, never read as empty', () => {
  expect(() => parsePackClues('{', 'pt')).toThrow(/not JSON/);
  expect(() => parsePackClues(JSON.stringify({...JSON.parse(ptPack), format: 2}), 'pt')).toThrow(/format 1/);
  expect(() => parsePackClues(ptPack, 'es')).toThrow(/holds the language pt/);
  expect(() => parsePackClues(JSON.stringify({...JSON.parse(ptPack), clues: []}), 'pt')).toThrow(/no clue table/);
  expect(() => parsePackClues(JSON.stringify({...JSON.parse(ptPack), clues: {CASA: 3}}), 'pt')).toThrow(/not text/);
  expect(() => parsePackClues(JSON.stringify({...JSON.parse(ptPack), translations: []}), 'pt')).toThrow(/translation table/);
  expect(() => parsePackClues(JSON.stringify({...JSON.parse(ptPack), translations: {CASA: {es: 1}}}), 'pt')).toThrow(/translation table/);
});

test('a pack with no grid keys its words in their own letters, upper case', () => {
  expect(packKey('casa', 'pt', false)).toBe('CASA');
  expect(packKey('maçã', 'pt', true)).toBe('MACA');
});
