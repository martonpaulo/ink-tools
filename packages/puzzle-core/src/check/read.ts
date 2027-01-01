/**
 * Read the digits or letters a player wrote in a grid, and compare them with the solution (#382).
 *
 * The method is the one the digit probe chose (#378, device round 11): one recognition call per
 * grid row, about 0.85 s, against 0.44 s per cell, and the row call read all nine digits right.
 * A row call answers one string with spaces the recogniser chooses, so the answer goes back to the
 * row's cells by position only when it counts them exactly; otherwise that row is read cell by cell.
 * A cell that gives no text is `unread`, never `wrong`, so «Check» raises no false alarm.
 *
 * The recogniser is the host's (`recognizeElements` on the tablet), passed in as a port.
 */
import { cellCenter, type Grid } from '../page/grid';
import { strokesByCell, type InkStroke } from './cells';

/** The recogniser's answer: its text, null when it found none, or the failure. */
export type ReadText = { ok: true; text: string | null } | { ok: false; message: string };
export type Recognize<E> = (elements: E[]) => Promise<ReadText>;

/**
 * What a cell holds: one digit, a number of one or more digits (a 16 x 16 sudoku's 12), or one
 * letter of any language.
 */
export type Alphabet = 'digit' | 'number' | 'letter';

export type CellRead =
  | { readonly index: number; readonly status: 'empty' }
  | { readonly index: number; readonly status: 'read'; readonly text: string }
  | { readonly index: number; readonly status: 'unread'; readonly reason: string };

export interface CheckResult {
  readonly wrong: number[];
  readonly right: number[];
  readonly empty: number[];
  readonly unread: { index: number; reason: string }[];
}

/**
 * [inference] the misreads the recogniser makes between digits and letters, folded towards what
 * the cell holds. Round 8 (#378) read G and Q as 9, I as «.» and L as I; capitals came back lower case.
 * Read cell by cell on a Kakuro (tablet row 160, #584), an 8 of two stacked loops came back «◦» and
 * a 1 with a flag «/». No game of digits expects a 0, so «◦» folds to the 8 its strokes showed.
 */
const AS_DIGIT: Readonly<Record<string, string>> = { O: '0', I: '1', L: '1', '|': '1', '/': '1', Z: '2', S: '5', B: '8', '◦': '8', G: '9', Q: '9' };
/**
 * A whole read that stands for a two-digit number. In a 16 x 16 sudoku cell the tablet read a
 * synthetic 11 as «M» and 14 as «H» (#634). Only the whole token folds: «1M» stays unread, so an
 * uncertain read never marks a right cell wrong.
 */
const AS_NUMBER: Readonly<Record<string, string>> = { M: '11', H: '14' };
/**
 * [measured] the tablet's misreads in a letter cell, folded towards a letter. On a Fill-in page
 * (Manta, es_ES, #398) a lone lowercase «l» came back «I», «1» or «/», and a written «x» came back «✗».
 */
const AS_LETTER: Readonly<Record<string, string>> = { '0': 'O', '1': 'I', '|': 'I', '/': 'I', '2': 'Z', '5': 'S', '8': 'B', '9': 'G', '✗': 'X' };
/**
 * Letters whose handwritten strokes the recogniser cannot tell apart: a lone lowercase «l» and a
 * capital «I» are one upright line, so a letter cell that expects either takes the other (#398).
 * shortcut: a player who writes I in an L cell is marked right; drop the twin if the host ever
 * returns the letter's case from a lone line.
 */
const LETTER_TWIN: Readonly<Record<string, string>> = { L: 'I' };

/** Whether a read value is the expected one; in a letter cell, a twin counts as the letter. */
function sameValue(read: string, want: string, alphabet: Alphabet): boolean {
  if (alphabet !== 'letter') return read === want;
  return (LETTER_TWIN[read] ?? read) === (LETTER_TWIN[want] ?? want);
}
const VALID: Readonly<Record<Alphabet, RegExp>> = { digit: /^[0-9]$/, number: /^[0-9]+$/, letter: /^\p{L}$/u };
const SINGLE: Readonly<Record<Alphabet, boolean>> = { digit: true, number: false, letter: true };

