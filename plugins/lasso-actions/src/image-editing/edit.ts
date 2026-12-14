/**
 * One edit button's press (#136), with no plugin view: the lassoed picture is read through the
 * lasso preview, the only pixel read the host gives (docs/supernote.md, #130), edited by the Java
 * module and put back in place with `modifyPageElements`. Undo and Restore Original put back a
 * state `history.ts` kept. Any failure stops before the page changes, and is logged: a text box
 * would write on the owner's page.
 */
import type {Rect} from '@ink-tools/ink-core';
import {
  edgeDistance,
  getCurrentFilePath,
  getCurrentPageNum,
  getLassoElements,
  getPageSize,
  getPluginDirPath,
  lassoImage,
  modifyPageElements,
  PICTURE_TYPE,
  Result,
} from '@ink-tools/sn-adapter/official';
import {noting} from './hostCopies';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {copy} from './copy';
import {EditId} from './edits';
import {
  Change,
  findEntry,
  History,
  parseHistory,
  Place,
  placeAt,
  recordEdit,
  redoStep,
  restoreStep,
  seekStep,
  State,
  stateRect,
  Step,
  undoStep,
} from './history';
import {
  NO_OPTIONS,
  PixelEdit,
  retouchNative,
  RetouchNative,
  StyleId,
  StyleOptions,
} from './native';

/**
 * Retouch's working folder, `work/` in the private plugin folder (`getPluginDirPath`): the one
 * place a plugin reaches that Supernote Cloud sync does not upload (docs/supernote.md › Files and
 * sync, #198). The note app does not read the inserted PNG there: the host copies it into
 * `.data/plugin/` at the write (docs/supernote.md › Plugins, #130).
 * shortcut: an install empties the private folder, so Undo and Restore Original forget the
 * pictures edited before an update; move the states if the owner wants them kept across updates.
 */
export const WORK_FOLDER = 'work';

/** The history of every edited picture, in the working folder. */
export const historyPath = (work: string) => `${work}/history.json`;

/** The private plugin folder's `work/`, or the failure of `getPluginDirPath`. */
async function deviceWorkDir(): Promise<Result<string>> {
  const dir = await getPluginDirPath();
  return dir.ok ? {ok: true, value: `${dir.value}/${WORK_FOLDER}`} : dir;
}

/** A lassoed picture element, as `getLassoElements` gives it [measured, #130]. */
export type PictureElement = {
  type: number;
  pageNum?: number;
  layerNum?: number;
  picture: {rect: Rect; picturePath?: string};
};

export type EditDeps = {
  workDir: () => Promise<Result<string>>;
  lassoElements: () => Promise<Result<object[]>>;
  notePath: () => Promise<Result<string>>;
  pageNum: () => Promise<Result<number>>;
  pageWidth: (note: string, page: number) => Promise<Result<number>>;
  preview: (pngPath: string) => Promise<Result<string>>;
  modify: (
    elements: object[],
    page: number,
    layer: number | null,
  ) => Promise<Result<number[]>>;
  native: RetouchNative;
  now: () => number;
  log: (line: string) => void;
};

export const DEVICE: EditDeps = {
  workDir: deviceWorkDir,
  // Each read's host copy is removed when the press ends (#641).
  lassoElements: noting(getLassoElements),
  notePath: getCurrentFilePath,
  pageNum: getCurrentPageNum,
  pageWidth: async (note, page) => {
    const size = await getPageSize(note, page);
    return size.ok ? {ok: true, value: size.value.width} : size;
  },
  preview: lassoImage,
  modify: modifyPageElements,
  native: retouchNative(),
  now: Date.now,
  log: line => console.log(`Retouch: ${line}`),
};

/** An area inside the picture, in its pixels from its top left: Crop's box (#132). */
export type Box = {left: number; top: number; width: number; height: number};

/**
 * The pen marks Erase clears (#134), in the picture's pixels from its top left (the lasso preview
 * is the picture at its page size, #130): `points` holds x, y of every point in turn, and `ends`
 * the point count after each mark, so mark k is the points from `ends[k - 1]` (0 for the first) to
 * `ends[k]`.
 */
