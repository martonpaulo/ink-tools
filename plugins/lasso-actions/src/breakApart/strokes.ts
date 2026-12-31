/**
 * «Break Apart» (#711, #848): each lassoed piece becomes the parts it is made of, in its own place,
 * and is removed, in one `batchUpdatePageElements`. The picture the last «Merge Into Picture» made
 * becomes the original elements that merge kept (src/merge/undo.ts), each of its own kind. Any other
 * picture is read through the lasso preview (a picture element's own file cannot be read,
 * docs/supernote.md), its pen grays traced to one stroke per drawn line (picture-search's
 * `centrelines`); a text box's text is drawn with the single-line font (`textStrokes`). Strokes and
 * shapes are ink already and stay: a sticker from «Insert Sticker» is strokes on the page
 * (docs/supernote.md › lasso rows), so a lasso of ink alone is already its parts and changes nothing.
 *
 * src/breakApart/run.ts owns the lasso rows and how an outcome is shown; this file only breaks
 * apart, keeps the last press for its undo, and names every refusal with a copy string.
 * It runs over a host interface, as Merge does (src/merge/run.ts), so the tests use a fake page.
 * The preview file is removed in every outcome (docs/storage.md).
 *
 * The undo follows «Undo Merge» (src/merge/undo.ts): the originals stay in memory as the lasso read
 * gave them, each original picture takes the host copy that read left (#641), and the copies go
 * once the conversion cannot be undone.
 */
import type {Rect, Size} from '@ink-tools/ink-core';
import {
  batchUpdatePageElements,
  buildElement,
  confirm,
  GEOMETRY_TYPE,
  getCurrentFilePath,
  getCurrentPageNum,
  getLassoElements,
  getLassoRect,
  HOST_COPY_SLACK_MS,
  holdsPicture,
  KIND_ONLY_TYPES,
  lassoElements,
  lassoImage,
  listHostCopies,
  PICTURE_TYPE,
  recycleElement,
  reloadFile,
  removeHostCopiesSince,
  type Result,
  STROKE_TYPE,
  TEXT_TYPE,
} from '@ink-tools/sn-adapter/official';
import {
  centrelines,
  deleteFile,
  fitLines,
  levelsFromRows,
  pluginFolder,
  readInkLevels,
  STICKER_PEN,
  textStrokes,
  type Polyline,
} from '../profile';
import {copy} from '../copy';
import {lookupLog, whyNot} from '../textBox';
import {commonLayer, deleteNums, kindsLost, type LostKind} from '../merge/merge';
import {
  batchWhy,
  confirmWhy,
  lastMerge,
  mergedNumber,
  openPage,
  redrawAndLasso,
  restorable,
  setLastMerge,
  type MergeRecord,
} from '../merge/undo';

/** The text box types: an editable box and the two digest boxes (sn-plugin-lib `LassoElementTypeNum`). */
const TEXT_TYPES: readonly unknown[] = [TEXT_TYPE, ...KIND_ONLY_TYPES.digest];

/**
 * The most points one conversion inserts: 151 points took 718 ms to add (docs/supernote.md), so
 * about 1000 fit the 5 s the conversion may take on the Manta (#711).
 */
export const MAX_POINTS = 1000;

/**
 * The widest line, in page pixels, that is drawn as one stroke; a wider dark region keeps its
 * outline. shortcut: an inference from the pen sizes the tablet offers, unmeasured; the device
 * round of #711 Task 4 measures it.
 */
export const MAX_PEN_WIDTH_PX = 12;

/** The width, in page pixels, of the fineliner stroke #148 drew at thickness 400 [inference]. */
const STICKER_STROKE_WIDTH_PX = 4;

/**
 * A stroke's `thickness` per page pixel of width. shortcut: from the fineliner stroke #148 drew,
 * an inference; the device round of #711 Task 4 measures it.
 */
export const THICKNESS_PER_PX = STICKER_PEN.thickness / STICKER_STROKE_WIDTH_PX;

/** The thickness of a text stroke: the fineliner's, as a sticker stroke takes (#35). */
export const TEXT_THICKNESS = STICKER_PEN.thickness;

/** `centrelines`' pen level (1 light grey, 2 dark grey, 3 black) as the stroke's `penColor`. */
export const LEVEL_COLOURS: Readonly<Record<number, number>> = {1: 0xc9, 2: 0x9d, 3: 0x00};