/**
 * The text as the alphabet reads it: trimmed, upper case, inner spaces dropped and the usual
 * misreads folded; null when it is still not a value of the alphabet.
 */
export function normalizeRead(text: string, alphabet: Alphabet): string | null {
  const fold = alphabet === 'letter' ? AS_LETTER : AS_DIGIT;
  const compact = text.replace(/\s+/g, '').toUpperCase();
  const whole = alphabet === 'number' ? AS_NUMBER[compact] : undefined;
  const value = whole ?? [...compact].map(ch => fold[ch] ?? ch).join('');
  return VALID[alphabet].test(value) ? value : null;
}

async function call<E>(recognize: Recognize<E>, elements: E[]): Promise<ReadText> {
  try {
    return await recognize(elements);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

function readOf(index: number, raw: string, alphabet: Alphabet): CellRead {
  const text = normalizeRead(raw, alphabet);
  return text === null ? { index, status: 'unread', reason: `read «${raw}», not a ${alphabet}` } : { index, status: 'read', text };
}

/**
 * The row's answer split into one piece per inked cell, in order, or null when it does not count
 * them: whitespace tokens first, then, for one symbol per cell, single characters.
 */
function splitRow(text: string, count: number, alphabet: Alphabet): string[] | null {
  const tokens = text.trim().split(/\s+/).filter(token => token.length > 0);
  const single = SINGLE[alphabet];
  if (tokens.length === count && (!single || tokens.every(token => [...token].length === 1))) return tokens;
  const characters = [...text.replace(/\s+/g, '')];
  return single && characters.length === count ? characters : null;
}

/**
 * The cell's strokes cut at the widest horizontal gap between them, left group first, or null when
 * every stroke overlaps the next across the cell, so there is no gap to cut at.
 */
function splitAtGap<E>(strokes: readonly InkStroke<E>[]): [InkStroke<E>[], InkStroke<E>[]] | null {
  const spans = strokes
    .map(stroke => ({ stroke, left: Math.min(...stroke.points.map(p => p.x)), right: Math.max(...stroke.points.map(p => p.x)) }))
    .sort((a, b) => a.left - b.left);
  let reach = -Infinity;
  let cut = -1;
  let widest = 0;
  spans.forEach((span, i) => {
    if (i > 0 && span.left - reach > widest) {
      widest = span.left - reach;
      cut = i;
    }
    reach = Math.max(reach, span.right);
  });
  if (cut < 0) return null;
  return [spans.slice(0, cut).map(span => span.stroke), spans.slice(cut).map(span => span.stroke)];
}

/**
 * A number cell that gave no text, read again one group of strokes at a time: a small synthetic 11
 * in a 9 mm cell gave no text whole, while one digit alone reads (#635). The cell reads only when
 * each group reads as one digit; otherwise it stays unread.
 */
async function readDigitsApart<E>(strokes: readonly InkStroke<E>[], recognize: Recognize<E>): Promise<string | null> {
  const groups = splitAtGap(strokes);
  if (!groups) return null;
  const digits: string[] = [];
  for (const group of groups) {
    const answer = await call(recognize, group.map(stroke => stroke.element));
    const digit = answer.ok && answer.text !== null ? normalizeRead(answer.text, 'digit') : null;
    if (digit === null) return null;
    digits.push(digit);
  }
  return digits.join('');
}

/**
 * [measured] a closed loop, as a share of its larger side: its ends this close, its smaller side at
 * least this share, its ink at least this long. On a Fill-in page (Manta, #398) a lone one-stroke o
 * gave no text alone, while an o inside a longer row read right; inkctl's o closes with no gap and
 * runs 3.2 times its side, its c leaves a gap of 0.72 and its e of 0.9.
 */
const LOOP_GAP = 0.25;
const LOOP_ROUND = 0.5;
const LOOP_LENGTH = 2.5;
/** The fewest points a stroke needs to close a loop: three corners and the way back. */
const LOOP_MIN_POINTS = 4;

/** Whether the cell's ink is one stroke that closes on itself, as a written o or O. */
function isClosedLoop(strokes: readonly InkStroke<unknown>[]): boolean {
  if (strokes.length !== 1) return false;
  const points = strokes[0].points;
  if (points.length < LOOP_MIN_POINTS) return false;
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const side = Math.max(width, height);
  if (side === 0 || Math.min(width, height) < LOOP_ROUND * side) return false;
  const first = points[0];
  const last = points[points.length - 1];
  if (Math.hypot(last.x - first.x, last.y - first.y) > LOOP_GAP * side) return false;
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return length >= LOOP_LENGTH * side;
}

async function readCell<E>(index: number, strokes: readonly InkStroke<E>[], recognize: Recognize<E>, alphabet: Alphabet): Promise<CellRead> {
  const answer = await call(recognize, strokes.map(stroke => stroke.element));
  if (!answer.ok) return { index, status: 'unread', reason: answer.message };
  if (answer.text === null || answer.text.trim() === '') {
    if (alphabet === 'letter' && isClosedLoop(strokes)) return { index, status: 'read', text: 'O' };
    const apart = alphabet === 'number' ? await readDigitsApart(strokes, recognize) : null;
    return apart === null ? { index, status: 'unread', reason: 'no text' } : { index, status: 'read', text: apart };
  }
  return readOf(index, answer.text, alphabet);
}

/**
 * Reads the given cells of the grid from the page's strokes, one call per row with ink, and a call
 * per cell for a row whose answer does not count its inked cells. Answers one read per given cell,
 * in the given order; a cell with no ink is `empty` and costs no call.
 *
 * With `expected`, a row answer that is the expected values less a few, in one way only, names the
 * cells whose ink the call lost: those are read alone, and the rest of the row again in one call,
 * read as a row is. On the Manta a 12 x 12 Kakuro's rows lost an 8 each, as «961794 68» for 9 cells,
 * and reading those rows cell by cell took 24 of the Check's 35 calls, 0.5 s each (#570). The rest
 * call reads only cells whose answer came back in order, so it trusts the recognizer no more than a
 * row call does; when it does not count its cells either, they are read cell by cell.
 *
 * With `expected`, a cell whose piece of the row answer is not a value of the alphabet, or is not
 * the expected value, is read again alone, and that read stands: the row call reads a word, and
 * the word can bend a right letter. On a Fill-in page (Manta, #398) the row TRAGIC came back
 * «t + a o i a», its r as «+», its g as «o» and its c as «a». A cell is marked wrong only when it
 * reads wrong alone too, for one more call per such cell.
 */
export async function readCells<E>(
  grid: Grid,
  strokes: readonly InkStroke<E>[],
  cells: readonly number[],
  recognize: Recognize<E>,
  alphabet: Alphabet,
  expected?: ReadonlyMap<number, string>,
): Promise<CellRead[]> {
  const byCell = strokesByCell(grid, strokes, new Set(cells));
  const reads = new Map<number, CellRead>();
  const rows = new Map<number, number[]>();
  for (const index of new Set(cells)) {
    if (!byCell.has(index)) {
      reads.set(index, { index, status: 'empty' });
      continue;
    }
    const row = Math.floor(index / grid.columns);
    const list = rows.get(row);
    if (list) list.push(index);
    else rows.set(row, [index]);
  }
  const x = (index: number): number => cellCenter(grid, index % grid.columns, Math.floor(index / grid.columns))[0];
  const inkOf = (index: number): readonly InkStroke<E>[] => byCell.get(index) ?? [];
  const readRow = async (inked: readonly number[], recover: boolean): Promise<void> => {
    const answer = await call(
      recognize,
      inked.flatMap(index => inkOf(index).map(stroke => stroke.element)),
    );
    const pieces = answer.ok && answer.text !== null ? splitRow(answer.text, inked.length, alphabet) : null;
    if (pieces) {
      for (const [i, index] of inked.entries()) {
        const read = readOf(index, pieces[i], alphabet);
        reads.set(index, doubtful(read, expected?.get(index), alphabet) ? await readCell(index, inkOf(index), recognize, alphabet) : read);
      }
      return;
    }
    const lost = recover && answer.ok && answer.text !== null && expected ? lostCells(answer.text, inked, expected, alphabet) : null;
    if (lost) {
      for (const index of lost) reads.set(index, await readCell(index, inkOf(index), recognize, alphabet));
      await readRow(inked.filter(index => !lost.includes(index)), false);
      return;
    }
    for (const index of inked) reads.set(index, await readCell(index, inkOf(index), recognize, alphabet));
  };
  for (const inked of rows.values()) {
    inked.sort((a, b) => x(a) - x(b));
    await readRow(inked, true);
  }
  return cells.map(index => reads.get(index) as CellRead);
}

/**
 * The cells a row answer left out, when the answer is the expected values of the inked cells with
 * some left out, and only one choice of cells gives it; else null. Only for one symbol per cell, and
 * only when at least two cells are left to read again in one call, so the way back never costs more
 * calls than reading each cell alone.
 */
function lostCells(text: string, inked: readonly number[], expected: ReadonlyMap<number, string>, alphabet: Alphabet): number[] | null {
  if (!SINGLE[alphabet]) return null;
  const got = [...text.replace(/\s+/g, '')].map(ch => normalizeRead(ch, alphabet));
  const want = inked.map(index => {
    const value = expected.get(index);
    return value === undefined ? null : normalizeRead(value, alphabet);
  });
  if (got.length === 0 || got.length > inked.length - 1 || got.some(ch => ch === null) || want.some(ch => ch === null)) return null;
  // The answer is a subsequence of the expected values in one way only when its earliest and its
  // latest match use the same cells.
  const earliest: number[] = [];
  for (let i = 0, j = 0; i < got.length; i++, j++) {
    while (j < want.length && !sameValue(got[i] as string, want[j] as string, alphabet)) j++;
    if (j === want.length) return null;
    earliest.push(j);
  }
  for (let i = got.length - 1, j = want.length - 1; i >= 0; i--, j--) {
    while (!sameValue(got[i] as string, want[j] as string, alphabet)) j--;
    if (j !== earliest[i]) return null;
  }
  const lost = inked.filter((_, j) => !earliest.includes(j));
  return inked.length - lost.length >= 2 ? lost : null;
}

/** Whether a cell's piece of a row answer is worth reading again alone: not a value, or not the expected one. */
function doubtful(read: CellRead, expected: string | undefined, alphabet: Alphabet): boolean {
  if (expected === undefined) return false;
  if (read.status !== 'read') return true;
  const want = normalizeRead(expected, alphabet);
  return want !== null && !sameValue(read.text, want, alphabet);
}

/**
 * Compares the reads with the solution's values, for the cells the player fills only: a given
 * cell's printed clue is not in `expected` and is never checked. A cell with no read is unread.
 */
export function checkCells(expected: ReadonlyMap<number, string>, reads: readonly CellRead[], alphabet: Alphabet): CheckResult {
  const byIndex = new Map(reads.map(read => [read.index, read]));
  const result: CheckResult = { wrong: [], right: [], empty: [], unread: [] };
  for (const [index, value] of expected) {
    const want = normalizeRead(value, alphabet);
    if (want === null) throw new Error(`cell ${index} expects «${value}», which is not a ${alphabet}`);
    const read = byIndex.get(index);
    if (!read) result.unread.push({ index, reason: 'not read' });
    else if (read.status === 'empty') result.empty.push(index);
    else if (read.status === 'unread') result.unread.push({ index, reason: read.reason });
    else (sameValue(read.text, want, alphabet) ? result.right : result.wrong).push(index);
  }
  return result;
}