export type Marks = {points: number[]; ends: number[]};

/**
 * A style's two options (#133), the box Crop cuts to (#132) and the marks Erase clears (#134); the
 * other edits ignore them. `target` is the picture the editor view shows (#522): the edit takes
 * that picture out of whatever the lasso holds, so ink or another picture in its rect never stops
 * it; without it the lasso must hold one picture alone.
 */
export type EditOptions = StyleOptions & {
  box?: Box;
  marks?: Marks;
  target?: Rect;
  /**
   * The editor's Cancel (#672): with Undo, the state to go straight back to, by its file, or null
   * for the original; see `seekStep`.
   */
  seek?: string | null;
};

/**
 * What a press did, for the log and the tests. An edit gives the picture's new place on the page,
 * so the editor view lassoes it again for the next edit (#226), and the PNG it put there, which the
 * view shows when the lasso holds more than the picture (#522).
 */
export type Done =
  | {
      kind: 'edited';
      edit: EditId | StyleId;
      ms: number;
      quad?: string;
      rect?: Rect;
      path?: string;
    }
  | {kind: 'nothing'; why: string}
  | {kind: 'failed'; why: string; cause?: FailureCause};

/**
 * A failure the view explains in plain words instead of «did not work»: `guide-kept`, the pen
 * guide of Crop or Erase was not deleted, so no edit ran and the page is as it was (#556).
 */
export type FailureCause = 'guide-kept';

const PIXEL_EDITS: Record<string, PixelEdit> = {
  enhance: 'enhance',
  lighter: 'lighter',
  darker: 'darker',
  rotate: 'rotate',
  mirror: 'mirror',
  flip: 'flip',
  invert: 'invert',
  trim: 'trim',
  background: 'background',
  sticker: 'sticker',
  document: 'document',
  crop: 'crop',
  erase: 'erase',
  photo: 'photo',
  line_art: 'line_art',
  black_white: 'black_white',
  dither: 'dither',
  atkinson: 'atkinson',
  poster: 'poster',
};

/** Why a press changed nothing; src/press.ts turns each into its toast (#170). */
export const NOT_ONE_PICTURE = 'the lasso is not one picture';
export const NOT_EDITED = 'Retouch has not edited this picture';
/** The editor's picture is not in its lasso any more (#522). */
export const PICTURE_GONE = 'the picture was deleted or moved';
/**
 * Ink or shapes lie on the picture and no clean copy of its pixels exists (#522): the lasso preview
 * would draw them into the edited picture (docs/supernote.md › Plugins, #130).
 */
export const INK_ON_PICTURE = 'ink or shapes lie on the picture';

/**
 * Page pixels a picture's reported rect may lie from the rect the editor remembered and still be
 * that picture: a picture's stored box reaches up to this far past its drawn frame (registry
 * `plugin-api.crop-erase-elements`, measured for #324 and #522).
 */
export const FRAME_TOLERANCE: number =
  REGISTRY.pluginApiCropEraseElements.frameTolerance;

/**
 * The picture among `elements` whose rect lies nearest `rect`, within `tolerance` page pixels on
 * every edge, else null: of two overlapping pictures the one that matches is taken, never the
 * first (#522).
 */
export function pictureAt(
  elements: object[],
  rect: Rect,
  tolerance: number = FRAME_TOLERANCE,
): PictureElement | null {
  let best: PictureElement | null = null;
  let bestDistance = Infinity;
  for (const each of elements) {
    const element = each as Partial<PictureElement>;
    const at = element.picture?.rect;
    if (element.type !== PICTURE_TYPE || !at) {
      continue;
    }
    const distance = edgeDistance(at, rect);
    if (distance <= tolerance && distance < bestDistance) {
      best = element as PictureElement;
      bestDistance = distance;
    }
  }
  return best;
}

