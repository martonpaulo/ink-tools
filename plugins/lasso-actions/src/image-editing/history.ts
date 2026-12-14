/**
 * Where Retouch keeps each picture's states for Undo, Redo and Revert to Original (#136, #672). The page keeps
 * only the newest picture, so the original and each earlier state stay as PNG files in Retouch's
 * folder, listed in one JSON file. A picture is found again by its note, page and rect, which
 * Retouch itself wrote, so the next lasso of the same picture finds its states.
 *
 * Pure: no file or SDK call; `edit.ts` reads and writes the JSON and removes the dropped files.
 */
import type {Rect} from '@ink-tools/ink-core';

/**
 * States per picture, the original and the states Redo can bring back included; the oldest edit
 * after the original goes first. Redo adds no file beyond it (#672).
 */
export const MAX_STATES = 10;
/** Pictures with states; the one edited longest ago goes first, with its files. */
export const MAX_PICTURES = 30;
/** Page pixels a rect may move and still be the same picture: the host may round [inference]. */
export const RECT_TOLERANCE = 2;

/**
 * One picture as it was: its file, its size, and, since Trim moves the top left (#132), the page
 * point of its top left. A history written before #132 has no `left` and `top`; such a state goes
 * back at the picture's current top left.
 */
export type State = {
  path: string;
  width: number;
  height: number;
  left?: number;
  top?: number;
};

/** Where `state` goes back on the page in place of the picture at `rect`. */
export function stateRect(rect: Rect, state: State): Rect {
  return state.left === undefined || state.top === undefined
    ? rect
    : {...rect, left: state.left, top: state.top};
}

export type Entry = {
  note: string;
  page: number;
  rect: Rect;
  /** Oldest first: `states[0]` is the original, the last one is on the page. */
  states: State[];
  /**
   * The states Undo stepped back from, for Redo (#672): the last one comes back first. A new edit
   * or a Revert drops them, as every editor does. A history written before #672 has none.
   */
  ahead?: State[];
  /** When it was last edited, in ms, for {@link MAX_PICTURES}. */
  used: number;
};

export type History = {version: 1; entries: Entry[]};

export const EMPTY: History = {version: 1, entries: []};

/**
 * The history in `text`; a missing file is empty, and a file that is not a history is null, so the
 * caller stops instead of writing over the originals it lists.
 */
export function parseHistory(text: string | null): History | null {
  if (text === null) {
    return EMPTY;
  }
  try {
    const value = JSON.parse(text) as Partial<History>;
    if (value?.version === 1 && Array.isArray(value.entries)) {
      return {version: 1, entries: value.entries};
    }
  } catch {
    // Not JSON: refused below.
  }
  return null;
}

const near = (a: number, b: number) => Math.abs(a - b) <= RECT_TOLERANCE;

export function sameRect(a: Rect, b: Rect): boolean {
  return (
    near(a.left, b.left) &&
    near(a.top, b.top) &&
    near(a.right, b.right) &&
    near(a.bottom, b.bottom)
  );
}

export type Place = {note: string; page: number; rect: Rect};

/** Every file `entry` names: its states and the ones Redo can bring back. */
export function entryPaths(entry: Entry): string[] {
  return [...entry.states, ...(entry.ahead ?? [])].map(s => s.path);
}

/**
 * The files of `before` that `after` no longer names, once each: Revert puts the original back as
 * a later state of the same file, so a dropped state may still be named (#672).
 */
function dropped(before: string[], after: string[]): string[] {
  const kept = new Set(after);
  return [...new Set(before)].filter(path => !kept.has(path));
}

function indexOf(history: History, place: Place): number {
  return history.entries.findIndex(
    e =>
      e.note === place.note &&
      e.page === place.page &&
      sameRect(e.rect, place.rect),
  );
}

export function findEntry(history: History, place: Place): Entry | null {
  const index = indexOf(history, place);
  return index < 0 ? null : history.entries[index];
}

/**
 * Where a picture of `size` goes when it replaces the one at `rect`: the same top-left corner,
 * moved left only as far as it must to stay inside a page `pageWidth` wide.
 */
export function placeAt(
  rect: Rect,
  size: {width: number; height: number},
  pageWidth: number,
): Rect {
  const left = Math.max(0, Math.min(rect.left, pageWidth - size.width));
  return {
    left,
    top: rect.top,
    right: left + size.width,
    bottom: rect.top + size.height,
  };
}

export type Change = {history: History; drop: string[]};

/**
 * The history after an edit put `result` on the page at `rect`. A picture seen for the first time
 * also records `original`, the state before the edit.
 */
export function recordEdit(
  history: History,
  place: Place,
  rect: Rect,
  result: State,
  original: State | null,
  now: number,
): Change {
  const drop: string[] = [];
  const index = indexOf(history, place);
  const entries = [...history.entries];
  let states: State[];
  if (index < 0) {
    if (original === null) {
      throw Error('a picture seen for the first time needs its original');
    }
    states = [original, result];
  } else {
    const known = entries[index];
    states = [...known.states, result];
    while (states.length > MAX_STATES) {
      states.splice(1, 1);
    }
    // A new edit after an Undo drops what Redo could bring back.
    drop.push(...dropped(entryPaths(known), states.map(s => s.path)));
    entries.splice(index, 1);
  }
  entries.push({note: place.note, page: place.page, rect, states, used: now});
  entries.sort((a, b) => a.used - b.used);
  while (entries.length > MAX_PICTURES) {
    const oldest = entries.shift() as Entry;
    drop.push(...dropped(entryPaths(oldest), []));
  }
  return {history: {version: 1, entries}, drop};
}

