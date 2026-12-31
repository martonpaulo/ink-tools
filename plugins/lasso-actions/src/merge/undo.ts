/**
 * «Undo Merge» (#712): the tablet's own Undo does not bring the originals back after a merge
 * (docs/supernote.md, 2026-12-14 round), so Merge keeps the last merge's original elements, as its
 * lasso read gave them, and this press puts them back in place of the merged picture in one
 * `batchUpdatePageElements`, as Smart Pen's «Undo Conversion» does (#188).
 *
 * A picture element read from the lasso names a file that does not exist (docs/supernote.md, #130):
 * the only readable file of an original picture is the host copy the merge's own lasso read left
 * at the root of `.data/plugin/` (#641). So the record keeps that read's time span, the undo gives
 * each original picture its copy, and the copies are removed with sn-adapter's
 * `removeHostCopiesSince` once the record goes: after the undo, or at the next press that merges,
 * which removes only the copies written before it started (#865).
 *
 * Only the last merge is kept, in memory: the elements hold the host's handles, which a restart of
 * the plugin loses [inference]. shortcut: a restart drops the undo and leaves that merge's host
 * copies until a later drop; persist the record only if the device round shows the handles survive.
 */
import type {Rect} from '@ink-tools/ink-core';
import {HOST_COPY_SLACK_MS, PICTURE_TYPE, type Result} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {lassoWhy, whyNot} from '../textBox';

/** Why a batch write failed, named by its call; Merge, its undo and Break Apart share it. */
export const batchWhy = (replaced: Result<boolean>): string =>
  `batchUpdatePageElements ${replaced.ok ? 'answered false' : whyNot(replaced)}`;

/** Why the host's question failed to answer; Merge, Break Apart and Restyle ask it before they write. */
export const confirmWhy = (answer: Result<boolean>): string => `confirm ${whyNot(answer)}`;

/** The open note's path and page, or the read that failed, named by its call. */
export async function openPage(
  host: {filePath: () => Promise<Result<string>>; page: () => Promise<Result<number>>},
): Promise<{ok: true; path: string; page: number} | {ok: false; why: string}> {
  const [path, page] = await Promise.all([host.filePath(), host.page()]);
  if (!path.ok) {
    return {ok: false, why: `getCurrentFilePath ${whyNot(path)}`};
  }
  if (!page.ok) {
    return {ok: false, why: `getCurrentPageNum ${whyNot(page)}`};
  }
  return {ok: true, path: path.value, page: page.value};
}

/**
 * Draws the page again and lassoes `rect` after a batch write: the write shows only after a redraw
 * (#296). A failure of either is only logged under `tag`, as the write is done.
 */
export async function redrawAndLasso(
  host: {
    reload: () => Promise<Result<boolean>>;
    select: (rect: Rect) => Promise<Result<boolean>>;
    log: (line: string) => void;
  },
  rect: Rect,
  tag: string,
): Promise<void> {
  const reloaded = await host.reload();
  if (!reloaded.ok) {
    host.log(`${tag}: reloadFile ${whyNot(reloaded)}`);
  }
  const selected = await host.select(rect);
  if (!selected.ok) {
    host.log(lassoWhy(tag, selected));
  }
}

/** The last merge, enough to undo it on the same page. */
export type MergeRecord = {
  /** The note file and page the merge wrote. */
  path: string;
  page: number;
  layer: number | null;
  /** The lasso rect of the originals, lassoed again after the undo. */
  lasso: Rect;
  /** Where the merged picture went. */
  picture: Rect;
  /** The original elements as the lasso read gave them, kept unrecycled. */
  originals: object[];
  /** The ms span of the merge's lasso read when it held a picture: its host copies (#641). */
  read: {from: number; to: number} | null;
};

let last: MergeRecord | null = null;

export const lastMerge = (): MergeRecord | null => last;

export function setLastMerge(record: MergeRecord | null): void {
  last = record;
}

