/**
 * «Insert Sticker» (#35, owner D32 A, D62 A): the found drawing becomes a Supernote sticker
 * through the SDK's own calls. The tablet makes a sticker only from strokes and geometries, never
 * from a picture element (error 205, docs/supernote.md), so the drawing is first turned into pen
 * strokes (`./strokes`): the outlines of its SVG original when the search has one, else the traced
 * outline of the prepared picture's ink. `convertElement2Sticker` writes those strokes as a
 * `.sticker` file. `insertSticker` alone pastes it at the page centre, selected (docs/supernote.md),
 * so at a lassoed word the store's `placeSticker` pastes it and moves it below the word, as Paste
 * Collection moves a piece, then saves the note (#35).
 * The `.sticker` file is kept in the plugin's `stickers` folder under the shared storage
 * (`stickersDir`), where the built-in Sticker plugin's import finds it again (#35).
 * An SVG original that embeds raster pictures is refused: its outlines are only a frame
 * (device round 6), so the caller inserts the picture and says why (`PICTURE_SVG_MESSAGE`).
 */
import {log, logged, deleteFile, readText, pluginFolder} from '@ink-tools/plugin-files';
import {downloadToFile, writeStickerCollection} from '../storage/downloads';
import {readInkMask} from '../storage/image';
import {insertDownloadPath, stickersDir} from '../storage/picturePaths';
import type {SearchResult} from '../types';
import {
  fitPolylines,
  maskFromRows,
  type Polyline,
  strokeBudget,
  svgEmbedsPictures,
  svgPolylines,
  traceMask,
} from './strokes';
import {
  convertElement2Sticker,
  createElement,
  fail,
  FINELINER_PEN_TYPE,
  getDeviceType,
  insertSticker,
  makeFolder,
  ok,
  rebuildStroke,
  Result,
  STICKER_COLLECTION_EXTENSION,
  STICKER_COLLECTION_FOLDER,
  THROWN_CODE,
} from '@ink-tools/sn-adapter/official';

/**
 * The `.sticker` file of a prepared picture, named after it in `dir`: `.../apple.png` gives
 * `<dir>/apple.sticker`.
 */
