/**
 * The shared game view's test kit (#386, #397, #402): fake pages that record every call, a mount of
 * one game's view, and a press that lets the view's next frame and its ports' answers run. Each
 * game's test in `__tests__/` uses it.
 */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {pressables, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {SOLVED_VIEW_ID} from '@ink-tools/ui-kit';
import {cellCenter, encodePng, PAGE_LAYOUT, placedPageCode, type Grid, type InkStroke, type PageLayoutVersion, type ReadText} from '@ink-tools/puzzle-core';
import {THROWN_CODE} from '@ink-tools/sn-adapter/official';
import {GameView, type GameViewDeps} from '../src/play/GameView';
import type {Here, PagePorts, Place} from '../src/play/pages';
import type {KeptChoices} from '../src/play/kept';
import type {Choices, PuzzleGame} from '../src/play/puzzle';
import {playCopy} from '../src/play/copy';

export const SEED = '7K2Q9X';
export const HERE: Here = {notePath: '/storage/emulated/0/Note/Puzzles.note', page: 2, size: {width: 1920, height: 2560}, orientation: 'portrait'};

type FakeOptions = {
  /** The puzzle code the current page holds; its background's name adds the page layout. */
  code?: string | null;
  /** The layout the page was drawn by: the current one, or 1 for a page with no mark in its name (#553). */
  layout?: PageLayoutVersion;
  ink?: InkStroke<object>[];
  /** The tablet's reading of some strokes; by default it reads nothing. */
  read?: (elements: object[]) => ReadText;
  failHere?: boolean;
  /** Whether a page with no puzzle reads as empty, so «This Page» can be picked, or fails to read (#662). */
  empty?: boolean | 'fail';
  /** The first page of the puzzle the current page is an empty copy of, or a failed read (#663). */
  copyOf?: number | null | 'fail';
  /** Whether making the copy blank fails (#663). */
  failBlank?: boolean;
};

/**
 * Fake pages: every call is recorded, and every inserted page kept, with the page it went after.
 * `turn` moves to another page, as the page bar does while the view stays mounted (#542).
 */
export function fakePages({code = null, layout = PAGE_LAYOUT, ink = [], read = () => ({ok: true, text: null}), failHere = false, empty = false, copyOf = null, failBlank = false}: FakeOptions = {}) {
  const calls: string[] = [];
  /** What the view wrote to the plugin's log. */
  const lines: string[] = [];
  const inserted: {code: string; png: Uint8Array; after: number; place: Place}[] = [];
  /** The pages made blank, by index (#663). */
  const blanked: number[] = [];
  /** A page's background name: a page of layout 1 has the bare code. */
  const named = (puzzle: string | null) => (puzzle === null || layout === 1 ? puzzle : placedPageCode(puzzle, layout));
  const on = {here: HERE, code: named(code), failHere, empty};
  const turn = (page: number, pageCode: string | null = null) => {
    Object.assign(on, {here: {...HERE, page}, code: named(pageCode)});
  };
  const pages: PagePorts = {
    here: async () => {
      calls.push('here');
      return on.failHere ? {ok: false, code: THROWN_CODE, message: 'The handwriting app is not open'} : {ok: true, value: on.here};
    },
    codeOf: async () => {
      calls.push('codeOf');
      return {ok: true, value: on.code};
    },
    empty: async () => {
      calls.push('empty');
      return on.empty === 'fail' ? {ok: false, code: THROWN_CODE, message: 'getElements failed'} : {ok: true, value: on.empty};
    },
    copyOf: async () => {
      calls.push('copyOf');
      return copyOf === 'fail' ? {ok: false, code: THROWN_CODE, message: 'getNotePageTemplate failed'} : {ok: true, value: copyOf};
    },
    blank: async here => {
      calls.push('blank');
      if (failBlank) {return {ok: false, code: THROWN_CODE, message: 'page 2 is no longer an empty copy'};}
      blanked.push(here.page);
      return {ok: true, value: true};
    },
    insert: async (here, puzzle, png, place = 'after') => {
      calls.push('insert');
      inserted.push({code: puzzle, png, after: here.page, place});
      return {ok: true, value: true};
    },
    ink: async () => {
      calls.push('ink');
      return {ok: true, value: ink};
    },
    read: async (_here, elements) => {
      calls.push('read');
      return read(elements);
    },
    clear: async () => {
      calls.push('clear');
      return {ok: true, value: 0};
    },
    hide: async () => calls.push('hide'),
    show: async () => calls.push('show'),
    log: line => {
      lines.push(line);
    },
  };
  /** Makes the next page reads fail, or answer again. */
  const failReads = (fail: boolean) => {
    on.failHere = fail;
  };
  /** Makes the page read as empty, holding something, or failing to read, as a pen stroke or a turn does (#662). */
  const fill = (value: boolean | 'fail') => {
    on.empty = value;
  };
  return {pages, calls, lines, inserted, blanked, turn, failReads, fill};
}

/** Kept choices in memory (#569): `file` is what the device keeps, shared by every view given it. */
export function fakeKept(file: Record<string, Choices> = {}): KeptChoices & {file: Record<string, Choices>} {
  return {
    file,
    recall: async game => ({ok: true, value: file[game] ?? null}),
    keep: async (game, choices) => {
      file[game] = choices;
      return {ok: true, value: true};
    },
  };
}

/** One game's view on these pages, with a fixed seed and, unless given, no kept choices. */
/** A My Languages read of a tablet with no list (#726). */
const NO_LIST: NonNullable<GameViewDeps['myLanguages']> = async () => ({ok: true, value: null});

export async function mount(
  game: PuzzleGame,
  pages: PagePorts,
  onBack = () => {},
  kept: KeptChoices = fakeKept(),
  myLanguages: NonNullable<GameViewDeps['myLanguages']> = NO_LIST,
) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <GameView game={game} pages={pages} seed={() => SEED} kept={kept} myLanguages={myLanguages} onBack={onBack} onClose={() => {}} />,
    );
  });
  return tree;
}