/** The lassoed elements when they are exactly one picture, else null. */
export function onePicture(elements: object[]): PictureElement | null {
  if (elements.length !== 1) {
    return null;
  }
  const element = elements[0] as Partial<PictureElement>;
  const rect = element.picture?.rect;
  return element.type === PICTURE_TYPE && rect ? (element as PictureElement) : null;
}

const why = (what: string, result: {code: number; message: string}) =>
  `${what}: ${result.code} ${result.message}`;

/**
 * The picture's own PNG from the saved note, written to `dest` at the picture's size on the page,
 * as a lasso preview is; null when the saved note holds no such picture (one placed since the last
 * save) or cannot be read, which is logged (#522, registry item notefile.picture-png). Never the
 * lasso preview, which would draw the ink into the picture.
 */
async function savedPicture(
  place: Place,
  pageWidth: number,
  dest: string,
  deps: EditDeps,
): Promise<string | null> {
  const {left, top, right, bottom} = place.rect;
  const {width, height} = sizeOf(place.rect);
  const read = await deps.native.notePicture(
    place.note,
    place.page,
    pageWidth,
    left,
    top,
    right,
    bottom,
    FRAME_TOLERANCE,
    width,
    height,
    dest,
  );
  if (!read.ok) {
    deps.log(why('read the picture from the note', read));
    return null;
  }
  if (!read.value.path) {
    deps.log(`the saved note holds no picture at ${JSON.stringify(place.rect)}`);
    return null;
  }
  return read.value.path;
}

/** Deletes `path`; a failure is logged, never thrown, so the press goes on (#182). */
export async function removeFile(path: string, deps: EditDeps): Promise<void> {
  const removed = await deps.native.deleteFile(path);
  if (!removed.ok) {
    deps.log(why(`delete ${path}`, removed));
  }
}

/** A picture's size on the page in whole pixels, the size of its lasso preview (#130). */
export const sizeOf = (rect: Rect) => ({
  width: Math.round(rect.right - rect.left),
  height: Math.round(rect.bottom - rect.top),
});

/**
 * Runs `edit`, or a style with its `options` (#133), on the lassoed picture and logs the outcome.
 * Crop runs only with its box (#132), which src/crop.ts takes from the pen's rectangle, and Erase
 * only with its marks (#134), which src/erase.ts takes from the pen.
 */
export async function runEdit(
  edit: EditId | StyleId,
  deps: EditDeps = DEVICE,
  options: EditOptions = NO_OPTIONS,
): Promise<Done> {
  const started = deps.now();
  const steps = laps(deps.now, started);
  const done = await editOnce(edit, deps, options, steps);
  const ms = deps.now() - started;
  deps.log(
    done.kind === 'edited'
      ? `${edit}: done in ${ms} ms${done.quad ? `; page quad ${done.quad}` : ''}; steps ${steps.line()}`
      : `${edit}: ${done.kind}: ${done.why}`,
  );
  return done.kind === 'edited' ? {...done, ms} : done;
}

/**
 * The ms of each step of one press, in order, for its `done in` line: the native line times only
 * decode, edit and write, and a device round must see where the rest of a press goes (#134).
 */
export type Laps = {lap: (step: string) => void; line: () => string};

export function laps(now: () => number, from: number): Laps {
  let at = from;
  const steps: string[] = [];
  return {
    lap: step => {
      const time = now();
      steps.push(`${step} ${time - at}`);
      at = time;
    },
    line: () => steps.join(', '),
  };
}

