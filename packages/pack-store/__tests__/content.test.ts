/** What a pack holds, read in one place for every tool (#1050), over synthetic packs. */
import {createHash} from 'crypto';
import {installPack, parsePackContent, readPack} from '../src';
import {fakeHost} from '../testing/host';

const URL = 'https://example.test/packs/zz.json';

const pack = {
  format: 1,
  language: 'zz',
  grid: true,
  alphabet: 'ABC',
  words: ['CAB', 'ABA'],
  scores: [100, 1],
  clues: {CAB: 'a car with a driver'},
  avoid: ['BAC'],
  translations: {CAB: {yy: 'taxo'}},
};
const text = (change: object = {}) => JSON.stringify({...pack, ...change});

test('a pack is read whole', () => {
  const {format: _format, ...content} = pack;
  expect(parsePackContent(text(), 'zz')).toEqual({
    ok: true,
    value: content,
  });
});

test('a pack built before the translation table stays readable, and says that it has none', () => {
  expect(parsePackContent(text({translations: undefined}), 'zz')).toMatchObject({ok: true, value: {words: pack.words, translations: null}});
});

test.each([
  ['not JSON', '{', /is not JSON/],
  ['no object', '[]', /is not an object/],
  ['another format', text({format: 3}), /format 3, not 1/],
  ['another language', text({language: 'yy'}), /names the language yy/],
  ['no grid flag', text({grid: undefined}), /no grid flag/],
  ['no words', text({words: []}), /no words/],
  ['a missing score', text({scores: [1]}), /no score for each word/],
  ['no clue table', text({clues: []}), /no clue table/],
  ['a clue that is not text', text({clues: {CAB: 3}}), /clue that is not text/],
  ['avoided words that are not text', text({avoid: [1]}), /avoided words/],
  ['a translation that is not text', text({translations: {CAB: {yy: 3}}}), /translation table of another shape/],
  ['a list of translations', text({translations: [{yy: 'taxo'}]}), /translation table of another shape/],
])('a pack with %s is refused with its reason, never read as empty', (_, body, reason) => {
  expect(parsePackContent(body, 'zz')).toEqual({ok: false, code: 'BAD_CONTENT', message: expect.stringMatching(reason)});
});

test('an installed pack is checked by its hash, then read; none installed is its own answer', async () => {
  const bytes = new TextEncoder().encode(text());
  const host = fakeHost({[URL]: bytes});
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  expect(await installPack(host, {language: 'zz', version: '1', size: bytes.length, sha256, licence: 'CC0-1.0', url: URL})).toMatchObject({ok: true});
  expect(await readPack(host, 'zz')).toMatchObject({ok: true, value: {language: 'zz', version: '1', words: pack.words}});
  expect(await readPack(host, 'yy')).toMatchObject({ok: false, code: 'NOT_INSTALLED'});
  const [path] = [...host.files.keys()].filter(file => file.endsWith('.pack'));
  host.files.set(path, new TextEncoder().encode(text().replace('car', 'bus')));
  expect(await readPack(host, 'zz')).toMatchObject({ok: false, code: 'HASH_MISMATCH'});
});