export type Step = {
  /** The state to put on the page. */
  show: State;
  /** The history once that state is on the page at `rect`. */
  after: (rect: Rect, now: number) => Change;
};

/** The history with `entry` replaced by `next`, used `now`, and the files it no longer names. */
function replaceEntry(history: History, entry: Entry, next: Entry, now: number): Change {
  const entries = history.entries.filter(e => e !== entry);
  const kept: Entry = {
    note: next.note,
    page: next.page,
    rect: next.rect,
    states: next.states,
    used: now,
  };
  // An empty Redo list is left out, so the file reads as before #672.
  entries.push(next.ahead?.length ? {...kept, ahead: next.ahead} : kept);
  const named = entries.flatMap(entryPaths);
  return {history: {version: 1, entries}, drop: dropped(entryPaths(entry), named)};
}

/**
 * Undo: the state before the one on the page. The state it steps back from waits for Redo, so it
 * keeps its file; back at the original, the entry holds the original, which the next edit reads
 * with no lasso preview (#134). Null when the picture has nothing to undo.
 */
export function undoStep(history: History, place: Place): Step | null {
  const entry = findEntry(history, place);
  if (!entry || entry.states.length < 2) {
    return null;
  }
  const top = entry.states[entry.states.length - 1];
  return {
    show: entry.states[entry.states.length - 2],
    after: (rect, now) =>
      replaceEntry(
        history,
        entry,
        {...entry, rect, states: entry.states.slice(0, -1), ahead: [...(entry.ahead ?? []), top]},
        now,
      ),
  };
}

/** Redo (#672): the state the last Undo stepped back from. Null when there is none. */
export function redoStep(history: History, place: Place): Step | null {
  const entry = findEntry(history, place);
  const ahead = entry?.ahead ?? [];
  if (!entry || ahead.length === 0) {
    return null;
  }
  const show = ahead[ahead.length - 1];
  return {
    show,
    after: (rect, now) =>
      replaceEntry(
        history,
        entry,
        {...entry, rect, states: [...entry.states, show], ahead: ahead.slice(0, -1)},
        now,
      ),
  };
}

/**
 * Revert to Original: the first state, put back as one more step, so Undo takes it back (owner,
 * 2026-12-03, #672). Like a new edit it drops what Redo could bring back, and the oldest edit goes
 * at the cap. Null when the original is already on the page.
 */
export function restoreStep(history: History, place: Place): Step | null {
  const entry = findEntry(history, place);
  if (!entry || entry.states.length < 2) {
    return null;
  }
  const original = entry.states[0];
  if (entry.states[entry.states.length - 1].path === original.path) {
    return null;
  }
  return {
    show: original,
    // The host copies the PNG it shows (docs/supernote.md, #130), so one file serves both states.
    after: (rect, now) => {
      const states = [...entry.states, original];
      while (states.length > MAX_STATES) {
        states.splice(1, 1);
      }
      return replaceEntry(history, entry, {...entry, rect, states, ahead: []}, now);
    },
  };
}

/** What the editor's history pill can do for a picture now (#672). */
export type Steps = {undo: boolean; redo: boolean; revert: boolean};

/** The steps `entry` allows; a picture Image Editing never changed allows none. */
export function stepsOf(entry: Entry | null): Steps {
  if (!entry) {
    return {undo: false, redo: false, revert: false};
  }
  const top = entry.states[entry.states.length - 1];
  return {
    undo: entry.states.length >= 2,
    redo: (entry.ahead ?? []).length > 0,
    revert: entry.states.length >= 2 && top.path !== entry.states[0].path,
  };
}

/** The path of the state on the page, or null for a picture Image Editing never changed. */
export function topPath(entry: Entry | null): string | null {
  return entry ? entry.states[entry.states.length - 1].path : null;
}

/**
 * The editor's Cancel (#672): straight back to the state that was on the page when the editor
 * opened, `path`, or to the original when it was null, in one write. The states after it wait for
 * Redo, as after that many Undos. Null when that state is already on the page, or when it is gone.
 * shortcut: a state is found by its file; one dropped since the open (an Undo past it, then a new
 * edit, drops it with its file) cannot come back, so Cancel then leaves the picture as it is.
 */
export function seekStep(history: History, place: Place, path: string | null): Step | null {
  const entry = findEntry(history, place);
  if (!entry) {
    return null;
  }
  const line = [...entry.states, ...[...(entry.ahead ?? [])].reverse()];
  const top = entry.states.length - 1;
  // Revert puts the original back under its own file, so the newest copy at or below the top
  // wins; past the top, the first one Redo would reach.
  const paths = line.map(s => s.path);
  let index = path === null ? 0 : paths.slice(0, top + 1).lastIndexOf(path);
  if (index < 0) {
    index = paths.findIndex((p, i) => i > top && p === path);
  }
  if (index < 0 || index === top) {
    return null;
  }
  const show = line[index];
  return {
    show,
    after: (rect, now) =>
      replaceEntry(
        history,
        entry,
        {...entry, rect, states: line.slice(0, index + 1), ahead: line.slice(index + 1).reverse()},
        now,
      ),
  };
}