/** A pixel's centre, from its top-left corner. */
const PIXEL_CENTRE = 0.5;

/** One stroke to insert, in page pixels. */
export type StrokeSpec = {points: Polyline; penColor: number; thickness: number};

type Read = {
  type?: unknown;
  numInPage?: unknown;
  picture?: {rect?: Rect} | null;
  textBox?: {textRect?: Rect; textContentFull?: string; fontSize?: number} | null;
};

/** True for the elements this conversion turns into strokes. */
export function converts(element: object): boolean {
  const type = (element as Read).type;
  return type === PICTURE_TYPE || TEXT_TYPES.includes(type);
}

/** True for ink, which is already its own parts: strokes (a sticker's too) and shapes. */
export const isInk = (element: object): boolean =>
  [STROKE_TYPE, GEOMETRY_TYPE].includes((element as Read).type as number);

/**
 * Where the lasso preview lies on the page: the host writes it at 1:1, centred on the lasso rect
 * (docs/supernote.md, #132), as Merge's `pictureRect` places it.
 */
export function previewOrigin(lasso: Rect, preview: Size): {x: number; y: number} {
  return {
    x: Math.round((lasso.left + lasso.right - preview.width) / 2),
    y: Math.round((lasso.top + lasso.bottom - preview.height) / 2),
  };
}

/**
 * The pictures' lines as strokes in page pixels: the preview's levels kept only inside the
 * pictures' rects, so lassoed strokes and text are not traced twice; null when the lines do not fit
 * `maxPoints` even at the coarsest simplification, which refuses the conversion by name.
 */
export function pictureStrokes(
  levels: {width: number; height: number; rows: string},
  origin: {x: number; y: number},
  pictures: readonly Rect[],
  maxPoints: number = MAX_POINTS,
): StrokeSpec[] | null {
  const mask = levelsFromRows(levels.width, levels.height, levels.rows);
  const level = Array.from(mask.level);
  for (let i = 0; i < level.length; i += 1) {
    const x = origin.x + (i % levels.width) + PIXEL_CENTRE;
    const y = origin.y + Math.floor(i / levels.width) + PIXEL_CENTRE;
    if (!pictures.some(r => x >= r.left && x < r.right && y >= r.top && y < r.bottom)) {
      level[i] = 0;
    }
  }
  const fitted = fitLines(centrelines({...mask, level}, MAX_PEN_WIDTH_PX), maxPoints);
  if (!fitted) {
    return null;
  }
  return fitted.map(line => ({
    points: line.points.map(p => ({x: origin.x + p.x, y: origin.y + p.y})),
    penColor: LEVEL_COLOURS[line.level] ?? LEVEL_COLOURS[3],
    thickness: Math.round(line.width * THICKNESS_PER_PX),
  }));
}

/** A text box's text as black strokes in its text rect, or the character the font lacks. */
export function textBoxStrokes(element: object): {ok: true; strokes: StrokeSpec[]} | {ok: false; why: string} {
  const box = (element as Read).textBox;
  if (!box?.textRect || typeof box.fontSize !== 'number') {
    return {ok: false, why: copy['breakApart.unreadText']};
  }
  const drawn = textStrokes(box.textContentFull ?? '', box.textRect, box.fontSize);
  if (!drawn.ok) {
    return {ok: false, why: copy['breakApart.missingGlyph'](drawn.missing)};
  }
  return {
    ok: true,
    strokes: drawn.strokes.map(points => ({points, penColor: LEVEL_COLOURS[3], thickness: TEXT_THICKNESS})),
  };
}

