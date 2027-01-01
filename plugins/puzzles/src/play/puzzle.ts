/**
 * What a Puzzles game gives the shared game view (#386): its choices, a new page from them, and for
 * a puzzle the one a code names again, with its «Check» and its answer. A pass-and-play board
 * (#402) gives only the new page: no `open`, so the view never looks for it on a page. Each game's
 * file in `src/games/` fills this from `@ink-tools/puzzle-core`, which holds the logic, the page and
 * the check (`docs/architecture.md` › Layer rules); the view only shows what these return.
 */
import type {Choice} from '@ink-tools/ui-kit';
import type {Box, Hand, InkStroke, Orientation, Raster, Recognize} from '@ink-tools/puzzle-core';

export type Choices = Readonly<Record<string, string>>;

/** One choice of the game before a new page, such as the shape or the difficulty. */
export type PuzzleOption = {
  id: string;
  title: string;
  /** Its choices, or those the earlier choices allow, such as the bands of the chosen size (#390). */
  choices: readonly Choice<string>[] | ((earlier: Choices) => readonly Choice<string>[]);
  /** The value picked when the view opens. */
  initial: string;
  /**
   * What the earlier choices hold back from this one, under its last value, such as «2 stars from
   * 8 x 8.» (#392): a choice the earlier ones narrow says so, never only changes.
   */
  note?: (earlier: Choices) => string | undefined;
};

/** The choices `option` offers after `earlier`. */
export const offered = (option: PuzzleOption, earlier: Choices): readonly Choice<string>[] =>
  typeof option.choices === 'function' ? option.choices(earlier) : option.choices;

/** Whether `option` offers `value` after `earlier` as a choice that can be picked (#398). */
const picks = (option: PuzzleOption, earlier: Choices, value: string | undefined): boolean =>
  offered(option, earlier).some(choice => choice.value === value && choice.unavailable === undefined);

/**
 * `choices` with each option, in order, on a value it offers after the earlier ones: a value it no
 * longer offers, such as a band the new size lacks, or one that cannot be picked, such as a
 * language with no word list, falls to its first one that can (#390, #398).
 */
export function settle(options: readonly PuzzleOption[], choices: Choices): Choices {
  const out: Record<string, string> = {};
  for (const option of options) {
    const list = offered(option, out);
    const value = choices[option.id];
    out[option.id] = picks(option, out, value) ? value : (list.find(choice => choice.unavailable === undefined) ?? list[0]).value;
  }
  return out;
}

/**
 * The choices a game's view opens on (#569): each option's kept value when it still offers it after
 * the earlier ones, else its initial one; a game never used, `kept` null, opens on its defaults.
 */
export function recalled(options: readonly PuzzleOption[], kept: Choices | null): Choices {
  const out: Record<string, string> = {};
  for (const option of options) {
    const value = kept?.[option.id];
    out[option.id] = value !== undefined && picks(option, out, value) ? value : option.initial;
  }
  return settle(options, out);
}

/** The page a puzzle is drawn for. */
export type PageShape = {orientation: Orientation; hand: Hand};

/** What «Check» found: the page with the marks, for the view only, the wrong and the unread entries it marked. */
export type Verdict = {picture: Raster; wrong: number; unread: number; solved: boolean; why?: readonly string[]};

/**
 * What the recognizer answered for each unread cell, as `r6c2: read «\», not a digit`, rows and
 * columns counted from 1. For the Puzzles debug log only, never shown to the player (#584).
 */
export function unreadWhy(unread: readonly {index: number; reason: string}[], columns: number): string[] {
  return unread.map(cell => `r${Math.floor(cell.index / columns) + 1}c${(cell.index % columns) + 1}: ${cell.reason}`);
}

/** A new page: the name of its background and the picture drawn as it. */
export type GamePage = {
  /** A puzzle's code, `MZ-10X13-E-7K2Q9X`, or a board's name and seed, `gomoku-7K2Q9X`. */
  code: string;
  page: Raster;
  /** How long drawing the page took, in milliseconds, which «Add Page» logs apart from making the puzzle (#379). */
  drawMs?: number;
};

/** The clock of the «Add Page» times (#379): milliseconds, as fine as the runtime gives them. */
export const clock = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());

/**
 * The page `draw` makes of a puzzle already made, timed apart from the making (#379): `made` is
 * the argument, so its generation ran before this call and `drawMs` holds the drawing alone.
 */
