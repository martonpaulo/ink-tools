/**
 * The word games read an installed language pack through the pack port (#506): a fixture pack of
 * a synthetic language, none of the bundled five, is installed in an in-memory pack store, read
 * back by its hash, and makes a word search and a crossword.
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { installPack, type RemotePack } from '@ink-tools/pack-store';
import { fakeHost } from '../../pack-store/testing/host';
import { countCrosswordSolutions, generateCrossword } from '../src/crossword';
import { packClueBank, packWordList, parseWordPack, readWordPack } from '../src/pack';
import { findWord, generateWordSearch } from '../src/word-search';
import { WORD_LANGUAGES } from '../src/words';

const BYTES = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'pack.json')));
const LANGUAGE = JSON.parse(new TextDecoder().decode(BYTES)).language as string;
const URL = 'https://example.test/packs/fixture.json';

const remote = (bytes: Uint8Array, language = LANGUAGE): RemotePack => ({
  language,
  version: '1',
  size: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  licence: 'CC0-1.0',
  url: URL,
});

async function installed(bytes: Uint8Array = BYTES, language = LANGUAGE) {
  const host = fakeHost({ [URL]: bytes });
  const result = await installPack(host, remote(bytes, language));
  if (!result.ok) throw new Error(result.message);
  return host;
}

test('the fixture is a language none of the bundled lists holds', () => {
  expect((WORD_LANGUAGES as readonly string[]).includes(LANGUAGE)).toBe(false);
});

test('a word search of the installed pack’s words finds each once, in the pack’s letters', async () => {
  const read = await readWordPack(await installed(), LANGUAGE);
  if (!read.ok) throw new Error(read.message);
  const list = packWordList(read.value);
  const words = list.words.filter(word => [...word].length >= 4 && [...word].length <= 6).slice(0, 8);
  const puzzle = generateWordSearch('7K2Q9X', 12, 'medium', words, { alphabet: list.alphabet, avoid: read.value.avoid });
  expect(puzzle.words.map(placed => placed.word).sort()).toEqual([...words].sort());
  expect(words.filter(word => findWord(12, puzzle.letters, word).length !== 1)).toEqual([]);
  expect(puzzle.letters.filter(letter => !list.alphabet.includes(letter))).toEqual([]);
});

test('a crossword of the installed pack’s clues has one solution, each answer with its pack clue', async () => {
  const read = await readWordPack(await installed(), LANGUAGE);
  if (!read.ok) throw new Error(read.message);
  const bank = packClueBank(read.value);
  expect(bank.entries.length).toBe(Object.keys(read.value.clues).length);
  const puzzle = generateCrossword('P1', 7, 'medium', bank);
  expect(puzzle.language).toBe(LANGUAGE);
  expect(countCrosswordSolutions(puzzle, bank)).toBe(1);
  for (const slot of puzzle.slots) expect(slot.clue).toBe(read.value.clues[slot.answer]);
});

test('a language with no installed pack is not-installed, never an empty list', async () => {
  const read = await readWordPack(await installed(), 'yy');
  expect(read).toMatchObject({ ok: false, problem: 'not-installed' });
});

test('a pack whose bytes changed after the install is refused', async () => {
  const host = await installed();
  const [path] = [...host.files.keys()].filter(file => file.endsWith('.pack'));
  host.files.set(path, new TextEncoder().encode('{}'));
  expect(await readWordPack(host, LANGUAGE)).toMatchObject({ ok: false, problem: 'unreadable' });
});

test('a pack with no letter grid is answered as no-grid', async () => {
  const pack = JSON.parse(new TextDecoder().decode(BYTES));
  const bytes = new TextEncoder().encode(JSON.stringify({ ...pack, grid: false, alphabet: '' }));
  expect(await readWordPack(await installed(bytes), LANGUAGE)).toMatchObject({ ok: false, problem: 'no-grid' });
});

test.each([
  ['not JSON', 'nope'],
  ['another format', JSON.stringify({ format: 2 })],
  ['another language', JSON.stringify({ format: 1, language: 'yy', grid: true, alphabet: 'A', words: ['A'], scores: [1], clues: {}, avoid: [] })],
  ['no words', JSON.stringify({ format: 1, language: LANGUAGE, grid: true, alphabet: 'A', words: [], scores: [], clues: {}, avoid: [] })],
  ['a missing score', JSON.stringify({ format: 1, language: LANGUAGE, grid: true, alphabet: 'A', words: ['A'], scores: [], clues: {}, avoid: [] })],
])('a pack file that is %s is unreadable', (_, text) => {
  expect(parseWordPack(text, LANGUAGE)).toMatchObject({ ok: false, problem: 'unreadable' });
});