/**
 * Keeps `record`, a merge that is done, as the last merge: the one before is dropped only now, so a
 * cancelled or failed press leaves «Undo Merge» working (#865). Its originals are recycled and its
 * host copies removed, up to the start of this press (`before`, ms), so this merge's own stay.
 * shortcut: a copy written within twice the copies' slack before the press stays; it goes with a
 * later drop since an older time, if any.
 */
export async function keepMerge(
  host: Pick<UndoMergeHost, 'dropCopies' | 'recycle'>,
  record: MergeRecord,
  before: number,
): Promise<void> {
  const previous = last;
  last = record;
  previous?.originals.forEach(each => host.recycle(each).catch(() => {}));
  if (previous?.read) {
    await host.dropCopies(previous.read.from, before - 2 * HOST_COPY_SLACK_MS);
  }
}

/** How far, in page pixels, the host may have moved the picture's rect [inference, as #188's]. */
export const RECT_SLACK = 4;

type ReadPicture = {type?: unknown; numInPage?: unknown; picture?: {rect?: Rect} | null};

/** The number of the lassoed merged picture: a picture at the record's rect, within RECT_SLACK. */
export function mergedNumber(record: MergeRecord, lassoed: readonly object[]): number | null {
  const near = (a: Rect, b: Rect) =>
    Math.abs(a.left - b.left) <= RECT_SLACK &&
    Math.abs(a.top - b.top) <= RECT_SLACK &&
    Math.abs(a.right - b.right) <= RECT_SLACK &&
    Math.abs(a.bottom - b.bottom) <= RECT_SLACK;
  const found = (lassoed as ReadPicture[]).find(
    each =>
      each.type === PICTURE_TYPE &&
      typeof each.numInPage === 'number' &&
      each.picture?.rect !== undefined &&
      near(each.picture.rect, record.picture),
  );
  return found ? (found.numInPage as number) : null;
}

/**
 * The originals ready to insert again: each picture, in read order, takes the next host copy,
 * oldest first, as its file. Null when the copies and the pictures differ in number.
 * shortcut: one copy per picture in read order is the 2026-12-14 round's one-picture case; a
 * device round with two pictures confirms the order.
 */
export function withCopies(originals: readonly object[], copies: readonly string[]): object[] | null {
  const pictures = (originals as ReadPicture[]).filter(each => each.type === PICTURE_TYPE);
  if (pictures.length !== copies.length) {
    return null;
  }
  let next = 0;
  return originals.map(each => {
    const read = each as ReadPicture;
    if (read.type !== PICTURE_TYPE) {
      return each;
    }
    const picturePath = copies[next];
    next += 1;
    return Object.assign(each, {picture: {...read.picture, picturePath}});
  });
}

/**
 * A record's originals ready to insert again: each picture with the host copy its read left
 * (`withCopies`), each back on the record's page. A lasso read answers -1 for an element's pageNum,
 * and the write refuses one below 0, code 107 (docs/supernote.md; the 2026-12-14 round's undo
 * failed on it). `noCopy` names the refusal when the copies and the pictures differ in number.
 * Merge's undo and Break Apart share it.
 */
export async function restorable(
  host: {copies: (from: number, to: number) => Promise<Result<string[]>>},
  record: {originals: object[]; read: {from: number; to: number} | null; page: number},
  noCopy: string,
): Promise<{ok: true; elements: object[]} | {ok: false; why: string}> {
  let copies: string[] = [];
  if (record.read) {
    const listed = await host.copies(record.read.from, record.read.to);
    if (!listed.ok) {
      return {ok: false, why: `listFiles ${whyNot(listed)}`};
    }
    copies = listed.value;
  }
  const elements = withCopies(record.originals, copies);
  if (!elements) {
    return {ok: false, why: noCopy};
  }
  elements.forEach(each => Object.assign(each, {pageNum: record.page}));
  return {ok: true, elements};
}

