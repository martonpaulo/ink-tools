/**
 * A word page keeps its puzzle across word pack versions (#1053): a page made from an installed
 * pack carries the pack's version in its code, a code of another version is never checked against
 * the new words, and a code with no version is read from the bundled lists, as before the packs.
 * A code names any pack language, not only the bundled five.
 */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { installPack, type RemotePack } from '@ink-tools/pack-store';
import { fakeHost } from '../../pack-store/testing/host';
import { packVersionToken, parsePuzzleCode, puzzleCode } from '../src/code';
import { crosswordFromCode, generateCrossword } from '../src/crossword';
import { codewordFromCode, generateCodeword } from '../src/codeword';
import { fillInFromCode, generateFillIn } from '../src/fill-in';
import { newWordSearch, wordSearchFromCode } from '../src/games/word-search';
import { packClueBank, packWordList, readWordPack } from '../src/pack';
import { olderWordPack, WORD_LANGUAGES, WordPackMismatchError, type WordList } from '../src/words';
import { WORD_LISTS } from '../src/words-data';

// The fixture pack's synthetic words, named as a bundled language, so the codes' language tokens read it.
const LANGUAGE = 'en';
const FIXTURE = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'pack.json'), 'utf8')) as { language: string; words: string[]; scores: number[]; avoid: string[] };
const V1 = '2027-01-01';
const V2 = '2027-02-01';

const bytesOf = (pack: object, language: string) => new TextEncoder().encode(JSON.stringify({ ...pack, language }));
// Version 2 holds other words: the fixture's, most frequent last.
const packsOf = (language: string) => ({
  v1: bytesOf(FIXTURE, language),
  v2: bytesOf({ ...FIXTURE, words: [...FIXTURE.words].reverse(), scores: [...FIXTURE.scores].reverse() }, language),
});

const remote = (language: string, version: string, bytes: Uint8Array): RemotePack => ({
  language,
  version,
  size: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  licence: 'CC0-1.0',
  url: `https://example.test/packs/${version}.json`,
});

/** One tablet's store: version 1 installed, and `update` installing version 2 over it, as the store keeps one per language. */
async function store(language = LANGUAGE) {
  const packs = packsOf(language);
  const v1 = remote(language, V1, packs.v1);
  const v2 = remote(language, V2, packs.v2);
  const host = fakeHost({ [v1.url]: packs.v1, [v2.url]: packs.v2 });
  const installed = await installPack(host, v1);
  if (!installed.ok) throw new Error(installed.message);
  const read = async () => {
    const pack = await readWordPack(host, language);
    if (!pack.ok) throw new Error(pack.message);
    return pack.value;
  };
  const update = async () => {
    const again = await installPack(host, v2);
    if (!again.ok) throw new Error(again.message);
  };
  return { read, update };
}

describe('the pack part of a code', () => {
  test('a code with a pack version reads back the same', () => {
    const id = { game: 'fill-in' as const, size: 'PT', difficulty: 'medium' as const, seed: '7K2Q9X', pack: packVersionToken(V1) };
    expect(puzzleCode(id)).toBe('FI-PT-M-7K2Q9X-P20270101');
    expect(parsePuzzleCode('fi-pt-m-7k2q9x-p20270101')).toEqual(id);
  });

  test('a code with no pack part has none, as every code made before the packs', () => {
    expect(parsePuzzleCode('FI-PT-M-7K2Q9X')).not.toHaveProperty('pack');
  });

  test.each([
    ['FI-PT-M-7K2Q9X-20270101', 'is not a word pack version'],
    ['FI-PT-M-7K2Q9X-P', 'is not a word pack version'],
    ['FI-PT-M-7K2Q9X-P1-P2', 'is not GAME-SIZE-BAND-SEED'],
  ])('«%s» is refused: %s', (code, why) => {
    expect(() => parsePuzzleCode(code)).toThrow(why);
  });

  test('a version with nothing a code can hold, or too much, is refused', () => {
    expect(() => packVersionToken('...')).toThrow(RangeError);
    expect(() => packVersionToken('1'.repeat(17))).toThrow(RangeError);
  });
});

describe('a fill-in made from an installed pack', () => {
  test('carries the pack version and is made again from the same pack', async () => {
    const { read } = await store();
    const list = packWordList(await read());
    const puzzle = generateFillIn('7K2Q9X', 'easy', list);
    expect(puzzleCode(puzzle.id)).toBe('FI-EN-E-7K2Q9X-P20270101');
    expect(fillInFromCode(puzzleCode(puzzle.id), { en: list })).toEqual(puzzle);
  });

  test('after version 2 is installed, is never checked against the version 2 puzzle', async () => {
    const { read, update } = await store();
    const first = generateFillIn('7K2Q9X', 'easy', packWordList(await read()));
    const code = puzzleCode(first.id);
    await update();
    const lists: Partial<Record<string, WordList>> = { en: packWordList(await read()) };
    // Version 2's words make another grid from the same seed, which «Check» would mark against.
    expect(generateFillIn('7K2Q9X', 'easy', lists.en as WordList).solution).not.toEqual(first.solution);
    expect(olderWordPack(code, lists)).toBe(true);
    expect(() => fillInFromCode(code, { en: lists.en })).toThrow(WordPackMismatchError);
    expect(() => fillInFromCode(code, { en: lists.en })).toThrow('made from word pack 20270101, not word pack 2027-02-01');
  });

  test('a code made from a pack is never made from the bundled list, nor a bundled code from a pack', async () => {
    const { read } = await store();
    const list = packWordList(await read());
    const packCode = puzzleCode(generateFillIn('7K2Q9X', 'easy', list).id);
    expect(olderWordPack(packCode, WORD_LISTS)).toBe(true);
    expect(() => fillInFromCode(packCode, WORD_LISTS)).toThrow(WordPackMismatchError);
    expect(olderWordPack('FI-EN-E-7K2Q9X', { en: list })).toBe(true);
    expect(() => fillInFromCode('FI-EN-E-7K2Q9X', { en: list })).toThrow('made from the bundled word list, not word pack 2027-01-01');
  });
});

