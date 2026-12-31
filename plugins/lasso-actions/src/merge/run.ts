/**
 * «Merge Into Picture» (#712): the lassoed elements become one picture at the same place, the
 * originals deleted by number and the picture inserted in one `batchUpdatePageElements`, then the
 * picture is lassoed for Image Editing (#168). It runs over a host interface, so the tests use a
 * fake page; `DEVICE_HOST` is the tablet's. A failed step changes nothing it has not already
 * changed, names the call that failed, and the preview file is removed in every outcome. A merge
 * that wrote keeps what «Undo Merge» needs (src/merge/undo.ts); any other outcome removes the host
 * copies its lasso read left (#641).
 */
import type {Rect, Size} from '@ink-tools/ink-core';
import {
  batchUpdatePageElements,
  buildElement,
  confirm,
  fail,
  getCurrentFilePath,
  getCurrentPageNum,
  getLassoElements,
  getLassoRect,
  holdsPicture,
  lassoElements,
  lassoImage,
  listHostCopies,
  ok,
  recycleElement,
  reloadFile,
  removeHostCopiesSince,
  Result,
  THROWN_CODE,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {Image} from 'react-native';
import {copy} from '../copy';
import {currentPageSize} from '../pageSize';
import {deleteFile, pluginFolder} from '../profile';
import {lookupLog, showToast, whyNot} from '../textBox';
import {working} from '../working';
import {commonLayer, deleteNums, kindsLost, pictureRect} from './merge';
import {batchWhy, confirmWhy, keepMerge, openPage, redrawAndLasso, type UndoMergeHost} from './undo';

export type MergeHost = {
  elements: () => Promise<Result<object[]>>;
  lassoRect: () => Promise<Result<Rect>>;
  pageSize: () => Promise<Result<Size>>;
  page: () => Promise<Result<number>>;
  filePath: () => Promise<Result<string>>;
  /** The private plugin folder, where the preview is written. */
  folder: () => Promise<Result<string>>;
  preview: (pngPath: string) => Promise<Result<string>>;
  previewSize: (pngPath: string) => Promise<Result<Size>>;
  ask: (question: string, action: string, cancel: string) => Promise<Result<boolean>>;
  picture: (file: string, rect: Rect) => Promise<Result<object>>;
  replace: (
    nums: number[],
    elements: object[],
    page: number,
    layer: number | null,
  ) => Promise<Result<boolean>>;
  /** Draws the page again: a batch write shows only after it (#296). */
  reload: () => Promise<Result<boolean>>;
  select: (rect: Rect) => Promise<Result<boolean>>;
  remove: (path: string) => Promise<Result<boolean>>;
  now: () => number;
  /** Removes the host copies written since a ms time, and logs what it did (#641). */
  dropCopies: (since: number, until?: number) => Promise<void>;
  recycle: (element: object) => Promise<Result<true>>;
  /** A success line. */
  toast: (text: string) => void;
  /** Holds a failure on the tablet in ui-kit's Error state, with Close (#438). */
  fail: (problem: Problem) => void;
  log: (line: string) => void;
};

export type MergeDone =
  | {kind: 'merged'; rect: Rect; shifted: boolean}
  | {kind: 'cancelled'}
  | {kind: 'failed'; why: string};

const failed = (why: string): MergeDone => ({kind: 'failed', why});

/** One press of «Merge Into Picture»: a toast says it merged, the Error state holds a failure. */
export async function runMerge(host: MergeHost): Promise<MergeDone> {
  const done = await merge(host);
  if (done.kind === 'merged') {
    host.toast(done.shifted ? copy['merge.doneShifted'] : copy['merge.done']);
  } else if (done.kind === 'failed') {
    host.log(`merge: ${done.why}`);
    host.fail({what: copy['merge.failed'], reason: done.why});
  }
  return done;
}

/**
 * How another action merges its own result (#877): `count`, the number of elements the lasso must
 * hold, so a rect lasso that took a neighbour too merges nothing; `asked`, the lost kinds already
 * confirmed by that action before it wrote, so the question is not asked twice.
 */
export type MergeOptions = {count?: number; asked?: boolean};

/** Merges the lasso into one picture, with no toast and no Error state: the caller shows the outcome. */
export async function merge(host: MergeHost, options: MergeOptions = {}): Promise<MergeDone> {
  // One merge is kept for «Undo Merge»: a press that merges replaces the last one (keepMerge, #865).
  const from = host.now();
  const elements = await host.elements();
  const read = elements.ok && holdsPicture(elements.value) ? {from, to: host.now()} : null;
  const done = await mergeRead(host, elements, read, from, options);
  if (done.kind !== 'merged' && read) {
    await host.dropCopies(read.from);
  }
  return done;
}

async function mergeRead(
  host: MergeHost,
  elements: Result<object[]>,
  read: {from: number; to: number} | null,
  pressed: number,
  options: MergeOptions,
): Promise<MergeDone> {
  if (!elements.ok) {
    return failed(`getLassoElements ${whyNot(elements)}`);
  }
  if (elements.value.length === 0) {
    return failed(copy['merge.empty']);
  }
  if (options.count !== undefined && elements.value.length !== options.count) {
    return failed(copy['merge.otherElements'](options.count, elements.value.length));
  }
  const nums = deleteNums(elements.value);
  if (!nums) {
    return failed(copy['merge.unnumbered']);
  }
  const lost = kindsLost(elements.value);
  if (lost.length > 0 && !options.asked) {
    const answer = await host.ask(
      copy['merge.lostQuestion'](lost),
      copy['merge.action'],
      copy['button.cancel'],
    );
    if (!answer.ok) {
      return failed(confirmWhy(answer));
    }
    if (!answer.value) {
      return {kind: 'cancelled'};
    }
  }
  const [lasso, open, size, folder] = await Promise.all([
    host.lassoRect(),
    openPage(host),
    host.pageSize(),
    host.folder(),
  ]);
  if (!lasso.ok) {
    return failed(`getLassoRect ${whyNot(lasso)}`);
  }
  if (!open.ok) {
    return failed(open.why);
  }
  if (!size.ok) {
    return failed(`getPageSize ${whyNot(size)}`);
  }
  if (!folder.ok) {
    return failed(`plugin folder ${whyNot(folder)}`);
  }
  const path = `${folder.value}/merge-${host.now()}.png`;
  try {
    const done = await write(host, path, elements.value, nums, lasso.value, open.page, size.value);
    if (done.kind === 'merged') {
      await keepMerge(host, {
        path: open.path,
        page: open.page,
        layer: commonLayer(elements.value),
        lasso: lasso.value,
        picture: done.rect,
        originals: elements.value,
        read,
      }, pressed);
    }
    return done;
  } finally {
    const removed = await host.remove(path);
    if (!removed.ok) {
      host.log(`merge: remove ${path} ${whyNot(removed)}`);
    }
  }
}

async function write(
  host: MergeHost,
  path: string,
  elements: object[],
  nums: number[],
  lasso: Rect,
  page: number,
  size: Size,
): Promise<MergeDone> {
  const written = await host.preview(path);
  if (!written.ok) {
    return failed(`generateLassoPreview ${whyNot(written)}`);
  }
  const measured = await host.previewSize(written.value);
  if (!measured.ok) {
    return failed(`preview size ${whyNot(measured)}`);
  }
  const place = pictureRect(lasso, measured.value, size);
  if (!place) {
    return failed(copy['merge.tooLarge']);
  }
  const picture = await host.picture(written.value, place.rect);
  if (!picture.ok) {
    return failed(`createElement ${whyNot(picture)}`);
  }
  const replaced = await host.replace(nums, [picture.value], page, commonLayer(elements));
  if (!replaced.ok || !replaced.value) {
    return failed(batchWhy(replaced));
  }
  // The host keeps its own copy of the inserted PNG (docs/supernote.md, #130), so the preview
  // file goes after this; a failed redraw or lasso leaves the merge done and is only logged.
  await redrawAndLasso(host, place.rect, 'merge');
  return {kind: 'merged', rect: place.rect, shifted: place.shifted};
}

function previewSize(pngPath: string): Promise<Result<Size>> {
  // React Native's own reader of a local file's pixel size, so no native code is added.
  return new Promise(resolve => {
    Image.getSize(
      `file://${pngPath}`,
      (width, height) => resolve(ok({width, height})),
      error => resolve(fail(THROWN_CODE, String(error))),
    );
  });
}

/** Removes the host copies since `since` and logs one line a device round can check (#641). */
async function dropCopies(since: number, until?: number): Promise<void> {
  const done = await removeHostCopiesSince(since, undefined, until);
  lookupLog(`merge: host copies: removed ${done.removed} of ${done.of}${done.kept ? `; kept: ${done.kept}` : ''}`);
}

export const DEVICE_HOST: MergeHost = {
  elements: getLassoElements,
  lassoRect: getLassoRect,
  pageSize: currentPageSize,
  page: getCurrentPageNum,
  filePath: getCurrentFilePath,
  folder: pluginFolder,
  preview: lassoImage,
  previewSize,
  ask: confirm,
  picture: (file, rect) => buildElement({kind: 'picture', file, rect}),
  replace: batchUpdatePageElements,
  reload: reloadFile,
  select: lassoElements,
  remove: deleteFile,
  now: Date.now,
  dropCopies,
  recycle: recycleElement,
  toast: showToast,
  fail: problem => working.hold(problem),
  log: lookupLog,
};

export const UNDO_HOST: UndoMergeHost = {
  filePath: getCurrentFilePath,
  page: getCurrentPageNum,
  elements: getLassoElements,
  copies: (from, to) => listHostCopies(from, to),
  replace: batchUpdatePageElements,
  reload: reloadFile,
  select: lassoElements,
  dropCopies,
  recycle: recycleElement,
  now: Date.now,
  toast: showToast,
  fail: problem => working.hold(problem),
  log: lookupLog,
};
