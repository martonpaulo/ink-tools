/**
 * Merge's pure parts (#712): which elements of a selection lose their kind in the picture, which
 * element numbers the merge deletes, and where the picture goes so every pixel stays in place.
 */
import type {Rect, Size} from '@ink-tools/ink-core';
import {KIND_ONLY_TYPES} from '@ink-tools/sn-adapter/official';

/** A kind of element that stops being itself once it is part of a picture. */
export type LostKind = keyof typeof KIND_ONLY_TYPES;

type Read = {type?: unknown; numInPage?: unknown; layerNum?: unknown};

/** The titles, links and digests the selection holds, each kind once, in this order. */
export function kindsLost(elements: readonly object[]): LostKind[] {
  const types = new Set(elements.map(each => (each as Read).type));
  return (Object.keys(KIND_ONLY_TYPES) as LostKind[]).filter(kind =>
    KIND_ONLY_TYPES[kind].some(type => types.has(type)),
  );
}

/**
 * The in-page numbers of the selection, each once, or null when one has none: a plugin-inserted
 * stroke survives the lasso delete (#477), so the merge deletes by number or not at all.
 */
export function deleteNums(elements: readonly object[]): number[] | null {
  const nums: number[] = [];
  for (const each of elements) {
    const num = (each as Read).numInPage;
    if (typeof num !== 'number' || !Number.isInteger(num) || num < 0) {
      return null;
    }
    if (!nums.includes(num)) {
      nums.push(num);
    }
  }
  return nums;
}

/** The layer every element is on, or null when they differ or none says. */
export function commonLayer(elements: readonly object[]): number | null {
  const layers = new Set(elements.map(each => (each as Read).layerNum));
  const [only] = [...layers];
  return layers.size === 1 && typeof only === 'number' ? only : null;
}

/**
 * The picture's rect: the preview at 1:1, centred on the lasso rect, as the host pads the preview
 * about 6 px a side and to at least 180 x 180 px with the selection centred (docs/supernote.md,
 * #132). A rect that would leave the page is shifted onto it, and `shifted` says so; a preview
 * larger than the page is refused as null.
 */
export function pictureRect(
  lasso: Rect,
  preview: Size,
  page: Size,
): {rect: Rect; shifted: boolean} | null {
  if (preview.width > page.width || preview.height > page.height) {
    return null;
  }
  const along = (low: number, high: number, length: number, limit: number) => {
    const centred = Math.round((low + high - length) / 2);
    return Math.min(Math.max(centred, 0), limit - length);
  };
  const left = along(lasso.left, lasso.right, preview.width, page.width);
  const top = along(lasso.top, lasso.bottom, preview.height, page.height);
  const shifted =
    left !== Math.round((lasso.left + lasso.right - preview.width) / 2) ||
    top !== Math.round((lasso.top + lasso.bottom - preview.height) / 2);
  return {
    rect: {left, top, right: left + preview.width, bottom: top + preview.height},
    shifted,
  };
}
