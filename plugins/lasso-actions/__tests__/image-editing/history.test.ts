import {
  EMPTY,
  entryPaths,
  findEntry,
  MAX_PICTURES,
  MAX_STATES,
  parseHistory,
  Place,
  placeAt,
  recordEdit,
  redoStep,
  restoreStep,
  seekStep,
  stateRect,
  stepsOf,
  topPath,
  undoStep,
} from '../../src/image-editing/history';

const RECT = {left: 100, top: 200, right: 500, bottom: 500};
const PLACE: Place = {note: '/Note/a.note', page: 0, rect: RECT};
const state = (path: string, width = 400, height = 300) => ({path, width, height});

test('a missing file is an empty history and a broken one is refused', () => {
  expect(parseHistory(null)).toEqual(EMPTY);
  expect(parseHistory('not json')).toBeNull();
  expect(parseHistory('{"version":2,"entries":[]}')).toBeNull();
  const kept = recordEdit(EMPTY, PLACE, RECT, state('e'), state('o'), 1).history;
  expect(parseHistory(JSON.stringify(kept))).toEqual(kept);
});

test('the first edit keeps the original, and the same picture is found again', () => {
  const {history, drop} = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1);
  expect(drop).toEqual([]);
  expect(findEntry(history, PLACE)?.states.map(s => s.path)).toEqual(['o', 'e1']);
  // The host may round the rect by a pixel.
  const moved = {...PLACE, rect: {...RECT, left: 101, bottom: 499}};
  expect(findEntry(history, moved)).not.toBeNull();
  expect(findEntry(history, {...PLACE, page: 1})).toBeNull();
  expect(() => recordEdit(EMPTY, PLACE, RECT, state('e'), null, 1)).toThrow();
});

test('the states stop at the cap and always keep the original', () => {
  let history = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1).history;
  const dropped: string[] = [];
  for (let i = 2; i <= MAX_STATES + 2; i++) {
    const change = recordEdit(history, PLACE, RECT, state(`e${i}`), null, i);
    history = change.history;
    dropped.push(...change.drop);
  }
  const states = findEntry(history, PLACE)!.states;
  expect(states).toHaveLength(MAX_STATES);
  expect(states[0].path).toBe('o');
  expect(dropped).toEqual(['e1', 'e2', 'e3']);
});

test('the picture edited longest ago goes first, with its files', () => {
  let history = EMPTY;
  for (let i = 0; i <= MAX_PICTURES; i++) {
    const place = {...PLACE, page: i};
    const change = recordEdit(history, place, RECT, state(`e${i}`), state(`o${i}`), i);
    history = change.history;
    if (i === MAX_PICTURES) {
      expect(change.drop).toEqual(['o0', 'e0']);
    }
  }
  expect(history.entries).toHaveLength(MAX_PICTURES);
});

test('Undo steps back one state and keeps it for Redo; back at the original the entry holds it (#134, #672)', () => {
  let history = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1).history;
  history = recordEdit(history, PLACE, RECT, state('e2'), null, 2).history;
  const first = undoStep(history, PLACE)!;
  expect(first.show.path).toBe('e1');
  const after = first.after(RECT, 3);
  expect(after.drop).toEqual([]);
  const second = undoStep(after.history, PLACE)!;
  expect(second.show.path).toBe('o');
  const end = second.after(RECT, 4);
  expect(end.drop).toEqual([]);
  const entry = findEntry(end.history, PLACE)!;
  expect(entry.states.map(s => s.path)).toEqual(['o']);
  expect(entryPaths(entry).sort()).toEqual(['e1', 'e2', 'o']);
  expect(undoStep(end.history, PLACE)).toBeNull();
  expect(restoreStep(end.history, PLACE)).toBeNull();
  // The next edit finds the picture, records no second original and drops what Redo held.
  const next = recordEdit(end.history, PLACE, RECT, state('e3'), null, 5);
  expect(next.drop.sort()).toEqual(['e1', 'e2']);
  expect(findEntry(next.history, PLACE)).toMatchObject({states: [state('o'), state('e3')]});
  expect(findEntry(next.history, PLACE)?.ahead).toBeUndefined();
  expect(redoStep(next.history, PLACE)).toBeNull();
});

test('Undo then Redo returns the same state; a new edit after Undo clears Redo (#672)', () => {
  let history = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1).history;
  history = recordEdit(history, PLACE, RECT, state('e2'), null, 2).history;
  expect(redoStep(history, PLACE)).toBeNull();
  const before = findEntry(history, PLACE)!;
  const undone = undoStep(history, PLACE)!.after(RECT, 3).history;
  const redo = redoStep(undone, PLACE)!;
  expect(redo.show).toEqual(state('e2'));
  const redone = redo.after(RECT, 4);
  expect(redone.drop).toEqual([]);
  expect(findEntry(redone.history, PLACE)).toEqual({...before, used: 4});
  expect(redoStep(redone.history, PLACE)).toBeNull();
  // Two steps back come forward in their order.
  let back = undoStep(history, PLACE)!.after(RECT, 5).history;
  back = undoStep(back, PLACE)!.after(RECT, 6).history;
  expect(redoStep(back, PLACE)!.show.path).toBe('e1');
  back = redoStep(back, PLACE)!.after(RECT, 7).history;
  expect(redoStep(back, PLACE)!.show.path).toBe('e2');
  // A new edit after Undo clears Redo and drops its file.
  const fresh = recordEdit(undone, PLACE, RECT, state('e3'), null, 8);
  expect(fresh.drop).toEqual(['e2']);
  expect(redoStep(fresh.history, PLACE)).toBeNull();
});

