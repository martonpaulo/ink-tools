/**
 * The short code that names one puzzle (#380): game, size, band and seed, so a puzzle can be
 * shared, typed back and regenerated, and a daily puzzle is seeded by the date.
 *
 *   SU-9-H-7K2Q9X   sudoku, 9 x 9, hard, seed 7K2Q9X
 *   FI-PT-M-7K2Q9X  fill-in, Portuguese words, medium, seed 7K2Q9X
 *   CR-13PT-E-3F    crossword, 13 x 13 in Portuguese, easy, seed 3F
 *   FI-PT-M-7K2Q9X-P20270101  the same fill-in from the Portuguese word pack of version 2027-01-01
 *
 * A word game made from an installed word pack adds the pack's version as a fifth part (#1053), as
 * the same seed makes another puzzle from another pack's words; a code with four parts was made
 * from the bundled word lists, as every code made before the packs was. A word game's size token
 * names its language by the pack's two or three letters, so it names any pack language, not only
 * the bundled five (`words.ts`, #1053).
 */

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
/** A band as a page footer names it: «Easy», the same case on every game's page (#397). */
export const DIFFICULTY_LABELS: Readonly<Record<Difficulty, string>> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };

export const GAMES = ['sudoku', 'jigsaw-sudoku', 'nonogram', 'maze', 'word-search', 'slitherlink', 'futoshiki', 'codeword', 'calcudoku', 'fill-in', 'light-up', 'hitori', 'binairo', 'arrowword', 'bridges', 'crossword', 'star-battle', 'kakuro', 'killer-sudoku'] as const;
export type Game = (typeof GAMES)[number];

// Each game's code is its own: codeword took CW first, so the crossword is CR (#400).
const GAME_CODES: Record<Game, string> = { sudoku: 'SU', 'jigsaw-sudoku': 'JS', nonogram: 'NO', maze: 'MZ', 'word-search': 'WS', slitherlink: 'SL', futoshiki: 'FU', codeword: 'CW', calcudoku: 'CD', 'fill-in': 'FI', 'light-up': 'LU', hitori: 'HI', binairo: 'BI', arrowword: 'AW', bridges: 'BR', crossword: 'CR', 'star-battle': 'SB', kakuro: 'KK', 'killer-sudoku': 'KS' };
const BAND_CODES: Record<Difficulty, string> = { easy: 'E', medium: 'M', hard: 'H', expert: 'X' };

/** Crockford's base 32: no I, L, O or U, so a hand-copied code is not misread. */
const SEED_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SEED = /^[0-9A-HJKMNP-TV-Z]{1,16}$/;
const SIZE = /^[0-9A-Z]{1,8}$/;
const CODE_PARTS = 4;
/** The fifth part of a code made from a word pack: `P`, then the pack version's letters and digits (#1053). */
const PACK_PART = /^P([0-9A-Z]{1,16})$/;

export interface PuzzleId {
  game: Game;
  /** The game's size token: `9` for a sudoku, `10X15` for a nonogram, `C12` for a circular maze, `13EN` for a crossword. */
  size: string;
  difficulty: Difficulty;
  seed: string;
  /**
   * The version of the word pack a word game was made from, as `packVersionToken` writes it; absent
   * for every other game and for a word game made from the bundled lists (#1053).
   */
  pack?: string;
}

/**
 * A pack version as a code holds it: its letters and digits, upper case, so `2027-01-01` is
 * `20270101`. Throws on a version with none, or with more than 16, which no code can carry.
 */
export function packVersionToken(version: string): string {
  const token = version.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!PACK_PART.test(`P${token}`)) throw new RangeError(`pack version «${version}» is not 1 to 16 letters or digits, leaving out dots, dashes and plus signs`);
  return token;
}

export function puzzleCode(id: PuzzleId): string {
  const size = id.size.toUpperCase();
  if (!SIZE.test(size)) throw new RangeError(`size «${id.size}» is not 1 to 8 letters or digits`);
  if (!SEED.test(id.seed)) throw new RangeError(`seed «${id.seed}» is not 1 to 16 base-32 characters`);
  const code = `${GAME_CODES[id.game]}-${size}-${BAND_CODES[id.difficulty]}-${id.seed}`;
  if (id.pack === undefined) return code;
  if (!PACK_PART.test(`P${id.pack}`)) throw new RangeError(`pack «${id.pack}» is not 1 to 16 upper-case letters or digits`);
  return `${code}-P${id.pack}`;
}

/** The id a code names, or an error saying which part is wrong. Case and spaces are forgiven. */
export function parsePuzzleCode(code: string): PuzzleId {
  const parts = code.trim().toUpperCase().split('-');
  if (parts.length !== CODE_PARTS && parts.length !== CODE_PARTS + 1) throw new RangeError(`«${code}» is not GAME-SIZE-BAND-SEED`);
  const [gameCode, size, bandCode, seed, packPart] = parts;
  const game = GAMES.find(g => GAME_CODES[g] === gameCode);
  if (!game) throw new RangeError(`«${gameCode}» is not a game code`);
  const difficulty = DIFFICULTIES.find(d => BAND_CODES[d] === bandCode);
  if (!difficulty) throw new RangeError(`«${bandCode}» is not a difficulty code`);
  if (!SIZE.test(size)) throw new RangeError(`«${size}» is not a size`);
  if (!SEED.test(seed)) throw new RangeError(`«${seed}» is not a seed`);
  if (packPart === undefined) return { game, size, difficulty, seed };
  const pack = PACK_PART.exec(packPart)?.[1];
  if (pack === undefined) throw new RangeError(`«${packPart}» is not a word pack version`);
  return { game, size, difficulty, seed, pack };
}

/** A seed in the code's alphabet from a non-negative integer, such as a clock or a counter. */
export function seedFromNumber(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${value} is not a non-negative integer`);
  let n = value;
  let out = '';
  do {
    out = SEED_ALPHABET[n % 32] + out;
    n = Math.floor(n / 32);
  } while (n > 0);
  return out;
}

/** The seed of the daily puzzle of a calendar date, `YYYY-MM-DD`: the same for everyone that day. */
export function dailySeed(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError(`«${date}» is not YYYY-MM-DD`);
  return `D${match[1]}${match[2]}${match[3]}`;
}