export type StrokesHost = {
  elements: () => Promise<Result<object[]>>;
  lassoRect: () => Promise<Result<Rect>>;
  page: () => Promise<Result<number>>;
  filePath: () => Promise<Result<string>>;
  /** The private plugin folder, where the preview is written. */
  folder: () => Promise<Result<string>>;
  preview: (pngPath: string) => Promise<Result<string>>;
  /** The preview's pen levels at its own size: one '0' to '3' per pixel (`readInkLevels`). */
  levels: (pngPath: string) => Promise<Result<{width: number; height: number; rows: string}>>;
  stroke: (spec: StrokeSpec) => Promise<Result<object>>;
  replace: (nums: number[], elements: object[], page: number, layer: number | null) => Promise<Result<boolean>>;
  /** Draws the page again: a batch write shows only after it (#296). */
  reload: () => Promise<Result<boolean>>;
  select: (rect: Rect) => Promise<Result<boolean>>;
  remove: (path: string) => Promise<Result<boolean>>;
  /** The host copies named in a ms span, oldest first (#641). */
  copies: (from: number, to: number) => Promise<Result<string[]>>;
  /** Removes the host copies written since a ms time, up to `until` when given (#641). */
  dropCopies: (since: number, until?: number) => Promise<void>;
  recycle: (element: object) => Promise<Result<true>>;
  /** The host's question before a change that drops a kind (`confirm`): true to go on. */
  ask: (question: string, action: string, cancel: string) => Promise<Result<boolean>>;
  now: () => number;
  log: (line: string) => void;
};

/**
 * `strokes`: the strokes drawn for pictures and text boxes; `restored`: the original elements a
 * merged picture gave back; `lost`: the kinds the person agreed to drop.
 */
export type StrokesDone =
  | {kind: 'converted'; strokes: number; restored: number; lost: LostKind[]}
  | {kind: 'parts'}
  | {kind: 'cancelled'}
  | {kind: 'refused'; why: string}
  | {kind: 'failed'; why: string};

/** The last conversion, enough to undo it on the same page. */
export type StrokesRecord = {
  path: string;
  page: number;
  layer: number | null;
  lasso: Rect;
  /** How many elements the press inserted: strokes and restored originals. */
  made: number;
  /** The pieces broken apart, as the lasso read gave them, kept unrecycled. */
  originals: object[];
  /** The ms span of the lasso read when it held a picture: its host copies (#641). */
  read: {from: number; to: number} | null;
};

let last: StrokesRecord | null = null;

export const lastStrokes = (): StrokesRecord | null => last;

export function setLastStrokes(record: StrokesRecord | null): void {
  last = record;
}

const refused = (why: string): StrokesDone => ({kind: 'refused', why});
const failed = (why: string): StrokesDone => ({kind: 'failed', why});

/** One conversion of the lasso's pictures and text boxes into strokes. */
export async function breakIntoStrokes(host: StrokesHost): Promise<StrokesDone> {
  const from = host.now();
  const elements = await host.elements();
  const read = elements.ok && holdsPicture(elements.value) ? {from, to: host.now()} : null;
  const done = await convertRead(host, elements, read, from);
  if (done.kind !== 'converted' && read) {
    await host.dropCopies(read.from);
  }
  return done;
}

async function convertRead(
  host: StrokesHost,
  elements: Result<object[]>,
  read: {from: number; to: number} | null,
  pressed: number,
): Promise<StrokesDone> {
  if (!elements.ok) {
    return failed(`getLassoElements ${whyNot(elements)}`);
  }
  const originals = elements.value.filter(converts);
  if (originals.length === 0) {
    return elements.value.length > 0 && elements.value.every(isInk)
      ? {kind: 'parts'}
      : refused(copy['breakApart.nothing']);
  }
  const nums = deleteNums(originals);
  if (!nums) {
    return refused(copy['merge.unnumbered']);
  }
  const [lasso, open] = await Promise.all([host.lassoRect(), openPage(host)]);
  if (!lasso.ok) {
    return failed(`getLassoRect ${whyNot(lasso)}`);
  }
  if (!open.ok) {
    return failed(open.why);
  }
  const merge = mergedPiece(open, originals);
  const traced = originals.filter(each => each !== merge?.piece);
  const lost = traced.length > 0 ? kindsLost(elements.value) : [];
  if (lost.length > 0) {
    const answer = await host.ask(copy['breakApart.lostQuestion'](lost), copy['button.breakApart'], copy['button.cancel']);
    if (!answer.ok) {
      return failed(confirmWhy(answer));
    }
    if (!answer.value) {
      return {kind: 'cancelled'};
    }
  }
  const restored = merge
    ? await restorable(host, merge.record, copy['merge.undoNoCopy'])
    : {ok: true as const, elements: []};
  if (!restored.ok) {
    return failed(restored.why);
  }
  const specs = await traceAll(host, lasso.value, traced);
  if (!Array.isArray(specs)) {
    return specs;
  }
  if (specs.length === 0 && restored.elements.length === 0) {
    return refused(copy['breakApart.noInk']);
  }
  const made: object[] = [];
  for (const spec of specs) {
    const element = await host.stroke(spec);
    if (!element.ok) {
      made.forEach(each => host.recycle(each).catch(() => {}));
      return failed(`createElement ${whyNot(element)}`);
    }
    made.push(element.value);
  }
  const layer = merge && traced.length === 0 ? merge.record.layer : commonLayer(originals);
  const replaced = await host.replace(nums, [...restored.elements, ...made], open.page, layer);
  if (!replaced.ok || !replaced.value) {
    made.forEach(each => host.recycle(each).catch(() => {}));
    return failed(batchWhy(replaced));
  }
  await redrawAndLasso(host, lasso.value, 'break apart');
  if (merge) {
    await forgetRestoredMerge(host, merge.record, pressed);
  }
  const previous = last;
  last = {
    path: open.path,
    page: open.page,
    layer,
    lasso: lasso.value,
    made: restored.elements.length + made.length,
    originals,
    read,
  };
  previous?.originals.forEach(each => host.recycle(each).catch(() => {}));
  if (previous?.read) {
    await host.dropCopies(previous.read.from, pressed - 2 * HOST_COPY_SLACK_MS);
  }
  return {kind: 'converted', strokes: made.length, restored: restored.elements.length, lost};
}

