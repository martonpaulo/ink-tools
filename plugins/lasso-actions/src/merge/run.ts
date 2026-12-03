/**
 * «Merge Into Picture» (#712): the lassoed elements become one picture at the same place, the
 * originals deleted by number and the picture inserted in one `batchUpdatePageElements`, then the
 * picture is lassoed for Image Editing (#168). It runs over a host interface, so the tests use a
 * fake page; `DEVICE_HOST` is the tablet's. A failed step changes nothing it has not already
 * changed, names the call that failed, and the preview file is removed in every outcome.
 */
import type {Rect, Size} from '@ink-tools/ink-core';
import {
  batchUpdatePageElements,
  buildElement,
  confirm,
  fail,
  getCurrentPageNum,
  getLassoElements,
  getLassoRect,
  lassoElements,
  lassoImage,
  ok,
  reloadFile,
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

export type MergeHost = {
  elements: () => Promise<Result<object[]>>;
  lassoRect: () => Promise<Result<Rect>>;
  pageSize: () => Promise<Result<Size>>;
  page: () => Promise<Result<number>>;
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

async function merge(host: MergeHost): Promise<MergeDone> {
  const elements = await host.elements();
  if (!elements.ok) {
    return failed(`getLassoElements ${whyNot(elements)}`);
  }
  if (elements.value.length === 0) {
    return failed(copy['merge.empty']);
  }
  const nums = deleteNums(elements.value);
  if (!nums) {
    return failed(copy['merge.unnumbered']);
  }
  const lost = kindsLost(elements.value);
  if (lost.length > 0) {
    const answer = await host.ask(
      copy['merge.lostQuestion'](lost),
      copy['merge.action'],
      copy['button.cancel'],
    );
    if (!answer.ok) {
      return failed(`confirm ${whyNot(answer)}`);
    }
    if (!answer.value) {
      return {kind: 'cancelled'};
    }
  }
  const [lasso, page, size, folder] = await Promise.all([
    host.lassoRect(),
    host.page(),
    host.pageSize(),
    host.folder(),
  ]);
  if (!lasso.ok) {
    return failed(`getLassoRect ${whyNot(lasso)}`);
  }
  if (!page.ok) {
    return failed(`getCurrentPageNum ${whyNot(page)}`);
  }
  if (!size.ok) {
    return failed(`getPageSize ${whyNot(size)}`);
  }
  if (!folder.ok) {
    return failed(`plugin folder ${whyNot(folder)}`);
  }
  const path = `${folder.value}/merge-${host.now()}.png`;
  try {
    return await write(host, path, elements.value, nums, lasso.value, page.value, size.value);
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
  const previewSize = await host.previewSize(written.value);
  if (!previewSize.ok) {
    return failed(`preview size ${whyNot(previewSize)}`);
  }
  const place = pictureRect(lasso, previewSize.value, size);
  if (!place) {
    return failed(copy['merge.tooLarge']);
  }
  const picture = await host.picture(written.value, place.rect);
  if (!picture.ok) {
    return failed(`createElement ${whyNot(picture)}`);
  }
  const replaced = await host.replace(nums, [picture.value], page, commonLayer(elements));
  if (!replaced.ok || !replaced.value) {
    return failed(`batchUpdatePageElements ${replaced.ok ? 'answered false' : whyNot(replaced)}`);
  }
  // The host keeps its own copy of the inserted PNG (docs/supernote.md, #130), so the preview
  // file goes after this; a failed redraw or lasso leaves the merge done and is only logged.
  const reloaded = await host.reload();
  if (!reloaded.ok) {
    host.log(`merge: reloadFile ${whyNot(reloaded)}`);
  }
  const selected = await host.select(place.rect);
  if (!selected.ok) {
    host.log(`merge: lassoElements ${whyNot(selected)}`);
  }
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

export const DEVICE_HOST: MergeHost = {
  elements: getLassoElements,
  lassoRect: getLassoRect,
  pageSize: currentPageSize,
  page: getCurrentPageNum,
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
  toast: showToast,
  fail: problem => working.hold(problem),
  log: lookupLog,
};
