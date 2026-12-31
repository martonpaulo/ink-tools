/** What a pack holds, read in one place for every tool (#1050), over synthetic packs. */
import {createHash} from 'crypto';
import {installPack, parsePackContent, readPack} from '../src';
import {fakeHost} from '../testing/host';

const URL = 'https://example.test/packs/zz.json';

const pack = {
  format: 2,
  language: 'zz',
  grid: true,
  alphabet: 'ABC',
  words: ['CAB', 'ABA'],
  scores: [100, 1],
  clues: {CAB: 'a car with a driver'},
  avoid: ['BAC'],
  translations: {yy: {CAB: [['taxo'], ['kabo', 'ka-bo']]}},
};
const text = (change: object = {}) => JSON.stringify({...pack, ...change});

test('a pack of the newest format is read whole, a reading beside its translation', () => {
  const {format: _format, ...content} = pack;
  expect(parsePackContent(text(), 'zz')).toEqual({
    ok: true,
    value: {...content, translations: {yy: {CAB: [{text: 'taxo'}, {text: 'kabo', reading: 'ka-bo'}]}}},
  });
});

test('a pack of format 1 stays readable, and says that it has no translation table', () => {
  expect(parsePackContent(text({format: 1, translations: undefined}), 'zz')).toMatchObject({ok: true, value: {words: pack.words, translations: null}});
});

test.each([
  ['not JSON', '{', /is not JSON/],
  ['no object', '[]', /is not an object/],
  ['another format', text({format: 3}), /format 3, not 1 or 2/],
  ['another language', text({language: 'yy'}), /names the language yy/],
  ['no grid flag', text({grid: undefined}), /no grid flag/],
  ['no words', text({words: []}), /no words/],
  ['a missing score', text({scores: [1]}), /no score for each word/],
  ['no clue table', text({clues: []}), /no clue table/],
  ['a clue that is not text', text({clues: {CAB: 3}}), /clue that is not text/],
  ['avoided words that are not text', text({avoid: [1]}), /avoided words/],
  ['no translation table in format 2', text({translations: undefined}), /no translation table/],
  ['a translation that is not text', text({translations: {yy: {CAB: [[3]]}}}), /no translation table/],
  ['a word with no translation', text({translations: {yy: {CAB: []}}}), /no translation table/],
])('a pack with %s is refused with its reason, never read as empty', (_, body, reason) => {
  expect(parsePackContent(body, 'zz')).toEqual({ok: false, code: 'BAD_CONTENT', message: expect.stringMatching(reason)});
});

test('an installed pack is checked by its hash, then read; none installed is its own answer', async () => {
  const bytes = new TextEncoder().encode(text());
  const host = fakeHost({[URL]: bytes});
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  expect(await installPack(host, {language: 'zz', version: '1', size: bytes.length, sha256, licence: 'CC0-1.0', url: URL})).toMatchObject({ok: true});
  expect(await readPack(host, 'zz')).toMatchObject({ok: true, value: {language: 'zz', words: pack.words}});
  expect(await readPack(host, 'yy')).toMatchObject({ok: false, code: 'NOT_INSTALLED'});
  const [path] = [...host.files.keys()].filter(file => file.endsWith('.pack'));
  host.files.set(path, new TextEncoder().encode(text().replace('car', 'bus')));
  expect(await readPack(host, 'zz')).toMatchObject({ok: false, code: 'HASH_MISMATCH'});
});