/**
 * The lassoed picture the last merge made, on this page, with that merge's record; null for any
 * other picture, which is traced, never refused (#848).
 */
export function mergedPiece(
  open: {path: string; page: number},
  lassoed: readonly object[],
): {piece: object; record: MergeRecord} | null {
  const record = lastMerge();
  if (!record || record.path !== open.path || record.page !== open.page) {
    return null;
  }
  const num = mergedNumber(record, lassoed);
  const piece = num === null ? undefined : lassoed.find(each => (each as Read).numInPage === num);
  return piece ? {piece, record} : null;
}

/**
 * The merge is now its originals again, so «Undo Merge» has nothing left: its record goes, and its
 * host copies, written before this press, are removed; this press's own stay for its undo.
 */
async function forgetRestoredMerge(host: StrokesHost, record: MergeRecord, pressed: number): Promise<void> {
  setLastMerge(null);
  record.originals.forEach(each => host.recycle(each).catch(() => {}));
  if (record.read) {
    await host.dropCopies(record.read.from, pressed - 2 * HOST_COPY_SLACK_MS);
  }
}

/** The strokes of the text boxes, then of the pictures, or the outcome that stops the press. */
async function traceAll(host: StrokesHost, lasso: Rect, pieces: readonly object[]): Promise<StrokeSpec[] | StrokesDone> {
  const specs: StrokeSpec[] = [];
  for (const each of pieces.filter(e => (e as Read).type !== PICTURE_TYPE)) {
    const text = textBoxStrokes(each);
    if (!text.ok) {
      return refused(text.why);
    }
    specs.push(...text.strokes);
  }
  const rects = pieces.flatMap(e => {
    const rect = (e as Read).picture?.rect;
    return (e as Read).type === PICTURE_TYPE && rect ? [rect] : [];
  });
  if (rects.length > 0) {
    const traced = await tracePictures(host, lasso, rects, MAX_POINTS - countPoints(specs));
    if (traced.kind !== 'traced') {
      return traced;
    }
    specs.push(...traced.strokes);
  }
  return specs;
}

const countPoints = (specs: readonly StrokeSpec[]) => specs.reduce((n, s) => n + s.points.length, 0);

async function tracePictures(
  host: StrokesHost,
  lasso: Rect,
  rects: Rect[],
  maxPoints: number,
): Promise<{kind: 'traced'; strokes: StrokeSpec[]} | StrokesDone> {
  const folder = await host.folder();
  if (!folder.ok) {
    return failed(`plugin folder ${whyNot(folder)}`);
  }
  const path = `${folder.value}/break-apart-${host.now()}.png`;
  try {
    const written = await host.preview(path);
    if (!written.ok) {
      return failed(`generateLassoPreview ${whyNot(written)}`);
    }
    const levels = await host.levels(written.value);
    if (!levels.ok) {
      return failed(`readInkLevels ${whyNot(levels)}`);
    }
    const origin = previewOrigin(lasso, levels.value);
    const strokes = pictureStrokes(levels.value, origin, rects, maxPoints);
    return strokes ? {kind: 'traced', strokes} : refused(copy['breakApart.tooDetailed']);
  } finally {
    const removed = await host.remove(path);
    if (!removed.ok) {
      host.log(`break apart: remove ${path} ${whyNot(removed)}`);
    }
  }
}