async function editOnce(
  edit: EditId | StyleId,
  deps: EditDeps,
  options: EditOptions,
  steps: Laps,
): Promise<Done> {
  const lassoed = await deps.lassoElements();
  steps.lap('lasso');
  if (!lassoed.ok) {
    return {kind: 'failed', why: why('getLassoElements', lassoed)};
  }
  const element = options.target
    ? pictureAt(lassoed.value, options.target)
    : onePicture(lassoed.value);
  if (!element) {
    return {kind: 'nothing', why: options.target ? PICTURE_GONE : NOT_ONE_PICTURE};
  }
  const alone = lassoed.value.length === 1;
  const note = await deps.notePath();
  if (!note.ok) {
    return {kind: 'failed', why: why('getCurrentFilePath', note)};
  }
  const page = await deps.pageNum();
  if (!page.ok) {
    return {kind: 'failed', why: why('getCurrentPageNum', page)};
  }
  const work = await deps.workDir();
  if (!work.ok) {
    return {kind: 'failed', why: why('getPluginDirPath', work)};
  }
  const read = await deps.native.readText(historyPath(work.value));
  if (!read.ok) {
    return {kind: 'failed', why: why('read history', read)};
  }
  const history = parseHistory(read.value);
  if (!history) {
    return {
      kind: 'failed',
      why: `${historyPath(work.value)} is not a Retouch history`,
    };
  }
  steps.lap('history');
  const place: Place = {
    note: note.value,
    page: page.value,
    rect: element.picture.rect,
  };
  const pixel = PIXEL_EDITS[edit];
  if (pixel) {
    return pixelEdit(pixel, edit, element, alone, place, history, work.value, deps, options, steps);
  }
  const step =
    options.seek !== undefined
      ? seekStep(history, place, options.seek)
      : edit === 'undo'
      ? undoStep(history, place)
      : edit === 'redo'
      ? redoStep(history, place)
      : restoreStep(history, place);
  if (!step) {
    return {kind: 'nothing', why: NOT_EDITED};
  }
  return putBack(edit, step, element, place, work.value, deps, steps);
}

async function pixelEdit(
  pixel: PixelEdit,
  edit: EditId | StyleId,
  element: PictureElement,
  alone: boolean,
  place: Place,
  history: History,
  work: string,
  deps: EditDeps,
  options: EditOptions,
  steps: Laps,
): Promise<Done> {
  const box = pixel === 'crop' ? options.box : undefined;
  if (pixel === 'crop' && !box) {
    return {kind: 'failed', why: copy['edit.cropNoBox']};
  }
  const marks = pixel === 'erase' ? options.marks : undefined;
  if (pixel === 'erase' && !marks) {
    return {kind: 'failed', why: copy['edit.eraseNoMarks']};
  }
  const width = await deps.pageWidth(place.note, place.page);
  if (!width.ok) {
    return {kind: 'failed', why: why('getPageSize', width)};
  }
  steps.lap('page');
  const stamp = deps.now();
  const known = findEntry(history, place);
  const size = sizeOf(place.rect);
  const last = known ? known.states[known.states.length - 1] : null;
  // With ink or another element in the lasso, the preview would draw them into the picture, so
  // the pixels come from the state Retouch itself put on the page, if any, else from the picture's
  // own PNG in the saved note (#522). With the picture alone, that state is the same pixels at the
  // page size, so an edit after the first reads it too and asks the host for no lasso preview
  // (#134); a state of another size, as when the host moved or resized the picture, is read
  // through the preview.
  const shown =
    last !== null && (!alone || (last.width === size.width && last.height === size.height))
      ? last.path
      : null;
  const saved =
    !alone && shown === null
      ? await savedPicture(place, width.value, `${work}/${stamp}-note.png`, deps)
      : null;
  if (!alone && shown === null) {
    steps.lap('note');
    if (saved === null) {
      return {kind: 'nothing', why: INK_ON_PICTURE};
    }
  }
  const originalPath = known ? '' : `${work}/${stamp}-original.png`;
  const resultPath = `${work}/${stamp}-${pixel}.png`;
  const preview: Result<string> =
    shown === null && saved === null
      ? await deps.preview(`${work}/preview-${stamp}.png`)
      : {ok: true, value: shown ?? (saved as string)};
  if (!preview.ok) {
    return {kind: 'failed', why: why('generateLassoPreview', preview)};
  }
  if (shown === null && saved === null) {
    steps.lap('preview');
  }
  // The state file stays: the history lists it.
  const keep = new Set<string>(shown === null ? [] : [shown]);
  try {
    const edited = marks
      ? await deps.native.erase(
          preview.value,
          originalPath,
          resultPath,
          size.width,
          size.height,
          marks.points,
          marks.ends,
        )
      : box
      ? await deps.native.crop(
          preview.value,
          originalPath,
          resultPath,
          size.width,
          size.height,
          box.left,
          box.top,
          box.width,
          box.height,
        )
      : await deps.native.edit(
          pixel,
          preview.value,
          originalPath,
          resultPath,
          size.width,
          size.height,
          width.value,
          options.transparent,
          options.thick,
        );
    if (!edited.ok) {
      return {kind: 'failed', why: why(`edit ${pixel}`, edited)};
    }
    steps.lap('native');
    const {left, top} = edited.value;
    const at = {
      ...place.rect,
      left: place.rect.left + left,
      top: place.rect.top + top,
    };
    const rect = placeAt(at, edited.value, width.value);
    const replaced = await replace(element, resultPath, rect, place, deps);
    if (!replaced.ok) {
      return {kind: 'failed', why: why('modifyPageElements', replaced)};
    }
    steps.lap('modify');
    const result: State = {
      path: resultPath,
      width: edited.value.width,
      height: edited.value.height,
      left: rect.left,
      top: rect.top,
    };
    const original: State | null = known
      ? null
      : {
          path: originalPath,
          ...size,
          left: place.rect.left,
          top: place.rect.top,
        };
    const change = recordEdit(history, place, rect, result, original, stamp);
    keep.add(resultPath).add(originalPath);
    await save(change, work, deps);
    steps.lap('save');
    const {quad} = edited.value;
    return quad === undefined
      ? {kind: 'edited', edit, ms: 0, rect, path: resultPath}
      : {kind: 'edited', edit, ms: 0, quad, rect, path: resultPath};
  } finally {
    for (const path of [preview.value, originalPath, resultPath]) {
      if (path && !keep.has(path)) {
        await removeFile(path, deps);
      }
    }
    steps.lap('remove');
  }
}