export function stickerPath(picturePath: string, dir: string): string {
  const name = picturePath.slice(picturePath.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  return `${dir}/${name}.sticker`;
}

/**
 * The sticker collection of a `.sticker` file, named by its file name in the folder the Sticker
 * plugin's Import lists: `.../apple.sticker` gives `<EXPORT>/apple.snstk` (#35).
 */
export function collectionPath(stickerFile: string): string {
  const name = stickerFile.slice(stickerFile.lastIndexOf('/') + 1).replace(/\.sticker$/, '');
  return `${STICKER_COLLECTION_FOLDER}/${name}.${STICKER_COLLECTION_EXTENSION}`;
}

/**
 * Writes the `.sticker` file as its collection, so the Sticker plugin's Import lists it for reuse
 * (#35); the collection's path, or the failure.
 */
export async function keepCollection(stickerFile: string): Promise<Result<string>> {
  const target = collectionPath(stickerFile);
  const written = await logged(`writeStickerCollection(${stickerFile} -> ${target})`, () =>
    writeStickerCollection(stickerFile, target),
  );
  return written.ok ? ok(target) : written;
}

/** Why a drawing gives no sticker: its SVG original is raster pictures in a frame (#35). */
export const PICTURE_SVG_MESSAGE = 'the SVG original holds raster pictures, not lines';

/**
 * The pen a sticker stroke is written with: the probe stroke of #148 showed as ink with
 * the fineliner's `penType` and `thickness` 400; `penColor` 0 is black [unverified on a sticker].
 */
export const STICKER_PEN = {penType: FINELINER_PEN_TYPE, penColor: 0, thickness: 400};

/** A sticker is at most this many times as tall as it is wide. */
const MAX_ASPECT = 2;

/** Where a sticker's strokes came from, for the log and the device check. */
export type StrokeSource = 'svg' | 'trace';

/** The drawing's SVG original, or null when the search has none (Commons drawings only). */
export function vectorUrl(result: SearchResult): string | null {
  const url = result.original?.url;
  return result.mime === 'image/svg+xml' && url && /\.svg(?:$|\?)/i.test(url) ? url : null;
}

/**
 * The SVG original's outlines, downloaded to a temporary file and read back; null when there is
 * none to read, and a failure when it embeds raster pictures.
 */
async function svgStrokes(
  result: SearchResult,
  width: number,
): Promise<Result<Polyline[]> | null> {
  const url = vectorUrl(result);
  if (!url) {
    return null;
  }
  const dir = await pluginFolder();
  if (!dir.ok) {
    return null;
  }
  const path = insertDownloadPath(dir.value, `${result.id}-vector`, 'svg');
  const bytes = await logged(`downloadToFile(${url} -> ${path})`, () =>
    downloadToFile(url, path),
  );
  const text = bytes.ok ? await logged(`readText(${path})`, () => readText(path)) : null;
  await logged(`deleteFile(${path})`, () => deleteFile(path));
  if (!text?.ok || !text.value) {
    return null;
  }
  if (svgEmbedsPictures(text.value)) {
    return fail(THROWN_CODE, PICTURE_SVG_MESSAGE);
  }
  const strokes = strokeBudget(fitPolylines(svgPolylines(text.value), width, width * MAX_ASPECT));
  return strokes.length > 0 ? ok(strokes) : null;
}

/** The traced outline of the prepared picture's ink, at the sticker's width. */
async function tracedStrokes(picturePath: string, width: number): Promise<Result<Polyline[]>> {
  const mask = await logged(`readInkMask(${picturePath})`, () => readInkMask(picturePath, width));
  if (!mask.ok) {
    return mask;
  }
  try {
    const {width: w, height: h, rows} = mask.value;
    const strokes = strokeBudget(
      fitPolylines(traceMask(maskFromRows(w, h, rows)), w, h),
    );
    return strokes.length > 0 ? ok(strokes) : fail(THROWN_CODE, 'the picture has no ink to trace');
  } catch (error) {
    return fail(THROWN_CODE, String(error));
  }
}

/**
 * The drawing as sticker strokes: its SVG original's outlines first, else its traced ink. An SVG
 * original of raster pictures refuses the sticker.
 */
export async function stickerStrokes(
  result: SearchResult,
  picturePath: string,
  width: number,
): Promise<Result<{strokes: Polyline[]; source: StrokeSource}>> {
  const vector = await svgStrokes(result, width);
  if (vector) {
    return vector.ok ? ok({strokes: vector.value, source: 'svg'}) : vector;
  }
  const traced = await tracedStrokes(picturePath, width);
  return traced.ok ? ok({strokes: traced.value, source: 'trace'}) : traced;
}

/** The strokes made for a result, and the width they were fitted to (#847). */
type Kept = {width: number; made: {strokes: Polyline[]; source: StrokeSource}};

/**
 * The strokes each result was drawn with, by id, so the sticker on the page is the one its tile
 * showed (#847). shortcut: in memory for the plugin's runtime, never pruned; a list holds a few
 * dozen results of at most 600 points each.
 */
const kept = new Map<string, Kept>();

/** Drops every kept stroke set; for tests. */
export function resetStickerPreviews(): void {
  kept.clear();
}

/** Makes the strokes of a result; `stickerStrokes` on the device, a fake in tests. */
export type MakeStrokes = (
  result: SearchResult,
  picturePath: string,
  width: number,
) => Promise<Result<{strokes: Polyline[]; source: StrokeSource}>>;

/**
 * The strokes a result's sticker is drawn with: the kept ones, scaled to `width` when they were
 * fitted to another, else made from `picturePath` and kept. The tile's preview and the insert both
 * call it, so they draw the same strokes (#847).
 */
export async function stickerFor(
  result: SearchResult,
  picturePath: string,
  width: number,
  make: MakeStrokes = stickerStrokes,
): Promise<Result<{strokes: Polyline[]; source: StrokeSource}>> {
  const found = kept.get(result.id);
  if (found) {
    const scale = width / found.width;
    if (scale === 1) {
      return ok(found.made);
    }
    const strokes = found.made.strokes.map(line => line.map(p => ({x: p.x * scale, y: p.y * scale})));
    return ok({strokes, source: found.made.source});
  }
  const made = await make(result, picturePath, width);
  if (made.ok) {
    kept.set(result.id, {width, made: made.value});
  }
  return made;
}

/** Pastes a `.sticker` file; true once it is on the page. */
export type PasteSticker = (path: string) => Promise<Result<boolean>>;

/**
 * Writes `strokes` as the `.sticker` file at `path` and pastes it with `paste`: by default
 * `insertSticker`, which leaves it where the host puts it, the page centre (#35).
 */
export async function insertStrokeSticker(
  strokes: Polyline[],
  path: string,
  paste: PasteSticker = insertSticker,
): Promise<Result<null>> {
  const machine = await logged('getDeviceType', getDeviceType);
  if (!machine.ok) {
    return machine;
  }
  const elements: object[] = [];
  for (const points of strokes) {
    const element = await rebuildStroke({...STICKER_PEN, points, pressures: []}, createElement);
    if (!element.ok) {
      return element;
    }
    elements.push({...element.value, layerNum: 0});
  }
  const converted = await logged(`convertElement2Sticker(${path})`, () =>
    convertElement2Sticker(machine.value, elements, path),
  );
  if (!converted.ok) {
    return converted;
  }
  if (converted.value !== true) {
    return fail(THROWN_CODE, 'convertElement2Sticker answered false');
  }
  // The collection is for reuse; a failed one is logged and the sticker is still pasted, since
  // the person asked for the sticker on the page first (#35).
  const kept = await keepCollection(path);
  log(kept.ok ? `sticker: collection ${kept.value}` : `sticker: no collection: ${kept.message}`);
  const inserted = await logged(`paste sticker(${path})`, () => paste(path));
  if (!inserted.ok) {
    return inserted;
  }
  if (inserted.value !== true) {
    return fail(THROWN_CODE, 'the sticker paste answered false');
  }
  return ok(null);
}

/**
 * Inserts the found drawing as a sticker made of pen strokes; the host places it, so the value is
 * null. A failure is the caller's cue to insert the picture instead.
 */
export async function insertAsSticker(
  result: SearchResult,
  picturePath: string,
  width: number,
  paste?: PasteSticker,
): Promise<Result<null>> {
  const made = await stickerFor(result, picturePath, width);
  if (!made.ok) {
    return made;
  }
  const {strokes, source} = made.value;
  const points = strokes.reduce((n, line) => n + line.length, 0);
  log(`sticker: ${strokes.length} strokes, ${points} points, from ${source}`);
  const dir = stickersDir();
  if (!dir) {
    return fail(THROWN_CODE, 'the plugin folder is not one the Sticker import lists');
  }
  const folder = await logged(`makeFolder(${dir})`, () => makeFolder(dir));
  if (!folder.ok || !folder.value) {
    return folder.ok ? fail(THROWN_CODE, `${dir} could not be made`) : folder;
  }
  const path = stickerPath(picturePath, dir);
  const pasted = await insertStrokeSticker(strokes, path, paste);
  if (pasted.ok) {
    log(`sticker: ${path} pasted`);
  }
  return pasted;
}
