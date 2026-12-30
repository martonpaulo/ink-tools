/**
 * «Make Heading…» (#820, owner D199 A): Headings' one lasso button. The plugin library has no small
 * in-note menu (#667), so its press reads the lasso with no view, keeps what it read and opens the
 * plugin's own view on the Headings screen (src/ui/HeadingScreen.tsx), shaped as «Choose Image…»'s
 * (src/choose.ts). The screen picks «Typed Text» or «Ink», remembered in the settings file, and a
 * level; a tap makes the heading under the «Loading…» strip, whose end closes the view.
 *
 * The lasso is read again at the tap: Image Editing lassoes its picture again by rect for each tap
 * with its view open (the Image Editing module, docs/image-editing.md); here the tap lassoes the kept rect again
 * only when the lasso cannot be read, since a rect lasso can take more ink than a drawn one.
 */
import {rectProblem, type Rect, type Size} from '@ink-tools/ink-core';
import {
  closePluginView,
  getLassoElementsDropping as getLassoElements,
  getLassoRect,
  lassoElements,
  showPluginView,
  type Result,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {currentPageSize} from '../pageSize';
import {getSettings, saveSettings} from '../profile';
import {lookupLog, UNPLACED, whyNot} from '../textBox';
import {working} from '../working';
import type {HeadingForm, HeadingLevel} from './levels';
import {applyHeading, DEVICE_HOST, hasStrokes, type HeadingOutcome} from './run';

/** The lasso the Headings screen is for: its rect, whether it holds strokes, and the form to show. */
export type HeadingChoice = {rect: Rect; strokes: boolean; form: HeadingForm};

export type HeadingMenuDeps = {
  lassoRect: () => Promise<Result<Rect>>;
  pageSize: () => Promise<Result<Size>>;
  elements: () => Promise<Result<object[]>>;
  /** Lassoes a page rect again. */
  select: (rect: Rect) => Promise<Result<boolean>>;
  /** The saved «Typed Text» or «Ink» choice. */
  form: () => Promise<HeadingForm>;
  /** Saves the form the person chose, for the next press. */
  saveForm: (form: HeadingForm) => Promise<void>;
  show: () => Promise<Result<boolean>>;
  close: () => Promise<Result<boolean>>;
  /** Runs the heading under the «Loading…» strip, shown at once as the view is open. */
  run: (task: () => Promise<HeadingOutcome>) => Promise<HeadingOutcome>;
  heading: (level: HeadingLevel, form: HeadingForm) => Promise<HeadingOutcome>;
  /** Holds a failure on ui-kit's Error state, which opens the view (#256). */
  fail: (problem: Problem) => void;
  log: (line: string) => void;
};

const NO_LASSO: Problem = {what: copy['heading.noLasso']};
const LASSO_LOST: Problem = {what: copy['heading.lassoLost']};

const DEVICE: HeadingMenuDeps = {
  lassoRect: getLassoRect,
  pageSize: currentPageSize,
  elements: getLassoElements,
  select: lassoElements,
  form: async () => (await getSettings()).headings.form,
  saveForm: async form => {
    const settings = await getSettings();
    await saveSettings({...settings, headings: {...settings.headings, form}});
  },
  show: showPluginView,
  close: closePluginView,
  run: task => working.run(task, {showAfterMs: 0}),
  heading: (level, form) => applyHeading(level, DEVICE_HOST, form),
  fail: problem => working.hold(problem),
  log: lookupLog,
};

let choice: HeadingChoice | null = null;
let making = false;
const listeners = new Set<(next: HeadingChoice | null) => void>();

function setChoice(next: HeadingChoice | null): void {
  choice = next;
  listeners.forEach(listener => listener(next));
}

/** The lasso the Headings screen is for; null shows another screen. */
export function currentHeadingChoice(): HeadingChoice | null {
  return choice;
}

/** Calls `listener` with each new choice; returns the stop function. */
export function onHeadingChoice(listener: (next: HeadingChoice | null) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Drops the waiting lasso, so the next opening shows Settings (the Settings entry calls it). */
export function clearHeadingChoice(): void {
  setChoice(null);
}

/**
 * The press of «Make Heading…». It reads the lasso, the page size and the lassoed elements before
 * any view opens; a lasso it cannot use holds the Error state, as a Heading press did (#256, #165),
 * and opens no menu. Never rejects; true when the view opened on the Headings screen.
 */
export async function pressHeadings(deps: HeadingMenuDeps = DEVICE): Promise<boolean> {
  try {
    const [rect, page, elements, form] = await Promise.all([
      deps.lassoRect(),
      deps.pageSize(),
      deps.elements(),
      deps.form(),
    ]);
    if (!rect.ok || !elements.ok) {
      const failed = !rect.ok ? rect : elements;
      deps.log(`headings: lasso failed: ${!failed.ok ? `${failed.code} ${failed.message}` : ''}`);
      deps.fail(NO_LASSO);
      return false;
    }
    if (!page.ok) {
      deps.log(`headings: page size failed: ${page.code} ${page.message}`);
      deps.fail({what: copy['heading.failed'], reason: copy['heading.failedReason']});
      return false;
    }
    const problem = rectProblem(rect.value, page.value);
    if (problem) {
      deps.log(`headings: ${problem}`);
      deps.fail(UNPLACED);
      return false;
    }
    setChoice({rect: rect.value, strokes: hasStrokes(elements.value), form});
    deps.log(`headings: menu for ${JSON.stringify(rect.value)}, strokes ${choice?.strokes}`);
    const shown = await deps.show();
    if (!shown.ok) {
      deps.log(`headings: showPluginView ${whyNot(shown)}`);
      setChoice(null);
      return false;
    }
    return true;
  } catch (error) {
    deps.log(`headings: press failed: ${String(error)}`);
    setChoice(null);
    return false;
  }
}

/**
 * A tap on a level: saves a changed form, makes sure the lasso is held, then makes the heading under
 * the strip, whose end closes the view (a failure keeps it on the Error state). Null when no lasso
 * waits or another heading runs, so a second tap is ignored.
 */
export async function makeHeading(
  level: HeadingLevel,
  form: HeadingForm,
  deps: HeadingMenuDeps = DEVICE,
): Promise<HeadingOutcome | null> {
  const chosen = choice;
  if (!chosen || making) {
    return null;
  }
  making = true;
  try {
    // Only strokes show the form: a text box's heading is typed text whatever is saved, so it never
    // overwrites the saved «Ink» (#820's interface audit). A failed save keeps the heading.
    if (chosen.strokes && form !== chosen.form) {
      await deps.saveForm(form).catch(error => deps.log(`headings: form not saved: ${String(error)}`));
    }
    return await deps.run(async () => {
      const held = await deps.lassoRect();
      if (!held.ok) {
        deps.log(`headings: lasso gone with the view open (${held.code}), lassoing ${JSON.stringify(chosen.rect)} again`);
        const selected = await deps.select(chosen.rect);
        if (!selected.ok || !selected.value) {
          deps.log(`headings: lassoElements ${whyNot(selected)}`);
          deps.fail(LASSO_LOST);
          return {ok: false, why: 'lasso'};
        }
      }
      return deps.heading(level, form);
    });
  } catch (error) {
    deps.log(`headings: failed: ${String(error)}`);
    return null;
  } finally {
    setChoice(null);
    making = false;
  }
}

/** The title bar's × or Back: nothing changes on the page, the lasso is dropped and the view closes. */
export async function closeHeadings(deps: HeadingMenuDeps = DEVICE): Promise<void> {
  if (making) {
    return;
  }
  setChoice(null);
  const closed = await deps.close();
  if (!closed.ok) {
    deps.log(`headings: closePluginView ${whyNot(closed)}`);
  }
}

export function resetHeadingMenuForTests(): void {
  choice = null;
  making = false;
  listeners.clear();
}
