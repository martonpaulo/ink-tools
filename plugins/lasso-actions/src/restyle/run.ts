/**
 * «Restyle…» (#877): the lassoed drawing takes a new gray, a new line width or both, chosen in the
 * Restyle panel (src/ui/RestyleScreen.tsx) with the note in view, and several elements come back as
 * one picture, merged as «Merge Into Picture» merges (src/merge/run.ts).
 *
 * The press reads the lasso, the page size and the lassoed elements with no view, as «Make
 * Heading…» does (src/headings/menu.ts), keeps them and opens the panel on the side of the screen
 * away from the lasso. Its «Restyle» changes each stroke's and shape's pen in place with
 * `modifyPageElements`, which keeps their numbers, under the «Loading…» strip; then, for a
 * selection of several elements, lassoes the kept rect again and merges it, asking the merge to
 * refuse a lasso that took more or fewer elements than were restyled, since a rect lasso can take
 * a neighbour a drawn one left out. A heading, a link or a digest asks first, before anything is
 * written. A failed restyle changes nothing; a failed merge leaves the restyle done and says so.
 * × and Back change nothing on the page.
 *
 * The press's read keeps no host copy (getLassoElementsDropping, #641): only strokes and shapes are
 * written back, never a picture of the read.
 */
import {rectProblem, type Rect, type Size} from '@ink-tools/ink-core';
import {
  closePluginView,
  confirm,
  getCurrentFilePath,
  getCurrentPageNum,
  getLassoElementsDropping,
  getLassoRect,
  lassoElements,
  elementPen,
  modifyPageElements,
  recycleElement,
  restrokeElement,
  showPluginView,
  type PenChange,
  type Result,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {kindsLost} from '../merge/merge';
import {DEVICE_HOST as MERGE_HOST, merge, type MergeDone, type MergeOptions} from '../merge/run';
import {confirmWhy, openPage} from '../merge/undo';
import {currentPageSize} from '../pageSize';
import {lookupLog, showToast, UNPLACED, whyNot} from '../textBox';
import {working} from '../working';
import {panelSide, readSelection, restyleChange, type RestyleChoice, type RestyleSelection} from './restyle';

/** What the panel shows: the lasso's selection and the side of the screen the panel takes. */
export type RestylePanel = {selection: RestyleSelection; side: 'top' | 'bottom'};

export type RestyleDone =
  | {kind: 'restyled'; changed: number}
  | {kind: 'merged'; changed: number; shifted: boolean}
  /** The pens changed, but the merge that should follow did not write. */
  | {kind: 'notMerged'; changed: number; why: string}
  | {kind: 'cancelled'}
  | {kind: 'failed'; why: string};

export type RestyleDeps = {
  lassoRect: () => Promise<Result<Rect>>;
  pageSize: () => Promise<Result<Size>>;
  /** The lassoed elements, the host copies of their pictures removed (#641). */
  elements: () => Promise<Result<object[]>>;
  filePath: () => Promise<Result<string>>;
  page: () => Promise<Result<number>>;
  select: (rect: Rect) => Promise<Result<boolean>>;
  ask: (question: string, action: string, cancel: string) => Promise<Result<boolean>>;
  restroke: (element: object, page: number, change: PenChange) => Result<object>;
  /** Changes elements of the open page in place, keeping their numbers. */
  modify: (elements: object[], page: number) => Promise<Result<number[]>>;
  /** «Merge Into Picture»'s flow over what is lassoed now, its outcome shown by the caller. */
  merge: (options: MergeOptions) => Promise<MergeDone>;
  recycle: (element: object) => Promise<Result<true>>;
  show: () => Promise<Result<boolean>>;
  close: () => Promise<Result<boolean>>;
  /** Runs the restyle under the «Loading…» strip, shown at once as the view is open. */
  run: (task: () => Promise<RestyleDone>) => Promise<RestyleDone>;
  toast: (text: string) => void;
  /** Holds a failure on ui-kit's Error state, which keeps the view open (#256, #438). */
  fail: (problem: Problem) => void;
  log: (line: string) => void;
};

const DEVICE: RestyleDeps = {
  lassoRect: getLassoRect,
  pageSize: currentPageSize,
  elements: getLassoElementsDropping,
  filePath: getCurrentFilePath,
  page: getCurrentPageNum,
  select: lassoElements,
  ask: confirm,
  restroke: restrokeElement,
  modify: (elements, page) => modifyPageElements(elements, page),
  merge: options => merge(MERGE_HOST, options),
  recycle: recycleElement,
  show: showPluginView,
  close: closePluginView,
  run: task => working.run(task, {showAfterMs: 0}),
  toast: showToast,
  fail: problem => working.hold(problem),
  log: lookupLog,
};

/** The lasso the panel is for, with the elements its press read, kept out of the view's hands. */
type Kept = {panel: RestylePanel; rect: Rect; elements: object[]};

let kept: Kept | null = null;
let applying = false;
const listeners = new Set<(next: RestylePanel | null) => void>();

function setKept(next: Kept | null, deps: Pick<RestyleDeps, 'recycle'> = DEVICE): void {
  const previous = kept;
  kept = next;
  if (previous && previous !== next) {
    previous.elements.forEach(each => deps.recycle(each).catch(() => {}));
  }
  listeners.forEach(listener => listener(next?.panel ?? null));
}

/** The panel waiting for a choice; null shows another screen. */
export function currentRestyle(): RestylePanel | null {
  return kept?.panel ?? null;
}

/** Calls `listener` with each new panel; returns the stop function. */
export function onRestyle(listener: (next: RestylePanel | null) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drops the waiting lasso, so the next opening shows Settings (the Settings entry calls it). */
export function clearRestyle(): void {
  setKept(null);
}

const NO_LASSO: Problem = {what: copy['restyle.noLasso']};

/**
 * The press of «Restyle…». It reads the lasso before any view opens; a lasso it cannot use holds
 * the Error state and opens no panel. Never rejects; true when the view opened on the panel.
 */
export async function pressRestyle(deps: RestyleDeps = DEVICE): Promise<boolean> {
  try {
    const [rect, page, elements] = await Promise.all([deps.lassoRect(), deps.pageSize(), deps.elements()]);
    if (!rect.ok || !elements.ok) {
      const failed = !rect.ok ? rect : elements;
      deps.log(`restyle: lasso failed: ${!failed.ok ? `${failed.code} ${failed.message}` : ''}`);
      deps.fail(NO_LASSO);
      return false;
    }
    if (!page.ok) {
      deps.log(`restyle: page size failed: ${page.code} ${page.message}`);
      deps.fail({what: copy['restyle.failed'], reason: `getPageSize ${whyNot(page)}`});
      return false;
    }
    const problem = rectProblem(rect.value, page.value);
    if (problem) {
      deps.log(`restyle: ${problem}`);
      deps.fail(UNPLACED);
      return false;
    }
    const selection = readSelection(elements.value);
    if (!selection) {
      elements.value.forEach(each => deps.recycle(each).catch(() => {}));
      deps.fail(elements.value.length === 0 ? NO_LASSO : {what: copy['restyle.failed'], reason: copy['restyle.noPen']});
      return false;
    }
    const panel: RestylePanel = {selection, side: panelSide(rect.value, page.value)};
    setKept({panel, rect: rect.value, elements: elements.value}, deps);
    deps.log(`restyle: panel for ${JSON.stringify(rect.value)}: ${selection.pens} of ${selection.count} with a pen, on the ${panel.side}`);
    const shown = await deps.show();
    if (!shown.ok) {
      deps.log(`restyle: showPluginView ${whyNot(shown)}`);
      setKept(null, deps);
      return false;
    }
    return true;
  } catch (error) {
    deps.log(`restyle: press failed: ${String(error)}`);
    setKept(null, deps);
    return false;
  }
}

/**
 * The panel's «Restyle»: writes `choice` under the strip, whose end closes the view (a failure keeps
 * it on the Error state). Null when no lasso waits, another restyle runs, or the choice changes
 * nothing, so a second tap is ignored.
 */
export async function applyRestyle(choice: RestyleChoice, deps: RestyleDeps = DEVICE): Promise<RestyleDone | null> {
  const held = kept;
  if (!held || applying) {
    return null;
  }
  const change = restyleChange(held.panel.selection, choice);
  if (!change) {
    return null;
  }
  applying = true;
  try {
    return await deps.run(async () => {
      const done = await restyle(held, change, deps);
      tell(done, deps);
      return done;
    });
  } catch (error) {
    deps.log(`restyle: failed: ${String(error)}`);
    return null;
  } finally {
    setKept(null, deps);
    applying = false;
  }
}

/** The title bar's × or Back: nothing changes on the page, the lasso stays and the view closes. */
export async function closeRestyle(deps: RestyleDeps = DEVICE): Promise<void> {
  if (applying) {
    return;
  }
  setKept(null, deps);
  const closed = await deps.close();
  if (!closed.ok) {
    deps.log(`restyle: closePluginView ${whyNot(closed)}`);
  }
}

const failed = (why: string): RestyleDone => ({kind: 'failed', why});

async function restyle(held: Kept, change: PenChange, deps: RestyleDeps): Promise<RestyleDone> {
  const several = held.panel.selection.count > 1;
  // A heading, a link or a digest stops working as one in the merged picture: asked before any write.
  const lost = several ? kindsLost(held.elements) : [];
  if (lost.length > 0) {
    const answer = await deps.ask(copy['restyle.lostQuestion'](lost), copy['restyle.apply'], copy['button.cancel']);
    if (!answer.ok) {
      return failed(confirmWhy(answer));
    }
    if (!answer.value) {
      return {kind: 'cancelled'};
    }
  }
  const open = await openPage(deps);
  if (!open.ok) {
    return failed(open.why);
  }
  const changed: object[] = [];
  for (const element of held.elements.filter(each => elementPen(each) !== null)) {
    const restroked = deps.restroke(element, open.page, change);
    if (!restroked.ok) {
      return failed(`restroke ${whyNot(restroked)}`);
    }
    changed.push(restroked.value);
  }
  const modified = await deps.modify(changed, open.page);
  if (!modified.ok) {
    return failed(`modifyPageElements ${whyNot(modified)}`);
  }
  if (!several) {
    // The one stroke or shape keeps its number; it is lassoed again only when the lasso is gone.
    const lasso = await deps.lassoRect();
    if (!lasso.ok) {
      const selected = await deps.select(held.rect);
      if (!selected.ok || !selected.value) {
        deps.log(`restyle: lassoElements ${whyNot(selected)}`);
      }
    }
    return {kind: 'restyled', changed: changed.length};
  }
  // The preview the merge takes must show the new pens: the kept rect is lassoed again.
  const selected = await deps.select(held.rect);
  if (!selected.ok || !selected.value) {
    return {kind: 'notMerged', changed: changed.length, why: `lassoElements ${whyNot(selected)}`};
  }
  const merged = await deps.merge({count: held.panel.selection.count, asked: true});
  if (merged.kind === 'merged') {
    return {kind: 'merged', changed: changed.length, shifted: merged.shifted};
  }
  return {kind: 'notMerged', changed: changed.length, why: merged.kind === 'failed' ? merged.why : 'cancelled'};
}

function tell(done: RestyleDone, deps: Pick<RestyleDeps, 'toast' | 'fail' | 'log'>): void {
  switch (done.kind) {
    case 'restyled':
      deps.toast(copy['restyle.done']);
      return;
    case 'merged':
      deps.toast(done.shifted ? copy['restyle.doneShifted'] : copy['restyle.doneMerged']);
      return;
    case 'notMerged':
      deps.log(`restyle: not merged: ${done.why}`);
      deps.fail({what: copy['restyle.notMerged'], reason: done.why});
      return;
    case 'failed':
      deps.log(`restyle: ${done.why}`);
      deps.fail({what: copy['restyle.failed'], reason: done.why});
      return;
    case 'cancelled':
      return;
  }
}

export function resetRestyleForTests(): void {
  kept = null;
  applying = false;
  listeners.clear();
}