export type UndoMergeHost = {
  filePath: () => Promise<Result<string>>;
  page: () => Promise<Result<number>>;
  elements: () => Promise<Result<object[]>>;
  /** The host copies named in a ms span, oldest first. */
  copies: (from: number, to: number) => Promise<Result<string[]>>;
  replace: (
    nums: number[],
    elements: object[],
    page: number,
    layer: number | null,
  ) => Promise<Result<boolean>>;
  reload: () => Promise<Result<boolean>>;
  select: (rect: Rect) => Promise<Result<boolean>>;
  /** Removes the host copies written since a ms time, up to `until` when given, and logs what it did. */
  dropCopies: (since: number, until?: number) => Promise<void>;
  recycle: (element: object) => Promise<Result<true>>;
  now: () => number;
  toast: (text: string) => void;
  fail: (problem: Problem) => void;
  log: (line: string) => void;
};

export type UndoMergeDone =
  | {kind: 'undone'}
  | {kind: 'nothing'; why: string}
  | {kind: 'failed'; why: string};

/** Drops the record: its elements are recycled and the host copies since its read removed. */
export async function forgetMerge(
  host: Pick<UndoMergeHost, 'dropCopies' | 'recycle'>,
  also: number | null = null,
): Promise<void> {
  const record = last;
  last = null;
  record?.originals.forEach(each => host.recycle(each).catch(() => {}));
  const times = [record?.read?.from, also].filter((each): each is number => typeof each === 'number');
  if (times.length > 0) {
    await host.dropCopies(Math.min(...times));
  }
}

/** One press of «Undo Merge»: a toast says it undid or why there is nothing to undo. */
export async function runUndoMerge(host: UndoMergeHost): Promise<UndoMergeDone> {
  const done = await undo(host);
  if (done.kind === 'undone') {
    host.toast(copy['merge.undone']);
  } else if (done.kind === 'nothing') {
    host.toast(done.why);
  } else {
    host.log(`undo merge: ${done.why}`);
    host.fail({what: copy['merge.undoFailed'], reason: done.why});
  }
  return done;
}

async function undo(host: UndoMergeHost): Promise<UndoMergeDone> {
  const record = last;
  if (!record) {
    return {kind: 'nothing', why: copy['merge.undoNothing']};
  }
  const open = await openPage(host);
  if (!open.ok) {
    return {kind: 'failed', why: open.why};
  }
  if (open.path !== record.path || open.page !== record.page) {
    return {kind: 'nothing', why: copy['merge.undoElsewhere']};
  }
  const readAt = host.now();
  const done = await undoRead(host, record, readAt);
  // This read of the merged picture leaves a host copy too: a record with no read of its own
  // has nothing to remove it later, so it goes now on every exit (#865); an undo removes it below.
  if (done.kind !== 'undone' && !record.read) {
    await host.dropCopies(readAt);
  }
  return done;
}

async function undoRead(host: UndoMergeHost, record: MergeRecord, readAt: number): Promise<UndoMergeDone> {
  const lassoed = await host.elements();
  if (!lassoed.ok) {
    return {kind: 'failed', why: `getLassoElements ${whyNot(lassoed)}`};
  }
  const num = mergedNumber(record, lassoed.value);
  if (num === null) {
    return {kind: 'nothing', why: copy['merge.undoNotLassoed']};
  }
  const originals = await restorable(host, record, copy['merge.undoNoCopy']);
  if (!originals.ok) {
    return {kind: 'failed', why: originals.why};
  }
  const replaced = await host.replace([num], originals.elements, record.page, record.layer);
  if (!replaced.ok || !replaced.value) {
    return {kind: 'failed', why: batchWhy(replaced)};
  }
  await redrawAndLasso(host, record.lasso, 'undo merge');
  await forgetMerge(host, readAt);
  return {kind: 'undone'};
}