test('Revert to Original is one more step that Undo takes back, and drops no file it still names (#672)', () => {
  let history = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1).history;
  history = recordEdit(history, PLACE, RECT, state('e2'), null, 2).history;
  const step = restoreStep(history, PLACE)!;
  expect(step.show.path).toBe('o');
  const reverted = step.after(RECT, 3);
  expect(reverted.drop).toEqual([]);
  expect(findEntry(reverted.history, PLACE)?.states.map(s => s.path)).toEqual(['o', 'e1', 'e2', 'o']);
  // The original is on the page: nothing to revert.
  expect(restoreStep(reverted.history, PLACE)).toBeNull();
  const undo = undoStep(reverted.history, PLACE)!;
  expect(undo.show.path).toBe('e2');
  expect(undo.after(RECT, 4).drop).toEqual([]);
  expect(restoreStep(EMPTY, PLACE)).toBeNull();
  // At the cap the oldest edit goes; the original's file stays while a state names it.
  let full = reverted.history;
  for (let i = 3; findEntry(full, PLACE)!.states.length < MAX_STATES; i++) {
    full = recordEdit(full, PLACE, RECT, state(`e${i}`), null, i).history;
  }
  const capped = recordEdit(full, PLACE, RECT, state('last'), null, 99);
  expect(capped.drop).toEqual(['e1']);
  let shifted = capped.history;
  shifted = recordEdit(shifted, PLACE, RECT, state('later'), null, 100).history;
  const again = recordEdit(shifted, PLACE, RECT, state('end'), null, 101);
  // The revert's own state of 'o' is the oldest now: its file is the original's, kept.
  expect(again.drop).toEqual([]);
  expect(findEntry(again.history, PLACE)!.states[0].path).toBe('o');
});

test('Redo never holds more than the cap of states (#672)', () => {
  let history = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1).history;
  for (let i = 2; i < MAX_STATES + 4; i++) {
    history = recordEdit(history, PLACE, RECT, state(`e${i}`), null, i).history;
  }
  for (let i = 0; i < 4; i++) {
    history = undoStep(history, PLACE)!.after(RECT, 50 + i).history;
  }
  expect(entryPaths(findEntry(history, PLACE)!)).toHaveLength(MAX_STATES);
});

test('a picture keeps its corner and stays inside the page', () => {
  expect(placeAt(RECT, {width: 200, height: 100}, 1920)).toEqual({
    left: 100,
    top: 200,
    right: 300,
    bottom: 300,
  });
  expect(placeAt({...RECT, left: 900}, {width: 1920, height: 50}, 1920)).toEqual({
    left: 0,
    top: 200,
    right: 1920,
    bottom: 250,
  });
});

test('a state goes back at its own top left, or at the current one when it has none (#132)', () => {
  const saved = {path: 'o', width: 400, height: 300};
  expect(stateRect(RECT, saved)).toBe(RECT);
  expect(stateRect(RECT, {...saved, left: 60, top: 70})).toEqual({...RECT, left: 60, top: 70});
});

test('Cancel goes straight back to the state of the open, and the later ones wait for Redo (#672)', () => {
  let history = recordEdit(EMPTY, PLACE, RECT, state('e1'), state('o'), 1).history;
  const opened = topPath(findEntry(history, PLACE));
  expect(opened).toBe('e1');
  for (const path of ['e2', 'e3']) {
    history = recordEdit(history, PLACE, RECT, state(path), null, 2).history;
  }
  expect(stepsOf(findEntry(history, PLACE))).toEqual({undo: true, redo: false, revert: true});
  const back = seekStep(history, PLACE, opened)!;
  expect(back.show.path).toBe('e1');
  const {history: after, drop} = back.after(RECT, 3);
  expect(drop).toEqual([]);
  expect(findEntry(after, PLACE)!.states.map(s => s.path)).toEqual(['o', 'e1']);
  expect(redoStep(after, PLACE)!.show.path).toBe('e2');
  // Already there: nothing to put back.
  expect(seekStep(after, PLACE, opened)).toBeNull();
  // A picture never edited before the open goes back to its original.
  expect(seekStep(history, PLACE, null)!.show.path).toBe('o');
  // An Undo past the open: Cancel steps forward to it.
  const undone = undoStep(after, PLACE)!.after(RECT, 4).history;
  expect(seekStep(undone, PLACE, opened)!.show.path).toBe('e1');
  expect(stepsOf(null)).toEqual({undo: false, redo: false, revert: false});
});
