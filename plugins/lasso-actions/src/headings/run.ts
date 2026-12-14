/**
 * One heading (#252, #755, #820): with the form «Typed Text», lassoed handwriting becomes typed text, read in the tablet's
 * recognition language, in a bold box of the level's size at the heading's place, titled with the
 * level's style, so the note's «Headings» tab lists its words; with «Ink», or for a lassoed text box
 * with no strokes, the lasso becomes a native title of the level's style as it is, then the lasso box moves to the heading's place, on its own line at the leading margin, at the
 * size Settings › «Heading Size» names (levels.ts `placement`, owner D90). Making the title clears the lasso on the tablet, so the press lassoes the
 * title's strokes again by their rect before it moves them, as docs/supernote.md's lasso rule says
 * for a call that clears the lasso. It runs over a host interface, so the tests use a fake page;
 * `DEVICE_HOST` is the tablet's.
 */
import {rectProblem, type Rect, type Size} from '@ink-tools/ink-core';
import {
  deleteLassoElements,
  getLassoElements,
  getLassoRect,
  insertText,
  lassoElements,
  recognizeElements,
  resizeLassoRect,
  Result,
  setLassoTitle,
  STROKE_TYPE,
  type TextBoxInput,
  type TitleStyle,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {working} from '../working';
import {currentPageSize} from '../pageSize';
import {lookupLog, UNPLACED, whyNot} from '../textBox';
import {getSettings} from '../profile';
import {moveFirstWait} from '../settings';
import {
  DEFAULT_HEADING_FORM,
  HEADING_FONT_SIZES,
  headingBox,
  levelStyle,
  placement,
  type HeadingForm,
  type HeadingLevel,
  type HeadingSize,
} from './levels';

export type HeadingHost = {
  lassoRect: () => Promise<Result<Rect>>;
  /** Settings › «Heading Size», read at each press (owner D90). */
  size: () => Promise<HeadingSize>;
  /** The settings file's `headings.moveFirstWaitMs`, or null for the default order (#252). */
  moveFirst: () => Promise<number | null>;
  /** Lets `ms` pass between the move and the title of the move-first order. */
  wait: (ms: number) => Promise<void>;
  pageSize: () => Promise<Result<Size>>;
  /** The lassoed elements, read with the rect: strokes are read as text, a text box is titled as it is. */
  elements: () => Promise<Result<object[]>>;
  /** The lassoed strokes' words, in the tablet's recognition language (#755). */
  recognize: (elements: object[], page: Size) => Promise<Result<string>>;
  /** Removes the lassoed handwriting; the tablet's Undo brings it back. */
  erase: () => Promise<Result<boolean>>;
  /** Writes the typed heading's text box on the page on screen. */
  insert: (box: TextBoxInput) => Promise<Result<boolean>>;
  setTitle: (style: TitleStyle) => Promise<Result<boolean>>;
  /** Lassoes the strokes inside a page rect again. */
  select: (rect: Rect) => Promise<Result<boolean>>;
  resize: (rect: Rect) => Promise<Result<boolean>>;
  /** Holds a failure on the tablet on the Error state, with its reason and Close (#256). */
  fail: (problem: Problem) => void;
  log: (line: string) => void;
};

/** The Error state of a heading the tablet could not make (#256). */
const FAILED: Problem = {what: copy['heading.failed'], reason: copy['heading.failedReason']};

/** The title stays, but its strokes did not reach the margin (#438). */
const NOT_MOVED: Problem = {what: copy['heading.notMoved']};

/** A recognition with no words: nothing on the page changed (#755). */
const NO_TEXT: Problem = {what: copy['heading.noText'], reason: copy['heading.noTextReason']};

/** The handwriting is gone and the text box was not written: Undo brings the handwriting back. */
const NOT_WRITTEN: Problem = {what: copy['heading.notWritten'], reason: copy['heading.notWrittenReason']};

/** The typed text is on the page, but it is no heading. */
const NOT_TITLED: Problem = {what: copy['heading.notTitled'], reason: copy['heading.failedReason']};

/**
 * The space around a typed heading's box that its lasso takes, in page pixels: Device Link's
 * Markdown headings were lassoed with 24 (#404, measured).
 * shortcut: other ink within this space of the box is lassoed and titled with it; upgrade to a lasso
 * by element when the host has one (#345).
 */
export const TYPED_LASSO_SPACE = 24;

/** How a press ended: the Error state it held names it to the person (#438). */
export type HeadingOutcome =
  | {ok: true; rect: Rect}
  | {
      ok: false;
      why: 'lasso' | 'page' | 'unplaced' | 'text' | 'erase' | 'insert' | 'title' | 'relasso' | 'resize';
    };

/**
 * Makes the lasso a heading of `level` in `form` (#820): `typed` turns lassoed strokes into a typed
 * box, `ink` keeps them and titles them; a lasso with no strokes is titled as it is. Nothing changes when the lasso or the page cannot be read,
 * or the lasso is a pasted piece with no place on the page yet (#165). A failed title leaves the
 * lasso untouched; a failed lasso again or resize keeps the title and says so. A second press on a heading only
 * changes its style, since the host's title call changes a lassoed title's style.
 */
export async function applyHeading(
  level: HeadingLevel,
  host: HeadingHost,
  form: HeadingForm = DEFAULT_HEADING_FORM,
): Promise<HeadingOutcome> {
  const tag = form === 'ink' ? `heading ${level} ink` : `heading ${level}`;
  const started = Date.now();
  // The two reads are independent bridge calls: asked together, the press waits for one round trip
  // instead of two (device round 7 measured 1.07 s for a warm press, #252).
  const [rect, page, size, moveFirst, elements] = await Promise.all([
    host.lassoRect(),
    host.pageSize(),
    host.size(),
    host.moveFirst(),
    host.elements(),
  ]);
  // Each step's time in the done line, so a device round reads where a slow press waits (#252).
  let mark = started;
  const lap = () => {
    const now = Date.now();
    const ms = now - mark;
    mark = now;
    return ms;
  };
  const reads = lap();
  if (!rect.ok) {
    host.log(`${tag}: lasso failed: ${rect.code} ${rect.message}`);
    host.fail({what: copy['heading.noLasso']});
    return {ok: false, why: 'lasso'};
  }
  if (!page.ok) {
    host.log(`${tag}: page size failed: ${page.code} ${page.message}`);
    host.fail(FAILED);
    return {ok: false, why: 'page'};
  }
  const problem = rectProblem(rect.value, page.value);
  const target = problem ? null : placement(rect.value, page.value, size);
  if (!target) {
    host.log(`${tag}: ${problem ?? 'no place on the page'}`);
    host.fail(UNPLACED);
    return {ok: false, why: 'unplaced'};
  }
  if (!elements.ok) {
    host.log(`${tag}: lasso elements failed: ${elements.code} ${elements.message}`);
    host.fail({what: copy['heading.noLasso']});
    return {ok: false, why: 'lasso'};
  }
  if (form === 'typed' && hasStrokes(elements.value)) {
    return typedHeading(level, host, {rect: rect.value, page: page.value, size}, elements.value, {
      tag,
      started,
      reads,
      lap,
    });
  }
  if (moveFirst !== null) {
    return moveThenTitle(level, host, target, moveFirst, {tag, started, reads, lap});
  }
  const titled = await host.setTitle(levelStyle(level));
  const title = lap();
  if (!titled.ok || !titled.value) {
    host.log(`${tag}: setLassoTitle ${whyNot(titled)}`);
    host.fail(FAILED);
    return {ok: false, why: 'title'};
  }
  // The title cleared the lasso (device round 6, #252): lasso its strokes again by their rect.
  const selected = await host.select(rect.value);
  const relasso = lap();
  if (!selected.ok || !selected.value) {
    host.log(`${tag}: lassoElements ${whyNot(selected)}`);
    host.fail(NOT_MOVED);
    return {ok: false, why: 'relasso'};
  }
  const resized = await host.resize(target);
  if (!resized.ok || !resized.value) {
    host.log(`${tag}: resizeLassoRect ${whyNot(resized)}`);
    host.fail(NOT_MOVED);
    return {ok: false, why: 'resize'};
  }
  const move = lap();
  host.log(
    `${tag}: done at ${JSON.stringify(target)} in ${Date.now() - started} ms ` +
      `(reads ${reads}, title ${title}, lasso again ${relasso}, move ${move})`,
  );
  return {ok: true, rect: target};
}

/** True when the lassoed elements hold handwriting, which the form may keep as ink or type (#820). */
export function hasStrokes(elements: readonly object[]): boolean {
  return elements.some(element => (element as {type?: unknown}).type === STROKE_TYPE);
}

type Press = {tag: string; started: number; reads: number; lap: () => number};

/**
 * Lassoed handwriting becomes a typed heading (#755): its words are read first, so a recognition
 * with no words changes nothing; then the lassoed handwriting is removed, the bold text box of the
 * level's size written at the heading's place, lassoed by its rect and titled with the level's
 * style, which makes it a Heading the note lists by its words (docs/supernote.md, #404). That the
 * lasso is still held after the recognition, as Lookup's reads leave it, is [inference] until the
 * device round of #755.
 */
async function typedHeading(
  level: HeadingLevel,
  host: HeadingHost,
  at: {rect: Rect; page: Size; size: HeadingSize},
  elements: object[],
  press: Press,
): Promise<HeadingOutcome> {
  const {tag, lap} = press;
  const read = await host.recognize(elements, at.page);
  const recognize = lap();
  const text = read.ok ? read.value.replace(/\s+/g, ' ').trim() : '';
  if (!read.ok || text === '') {
    host.log(`${tag}: recognition ${read.ok ? 'gave no words' : `failed: ${read.code} ${read.message}`}`);
    host.fail(NO_TEXT);
    return {ok: false, why: 'text'};
  }
  const box = headingBox(text, level, at.rect, at.page, at.size);
  if (!box) {
    host.log(`${tag}: no place for the typed heading`);
    host.fail(UNPLACED);
    return {ok: false, why: 'unplaced'};
  }
  const erased = await host.erase();
  if (!erased.ok || !erased.value) {
    host.log(`${tag}: deleteLassoElements ${whyNot(erased)}`);
    host.fail(FAILED);
    return {ok: false, why: 'erase'};
  }
  const inserted = await host.insert({text, rect: box, fontSize: HEADING_FONT_SIZES[level], style: {bold: true}});
  const write = lap();
  if (!inserted.ok || !inserted.value) {
    host.log(`${tag}: insertText ${whyNot(inserted)}`);
    host.fail(NOT_WRITTEN);
    return {ok: false, why: 'insert'};
  }
  // Writing the box clears the lasso (docs/supernote.md): lasso the box again by its rect.
  const selected = await host.select(around(box, at.page));
  if (!selected.ok || !selected.value) {
    host.log(`${tag}: lassoElements ${whyNot(selected)}`);
    host.fail(NOT_TITLED);
    return {ok: false, why: 'relasso'};
  }
  const titled = await host.setTitle(levelStyle(level));
  const title = lap();
  if (!titled.ok || !titled.value) {
    host.log(`${tag}: setLassoTitle ${whyNot(titled)}`);
    host.fail(NOT_TITLED);
    return {ok: false, why: 'title'};
  }
  host.log(
    `${tag}: typed at ${JSON.stringify(box)} in ${Date.now() - press.started} ms ` +
      `(reads ${press.reads}, recognize ${recognize}, write ${write}, title ${title})`,
  );
  return {ok: true, rect: box};
}

/** `box` with TYPED_LASSO_SPACE around it, within the page. */
function around(box: Rect, page: Size): Rect {
  return {
    left: Math.max(0, box.left - TYPED_LASSO_SPACE),
    top: Math.max(0, box.top - TYPED_LASSO_SPACE),
    right: Math.min(page.width, box.right + TYPED_LASSO_SPACE),
    bottom: Math.min(page.height, box.bottom + TYPED_LASSO_SPACE),
  };
}

/**
 * The other order, behind the settings file's `headings.moveFirstWaitMs` (#252): move the lassoed
 * strokes, which keeps them lassoed, wait, then title them, so no second lasso is needed. With the
 * title 15 to 46 ms after the move, 6 of 7 titles stayed at the old place (device round 9); a wait
 * long enough for NOTE to commit the move is what a device round measures. A failed move changes
 * nothing; a failed title leaves the strokes moved, untitled, and says so.
 */
async function moveThenTitle(
  level: HeadingLevel,
  host: HeadingHost,
  target: Rect,
  waitMs: number,
  at: Press,
): Promise<HeadingOutcome> {
  const resized = await host.resize(target);
  const move = at.lap();
  if (!resized.ok || !resized.value) {
    host.log(`${at.tag}: resizeLassoRect ${whyNot(resized)}`);
    host.fail(NOT_MOVED);
    return {ok: false, why: 'resize'};
  }
  await host.wait(waitMs);
  const waited = at.lap();
  const titled = await host.setTitle(levelStyle(level));
  const title = at.lap();
  if (!titled.ok || !titled.value) {
    host.log(`${at.tag}: setLassoTitle ${whyNot(titled)}`);
    host.fail(FAILED);
    return {ok: false, why: 'title'};
  }
  host.log(
    `${at.tag}: done at ${JSON.stringify(target)} in ${Date.now() - at.started} ms, move first ` +
      `(reads ${at.reads}, move ${move}, wait ${waited}, title ${title})`,
  );
  return {ok: true, rect: target};
}

export const DEVICE_HOST: HeadingHost = {
  lassoRect: getLassoRect,
  size: async () => (await getSettings()).headings.size,
  moveFirst: async () => moveFirstWait((await getSettings()).headings),
  // No timer: one never fired with the plugin view closed (Collection, device round 9), and a
  // Heading press opens none before 1 s. So the wait spends its time on lasso reads, which answer.
  wait: async ms => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      await getLassoRect();
    }
  },
  pageSize: currentPageSize,
  elements: getLassoElements,
  recognize: recognizeElements,
  erase: deleteLassoElements,
  insert: insertText,
  setTitle: setLassoTitle,
  select: lassoElements,
  resize: resizeLassoRect,
  fail: problem => working.hold(problem),
  log: lookupLog,
};