export type UndoStrokesDone = {kind: 'undone'} | {kind: 'nothing'; why: string} | {kind: 'failed'; why: string};

/**
 * The in-page numbers of the parts a press made in a fresh lasso read: the `made` highest-numbered
 * elements, strokes and restored originals alike. shortcut: an insert appends at the page's end,
 * so the new parts hold its last numbers [inference]; the device round of #848 checks it.
 */
export function madeNumbers(record: StrokesRecord, lassoed: readonly object[]): number[] | null {
  const strokes = (lassoed as Read[])
    .filter(each => typeof each.numInPage === 'number')
    .map(each => each.numInPage as number)
    .sort((a, b) => b - a);
  return strokes.length >= record.made ? strokes.slice(0, record.made) : null;
}

/** Puts the last conversion's pictures and text boxes back in place of its strokes, which must be lassoed. */
export async function undoStrokes(host: StrokesHost): Promise<UndoStrokesDone> {
  const record = last;
  if (!record) {
    return {kind: 'nothing', why: copy['breakApart.undoNothing']};
  }
  const open = await openPage(host);
  if (!open.ok) {
    return {kind: 'failed', why: open.why};
  }
  if (open.path !== record.path || open.page !== record.page) {
    return {kind: 'nothing', why: copy['breakApart.undoElsewhere']};
  }
  const readAt = host.now();
  const done = await undoRead(host, record, readAt);
  // This lasso read may hold a kept picture and leave its host copy (#865): it goes on every exit.
  if (done.kind !== 'undone') {
    await host.dropCopies(readAt);
  }
  return done;
}

async function undoRead(host: StrokesHost, record: StrokesRecord, readAt: number): Promise<UndoStrokesDone> {
  const lassoed = await host.elements();
  if (!lassoed.ok) {
    return {kind: 'failed', why: `getLassoElements ${whyNot(lassoed)}`};
  }
  const nums = madeNumbers(record, lassoed.value);
  if (!nums) {
    return {kind: 'nothing', why: copy['breakApart.undoNotLassoed']};
  }
  const originals = await restorable(host, record, copy['breakApart.undoNoCopy']);
  if (!originals.ok) {
    return {kind: 'failed', why: originals.why};
  }
  const replaced = await host.replace(nums, originals.elements, record.page, record.layer);
  if (!replaced.ok || !replaced.value) {
    return {kind: 'failed', why: batchWhy(replaced)};
  }
  await redrawAndLasso(host, record.lasso, 'undo break apart');
  last = null;
  record.originals.forEach(each => host.recycle(each).catch(() => {}));
  await host.dropCopies(Math.min(readAt, record.read?.from ?? readAt));
  return {kind: 'undone'};
}

/** The widest preview read, in pixels: wider than any page, so the levels stay at 1:1 (never up). */
const PREVIEW_READ_WIDTH = 4096;

export const DEVICE_STROKES_HOST: StrokesHost = {
  elements: getLassoElements,
  lassoRect: getLassoRect,
  page: getCurrentPageNum,
  filePath: getCurrentFilePath,
  folder: pluginFolder,
  preview: lassoImage,
  levels: path => readInkLevels(path, PREVIEW_READ_WIDTH),
  stroke: spec => buildElement({kind: 'stroke', ...spec}),
  replace: batchUpdatePageElements,
  reload: reloadFile,
  select: lassoElements,
  remove: deleteFile,
  copies: (from, to) => listHostCopies(from, to),
  dropCopies: async (since, until) => {
    const done = await removeHostCopiesSince(since, undefined, until);
    lookupLog(`break apart: host copies: removed ${done.removed} of ${done.of}${done.kept ? `; kept: ${done.kept}` : ''}`);
  },
  recycle: recycleElement,
  ask: confirm,
  now: Date.now,
  log: lookupLog,
};