describe('a code with no pack version', () => {
  test('is made from the bundled list, with the same code as before the packs', () => {
    const puzzle = generateFillIn('7K2Q9X', 'medium', WORD_LISTS.es);
    expect(puzzleCode(puzzle.id)).toBe('FI-ES-M-7K2Q9X');
    expect(olderWordPack('FI-ES-M-7K2Q9X', WORD_LISTS)).toBe(false);
    expect(fillInFromCode('FI-ES-M-7K2Q9X', WORD_LISTS)).toEqual(puzzle);
  });

  test('of a game with no words is never an older pack', () => {
    expect(olderWordPack('SU-9-H-7K2Q9X', WORD_LISTS)).toBe(false);
  });
});

describe('the other pack-fed word games carry and check the version too', () => {
  test('a codeword', async () => {
    const { read } = await store();
    const list = packWordList(await read());
    const puzzle = generateCodeword('C1', 9, 'easy', list);
    expect(parsePuzzleCode(puzzleCode(puzzle.id)).pack).toBe('20270101');
    expect(codewordFromCode(puzzleCode(puzzle.id), { en: list })).toEqual(puzzle);
    expect(() => codewordFromCode(puzzleCode(puzzle.id), WORD_LISTS)).toThrow(WordPackMismatchError);
  });

  test('a crossword', async () => {
    const { read } = await store();
    const bank = packClueBank(await read());
    const puzzle = generateCrossword('P1', 7, 'medium', bank);
    expect(parsePuzzleCode(puzzleCode(puzzle.id)).pack).toBe('20270101');
    expect(crosswordFromCode(puzzleCode(puzzle.id), { en: bank })).toEqual(puzzle);
    expect(olderWordPack(puzzleCode(puzzle.id), { en: { ...bank, version: V2 } })).toBe(true);
    expect(() => crosswordFromCode(puzzleCode(puzzle.id), { en: { ...bank, version: V2 } })).toThrow(WordPackMismatchError);
  });
});

describe('a page code of a pack language outside the bundled five', () => {
  // The fixture's own language, a synthetic one none of the bundled lists holds.
  const OUTSIDE = FIXTURE.language;

  test('the fixture language is none of the bundled five', () => {
    expect((WORD_LANGUAGES as readonly string[]).includes(OUTSIDE)).toBe(false);
  });

  test('a fill-in opens from its code, and is never checked against the next version', async () => {
    const { read, update } = await store(OUTSIDE);
    const list = packWordList(await read());
    const puzzle = generateFillIn('7K2Q9X', 'easy', list);
    const code = puzzleCode(puzzle.id);
    expect(code).toBe('FI-ZZ-E-7K2Q9X-P20270101');
    expect(fillInFromCode(code, { [OUTSIDE]: list })).toEqual(puzzle);
    expect(olderWordPack(code, { [OUTSIDE]: list })).toBe(false);
    await update();
    const next = packWordList(await read());
    expect(olderWordPack(code, { [OUTSIDE]: next })).toBe(true);
    expect(() => fillInFromCode(code, { [OUTSIDE]: next })).toThrow(WordPackMismatchError);
  });

  test('with no pack of its language, a code says which list it needs', () => {
    expect(() => fillInFromCode('FI-ZZ-E-7K2Q9X-P20270101', WORD_LISTS)).toThrow('needs the zz word list, which is not installed');
    expect(olderWordPack('FI-ZZ-E-7K2Q9X-P20270101', WORD_LISTS)).toBe(false);
  });

  test('a codeword, a crossword and a word search open from their codes', async () => {
    const { read } = await store(OUTSIDE);
    const pack = await read();
    const list = packWordList(pack);
    const codeword = generateCodeword('C1', 9, 'easy', list);
    expect(puzzleCode(codeword.id)).toBe('CW-9ZZ-E-C1-P20270101');
    expect(codewordFromCode(puzzleCode(codeword.id), { [OUTSIDE]: list })).toEqual(codeword);

    const bank = packClueBank(pack);
    const crossword = generateCrossword('P1', 7, 'medium', bank);
    expect(puzzleCode(crossword.id)).toBe('CR-7ZZ-M-P1-P20270101');
    expect(crosswordFromCode(puzzleCode(crossword.id), { [OUTSIDE]: bank })).toEqual(crossword);

    // A pack names no themes yet (packWordList's shortcut), so this source gives its list one.
    const words = list.words.filter(word => [...word].length >= 4 && [...word].length <= 6).slice(0, 8);
    const source = { list: { ...list, themes: [{ tier: 'easy' as const, name: 'Fixture', words }] }, avoid: FIXTURE.avoid };
    const search = newWordSearch('Q4', OUTSIDE, 'easy', source);
    expect(search.code).toBe('WS-12ZZ-E-Q4-P20270101');
    expect(wordSearchFromCode(search.code, { [OUTSIDE]: source })).toEqual(search);
  });
});