async function putBack(
  edit: EditId | StyleId,
  step: Step,
  element: PictureElement,
  place: Place,
  work: string,
  deps: EditDeps,
  steps: Laps,
): Promise<Done> {
  const width = await deps.pageWidth(place.note, place.page);
  if (!width.ok) {
    return {kind: 'failed', why: why('getPageSize', width)};
  }
  steps.lap('page');
  const rect = placeAt(
    stateRect(place.rect, step.show),
    step.show,
    width.value,
  );
  const replaced = await replace(element, step.show.path, rect, place, deps);
  if (!replaced.ok) {
    return {kind: 'failed', why: why('modifyPageElements', replaced)};
  }
  steps.lap('modify');
  await save(step.after(rect, deps.now()), work, deps);
  steps.lap('save');
  return {kind: 'edited', edit, ms: 0, rect, path: step.show.path};
}

function replace(
  element: PictureElement,
  path: string,
  rect: Rect,
  place: Place,
  deps: EditDeps,
): Promise<Result<number[]>> {
  // The lassoed element can carry a pageNum below 0, which the SDK's ElementSchema refuses with
  // 107 (#170, measured on beta 7): the page is the one the edit was read on.
  const changed = {
    ...element,
    pageNum: place.page,
    picture: {...element.picture, picturePath: path, rect},
  };
  return deps.modify([changed], place.page, element.layerNum ?? null);
}

/**
 * Writes the history, then removes the files it dropped. A failed write is logged: the page
 * already shows the edit, and the files stay, so nothing is lost but the way back.
 */
async function save(
  change: Change,
  work: string,
  deps: EditDeps,
): Promise<void> {
  const written = await deps.native.writeText(
    historyPath(work),
    JSON.stringify(change.history),
  );
  if (!written.ok) {
    deps.log(why('write history', written));
    return;
  }
  for (const path of change.drop) {
    await removeFile(path, deps);
  }
}