export function drawn<P, G extends GamePage>(made: P, draw: (made: P) => G): G & {drawMs: number} {
  const start = clock();
  const page = draw(made);
  return {...page, drawMs: clock() - start};
}

/**
 * The time of each step of one press, in the order they ran, for one log line (#570): a device round
 * reads which step of «Check» or «Show Solution» holds the seconds. `step` ends the step running
 * since the last one; `read` adds one recognition call and its time, which the line counts apart.
 */
export function stepTimes(now: () => number = clock) {
  const steps: string[] = [];
  let last = now();
  let reads = 0;
  let readMs = 0;
  const ms = (value: number) => `${Math.round(value)} ms`;
  return {
    step(name: string): void {
      const at = now();
      steps.push(`${name} ${ms(at - last)}`);
      last = at;
    },
    read(elapsed: number): void {
      reads += 1;
      readMs += elapsed;
    },
    /** `page 40 ms, puzzle 900 ms, ink 300 ms, read 12 calls 8000 ms, check 9500 ms`. */
    line(): string {
      return [...steps, ...(reads > 0 ? [`read ${reads} calls ${ms(readMs)}`] : [])].join(', ');
    },
  };
}

/**
 * What «Hint» found (#661): the entries to fix first, as «Check» marks them; or a note, with the
 * page and one cell circled when the note is about a cell.
 */
/** `solved`: the page is already solved, which the view shows as its solved screen (#753). */
export type Hint = {kind: 'mistakes'; verdict: Verdict} | {kind: 'note'; picture: Raster; note: string} | {kind: 'solved'; picture: Raster};

/** One puzzle on its page: its check and its answer, and its hint in a game with a step solver. */
export type Puzzle = GamePage & {
  check: (ink: readonly InkStroke<object>[], read: Recognize<object>) => Promise<Verdict>;
  /** Present exactly when the game's `hints` is set; it reads only, so the note never changes. */
  hint?: (ink: readonly InkStroke<object>[], read: Recognize<object>) => Promise<Hint>;
  /** The page with the answer on it, which the view shows and the note never gets. */
  answer: () => Raster;
  /** The puzzle area of the page, which «Check» shows in place of the whole page (#819); found when asked, so «Add Page» pays nothing. */
  area: () => Box;
};

/** The game list's tabs, in their order; the first is the one a first opening shows (#665). */
export const CATEGORIES = ['logic', 'words', 'mazes', 'two-players'] as const;
/** The tab a game is listed under (#665). */
export type Category = (typeof CATEGORIES)[number];

export type PuzzleGame = {
  /** `@ink-tools/puzzle-core`'s game id, which its codes name: `maze`; a board's own: `gomoku`. */
  id: string;
  title: string;
  subtitle: string;
  /** The game list's tab it is under: a word game under `words` (#665). */
  category: Category;
  options: readonly PuzzleOption[];
  /** The note for entries «Check» could not read, when the shared one, «Write it again», does not fit the game. */
  unread?: (count: number) => string;
  /** The note for wrong entries, when the shared one, «circled», does not fit the game's mark (#393). */
  wrong?: (count: number) => string;
  /** What «This Page» adds after the size, read from the code's size token, when the size alone does not name the puzzle: Star Battle's stars per line. */
  sizeExtra?: (token: string) => string | undefined;
  /**
   * Set for a game whose solver gives one step with a named rule, whose `Puzzle` then has `hint`:
   * the view shows «Hint» before the puzzle is made (#595, #661).
   */
  hints?: true;
  /** A new page from the choices and a fresh seed: a puzzle, or an empty board. */
  create: (choices: Choices, seed: string, shape: PageShape) => GamePage;
  /**
   * The puzzle `code` names, the same as when it was made; throws on a code of another game. A
   * board has none: its page holds nothing to check or solve. Making a puzzle again from a code no
   * bank holds can take seconds on the tablet, so the view calls it only once «Check» or «Show
   * Solution» needs it (#595).
   */
  open?: (code: string, shape: PageShape) => Puzzle;
  /**
   * A word game's: whether the page `code` names was made from another word pack than the words
   * `open` reads now, so the same seed would make another puzzle (#1053). The view then offers no
   * «Check» and no «Show Solution» on it. Only the code is read, so the view asks before `open`.
   */
  older?: (code: string) => boolean;
};