/** The frames a press may wait on: one before a page is drawn, one before its puzzle is made (#595). */
const PRESS_FRAMES = 3;

/** Presses the control, then lets the view's next frames and its ports' answers run. */
export async function press(tree: ReactTestRenderer, label: string) {
  const [control] = pressables(tree.root, label);
  expect(control).toBeDefined();
  await act(async () => {
    control.props.onPress();
    for (let frame = 0; frame < PRESS_FRAMES; frame++) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  });
}

/** A written stroke reaches this share of the cell above and below its centre. */
const STROKE_REACH = 0.25;

/**
 * A cell game's page written by hand (#390, #383): a stroke in each of `cells`, tagged with what
 * `change` makes of its right value; `readDigits` reads the tags back, and an `x` as unreadable.
 */
export function writtenCells(
  grid: Grid,
  cells: Iterable<readonly [number, string]>,
  change: (cell: number, value: string) => string = (_cell, value) => value,
): InkStroke<object>[] {
  return [...cells].map(([cell, value]) => {
    const [x, y] = cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
    const reach = grid.cell * STROKE_REACH;
    return {points: [{x, y: y - reach}, {x, y: y + reach}], element: {digit: change(cell, value)}};
  });
}
export const readDigits = (elements: object[]): ReadText => {
  const digits = elements.map(element => (element as {digit: string}).digit);
  return digits.includes('x') ? {ok: true, text: null} : {ok: true, text: digits.join(' ')};
};

/** «Check» on a page holding `code` and `ink` says it is solved. */
export async function expectSolved(game: PuzzleGame, code: string, ink: InkStroke<object>[]) {
  const right = fakePages({code, ink, read: readDigits});
  const tree = await mount(game, right.pages);
  await press(tree, playCopy['here.check']);
  expectSolvedView(tree);
}

/** The one solved screen (#753): «Solved», its ✓ and its line, never the «Checked Page» of the other results. */
export function expectSolvedView(tree: ReactTestRenderer, note: string = playCopy['verdict.solved']) {
  expect(tree.root.findAll(node => node.props.testID === SOLVED_VIEW_ID && typeof node.type === 'string')).toHaveLength(1);
  expect(shownTexts(tree.root)).toEqual(expect.arrayContaining([playCopy['solved.title'], note]));
  expect(shownTexts(tree.root)).not.toContain(playCopy['verdict.title']);
  // A solved page reads as success, never as the open page's «so far» (#819).
  expect(shownTexts(tree.root)).not.toContain(playCopy['verdict.open']);
}

/**
 * Presses «Add Page» and expects one new page, `code`, drawn as `game` draws it from `choices`
 * and the fixed seed; the view closes before the insert, as its note reload can end the view.
 */
export async function expectAdded(tree: ReactTestRenderer, fake: ReturnType<typeof fakePages>, game: PuzzleGame, code: string, choices: Choices) {
  await press(tree, playCopy['new.add']);
  expect(fake.inserted.map(page => page.code)).toEqual([placedPageCode(code)]);
  expect(fake.calls).toEqual(['clear', 'here', 'codeOf', 'empty', 'here', 'hide', 'insert']);
  const again = game.create(choices, SEED, {orientation: HERE.orientation, hand: 'right'});
  expect(Buffer.from(fake.inserted[0].png).equals(Buffer.from(encodePng(again.page)))).toBe(true);
}
