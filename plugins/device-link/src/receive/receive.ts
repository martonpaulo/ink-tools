/**
 * One receive (#49): the tablet is a LocalSend receiver for its window, and each item lands in the
 * open note, floating and selected, for the person to move (#289). Text becomes a text box; a PNG or JPEG goes
 * through `insertImage`, which the host shows as its own floating selection, and is then lassoed
 * by its rect (#196); a PDF becomes a new note (#143, `pdfNote.ts`); a whole note goes into
 * `Note/` (#504, `noteFile.ts`).
 */
import {
  charsPerLine,
  freePlaceRect,
  freeRect,
  FRAME_CLEAR,
  inkUnderRect,
  isFree,
  lassoClearance,
  lineHeight,
  OccupiedRead,
  PLACE_GAP,
  TEXT_FONT_SIZE,
  writableSize,
} from '@ink-tools/ink-core';
import {fail, Result, TextBoxInput, TIMEOUT_CODE} from '@ink-tools/sn-adapter/official';
import type {HeldState, Problem} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {
  announce,
  announceAnswer,
  decideOffer,
  LOCALSEND_PORT,
  MULTICAST_GROUP,
  receiverInfo,
  Taken,
} from '../localsend/protocol';
import {type Arrival, Relay} from '../native';
import {refusedProblem} from '../permissions';
import {tempDir} from '../send/sendPng';
import {openNotePath, placeNote} from './noteFile';
import {NoteFiles, pdfToNote} from './pdfNote';
import {addPending, loadPending, PendingItem, savePending} from './pending';
import {handleBrowser} from './browser';
import {endPairing, showPairingCode} from './pairingNotice';
import {handleRemote} from './remote';

/** How long one tap on «Receive» keeps the tablet visible. */
export const RECEIVE_WINDOW_MS = 2 * 60 * 1000;

/** The longest single wait of a background receive, which has no window end (#289). */
export const BACKGROUND_WAIT_MS = 60 * 1000;

/**
 * How long a read of the open page's size may take. A text received with no note open hung the
 * receive loop: the item was lost, every later offer got the receiver's 500, and Stop did nothing
 * (measured twice on the Manta, 2026-11-27, #289); no «no note open» line was logged, so the
 * page read is the call that never answered [inference]. A page read past it counts as no note
 * open, and the item waits for the next one.
 * shortcut: 4.5 s is a guess well above a page read with a note open; measure that read and set it.
 */
export const PAGE_READ_MS = 4500;

/** One received text line's height; ink-core's page text owns the typography (#295). */
const LINE_HEIGHT = lineHeight(TEXT_FONT_SIZE);

type Rect = TextBoxInput['rect'];
export type Size = {width: number; height: number};

/** The note side of a receive, so the test runs it without a device. */
export type NoteHost = NoteFiles & {
  /** Asks for each declared permission; the first refused one, or null (#163). */
  permissions(): Promise<string | null>;
  /** Whether the host lets the plugin delete a file; asked before a delete, never to show a dialog (#593). */
  canDelete(): Promise<boolean>;
  pluginDir(): Promise<Result<string>>;
  /** Which page is open (note path and page), so a second text goes below the first (#49). */
  pageKey(): Promise<Result<string>>;
  /** The open page's strokes, text boxes and pictures, so a text avoids them (#199, #152). */
  occupied(): Promise<Result<OccupiedRead>>;
  /** One line for the plugin's log. */
  log(line: string): void;
  closeView(): Promise<unknown>;
  insertText(box: TextBoxInput): Promise<Result<boolean>>;
  /** A text box on page `page` (from 0) of the open note, which need not be the shown one (#577). */
  insertTextOnPage(box: TextBoxInput, page: number): Promise<Result<boolean>>;
  /** A new page at index `page` of the open note, after saving it, so no ink written since is lost (#263, #577). */
  insertPage(notePath: string, page: number, template: string): Promise<Result<boolean>>;
  /** The system template a new page takes, by the name `insertNotePage` accepts. */
  pageTemplate(): Promise<Result<string>>;
  lasso(rect: Rect): Promise<Result<boolean>>;
  insertImage(path: string): Promise<Result<boolean>>;
  /** Inserts a picture as a Picture element at `rect` on the open page, where the receive chose (#540). */
  insertImageAt(path: string, rect: Rect): Promise<Result<boolean>>;
  /** A picture file's own size in pixels, for the rect the host places it at (#196). */
  imageSize(path: string): Promise<Result<Size>>;
  /** Waits `ms`, so a page read can retry while the host commits a floating picture (#196). */
  wait(ms: number): Promise<void>;
};

/**
 * The text box: half the page wide, centred, from 15% of the page down, as tall as its wrapped
 * lines and never past the page's bottom, the page bar's top. With `after`, the bottom of the text received before
 * on this page, it starts one line below it, or at the top again when it would not fit (#49).
 */
export function textBox(page: Size, text: string, after: number | null = null): Rect {
  const width = Math.round(page.width / 2);
  const left = Math.round((page.width - width) / 2);
  const first = Math.round(page.height * 0.15);
  const lines = wrapLines(text, perLine(width)).length;
  // Never under the note's page bar (#577).
  const floor = writableSize(page).height - LINE_HEIGHT;
  const below = after === null ? first : after + LINE_HEIGHT;
  const top = below + lines * LINE_HEIGHT <= floor ? below : first;
  const bottom = Math.min(floor, top + lines * LINE_HEIGHT);
  return {left, top, right: left + width, bottom: Math.max(bottom, top + LINE_HEIGHT)};
}

/** How many characters one line of a box `width` wide holds, by the same estimate everywhere. */
function perLine(width: number): number {
  return charsPerLine(width, TEXT_FONT_SIZE);
}

type Line = {text: string; tail: string};

/**
 * The lines a host draws `text` in, wrapped at words in `perLine` characters, an overlong word
 * broken: each line keeps the blank that followed it (`tail`), so the lines join back to the text
 * (a run of blanks counts as one). The line count is what a box must hold (#577).
 * shortcut: the wrap is this estimate, not the host's own; measure the real wrap to upgrade.
 */
export function wrapLines(text: string, width: number): Line[] {
  const lines: Line[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(' ')) {
      if (current === '') {
        current = word;
      } else if (current.length + 1 + word.length <= width) {
        current += ` ${word}`;
      } else {
        lines.push({text: current, tail: ' '});
        current = word;
      }
      while (current.length > width) {
        lines.push({text: current.slice(0, width), tail: ''});
        current = current.slice(width);
      }
    }
    lines.push({text: current, tail: '\n'});
  }
  return lines;
}

/** The lines one page holds below the first box line and above the page bar. */
function pageLines(page: Size): number {
  const floor = writableSize(page).height - LINE_HEIGHT;
  return Math.max(1, Math.floor((floor - textBox(page, '').top) / LINE_HEIGHT));
}

/**
 * `text` as the pieces that each fill at most one page, in order: one piece when it fits, else the
 * lines of its wrap cut every page's worth, so no piece draws a line past its box (#577). Nothing
 * is dropped: the pieces say again every word of `text`.
 */
export function pagesOf(page: Size, text: string): string[] {
  const lines = wrapLines(text, perLine(Math.round(page.width / 2)));
  const room = pageLines(page);
  if (lines.length <= room) {
    return [text];
  }
  const pieces: string[] = [];
  for (let from = 0; from < lines.length; from += room) {
    const part = lines.slice(from, from + room);
    const joined = part.map(line => line.text + line.tail).join('');
    pieces.push(joined.replace(/[ \n]$/, ''));
  }
  return pieces;
}

/**
 * `host` with a page-size read that gives up after {@link PAGE_READ_MS}, on the host's own wait:
 * a JS timer never fires while the view is closed (#289). The device host is made with it
 * (`src/run.ts`); a test host whose wait ends at once is not, as every read would lose that race.
 */
export function boundedPage<H extends NoteHost>(host: H): H {
  return {
    ...host,
    pageSize: () => {
      let answered = false;
      const read = host.pageSize().then(size => {
        answered = true;
        return size;
      });
      const late = host.wait(PAGE_READ_MS).then(() => {
        if (!answered) {
          host.log(`receive: no page size in ${PAGE_READ_MS} ms: no note open`);
        }
        return fail(TIMEOUT_CODE, `no page size in ${PAGE_READ_MS} ms`);
      });
      return Promise.race([read, late]);
    },
  };
}

/** The last text this run placed: its page and its box's bottom. */
let lastText: {page: string; bottom: number} | null = null;

export function resetPlacedForTests(): void {
  lastText = null;
  keptImages = [];
}

/**
 * The text box moved into the first free band that is tall enough (#199), through ink-core's
 * free placement that Word Lookup uses (#152): down the page from where `textBox` put it, past
 * each stroke, text box or picture it crosses, else upwards. `free` is false when the page has no
 * such band, or its ink is unknown, and the box stays where `textBox` put it.
 */
export function freeTextBox(
  page: Size,
  text: string,
  after: number | null,
  occupied: readonly Rect[] | null,
): {rect: Rect; free: boolean} {
  const rect = textBox(page, text, after);
  if (occupied === null) {
    return {rect, free: false};
  }
  // The box is lassoed by its frame grown by PLACE_GAP (`lassoRect`), and the tablet draws that
  // lasso at least TABLET_LASSO.minHeight tall: the box keeps `lassoClearance` above and below every
  // element and FRAME_CLEAR beside it, so the drawn lasso keeps PLACE_GAP from the writing (#684, #605).
  const vertical = lassoClearance(rect.bottom - rect.top);
  const clear = occupied.map(o => ({
    left: o.left - FRAME_CLEAR,
    top: o.top - vertical,
    right: o.right + FRAME_CLEAR,
    bottom: o.bottom + vertical,
  }));
  if (isFree(rect, clear)) {
    return {rect, free: true};
  }
  // An empty mark just above the box, so freeRect's first try is the box's own place.
  const mark = {...rect, top: rect.top - PLACE_GAP, bottom: rect.top - PLACE_GAP};
  const moved = freeRect(mark, rect, writableSize(page), clear);
  return moved ? {rect: moved, free: true} : {rect, free: false};
}

/**
 * How long the Note app is left to reload the note after one `insertNotePage` before the next
 * call (#593). An `insertText` sent 0.3 s after the second of two inserts, while the Note app still
 * reloaded the note's pages, aborted the Note app (`std::out_of_range` in the binder thread that
 * took the call, then `DeadObjectException` for the plugin) and left both new pages blank; that
 * reload of a three-page note took 1.3 s [measured, Manta, tablet row 141, 2026-11-28].
 * The wait is twice that reload.
 * shortcut: a wait, not a signal that the reload ended; measure a long note's reload and set it, or
 * wait on a read the host answers only once loaded.
 */
export const PAGE_SETTLE_MS = 2 * 1300;

/** The whole text, beside the note, written before any page goes in, so a host that dies keeps it (#593). */
async function textCopy(native: Relay, notePath: string, text: string): Promise<string | null> {
  const path = `${notePath.replace(/\.note$/, '')} received text ${Date.now()}.txt`;
  return (await native.writeText(path, text)).ok ? path : null;
}

/**
 * Where a text that did not all go on its `pages` pages is kept: its copy beside the note, written
 * now when `copied` is null, else the waiting list. The line says where, and how many pages it needed.
 */
async function keepText(
  native: Relay,
  host: NoteHost,
  dir: string,
  notePath: string | null,
  text: string,
  pages: number,
  copied: string | null,
): Promise<string> {
  const path = copied ?? (notePath === null ? null : await textCopy(native, notePath, text));
  if (path !== null) {
    host.log(`receive: the text did not all go on its ${pages} pages: saved whole as ${path}`);
    return copy.textSavedAs(path.slice(path.lastIndexOf('/') + 1), pages);
  }
  const kept = await addPending(native, dir, {kind: 'text', text});
  host.log(`receive: the text did not all go on its ${pages} pages: ${kept ? 'it waits' : 'it could not be kept'}`);
  return kept ? copy.textKeptWaiting(pages) : copy.insertFailed;
}

/** The page and note an open-page key names, `<note path>#<page>`. */
function openPage(key: string | null): {notePath: string; page: number} | null {
  const cut = key === null ? -1 : key.lastIndexOf('#');
  const page = key === null ? Number.NaN : Number(key.slice(cut + 1));
  return key !== null && cut > 0 && Number.isInteger(page) ? {notePath: key.slice(0, cut), page} : null;
}

/**
 * A text longer than the page, one piece a page, on new pages after the open one, never cut
 * (#577, #593). The whole text is first saved beside the note, and that copy is removed only once
 * every piece is in a box. Every page goes in before any text, as an insert drops what the note
 * holds unsaved (#263), and each insert is given {@link PAGE_SETTLE_MS} to reload the note, as a
 * text box sent during that reload killed the Note app. The first piece is not lassoed: each
 * insert reloads the note, so the selection would not last.
 */
async function placeOverPages(
  native: Relay,
  host: NoteHost,
  dir: string,
  page: Size,
  at: {notePath: string; page: number},
  text: string,
  pieces: string[],
  rect: Rect,
): Promise<string> {
  const copied = await textCopy(native, at.notePath, text);
  host.log(copied === null ? 'receive: the copy of the text beside the note could not be written' : `receive: the text is saved first as ${copied}`);
  const kept = () => keepText(native, host, dir, at.notePath, text, pieces.length, copied);
  const template = await host.pageTemplate();
  if (!template.ok) {
    return kept();
  }
  for (let index = 1; index < pieces.length; index += 1) {
    const inserted = await host.insertPage(at.notePath, at.page + index, template.value);
    if (!inserted.ok || inserted.value !== true) {
      return kept();
    }
    await host.wait(PAGE_SETTLE_MS);
  }
  const first = await host.insertText({text: pieces[0], rect, fontSize: TEXT_FONT_SIZE});
  if (!first.ok || first.value !== true) {
    return kept();
  }
  lastText = {page: `${at.notePath}#${at.page}`, bottom: rect.bottom};
  for (let index = 1; index < pieces.length; index += 1) {
    const box = {text: pieces[index], rect: textBox(page, pieces[index]), fontSize: TEXT_FONT_SIZE};
    const placed = await host.insertTextOnPage(box, at.page + index);
    if (!placed.ok || placed.value !== true) {
      return kept();
    }
  }
  host.log(`receive: lassoElements skipped, the text is on ${pieces.length} pages`);
  if (copied !== null) {
    // The host refuses a delete in shared storage without FILE:DELETE, so the permission is read
    // first and a refused one is not attempted; the toast then says where the copy stays (#593).
    const allowed = await host.canDelete();
    const removed = allowed ? await native.remove(copied) : null;
    if (removed !== null && removed.ok && removed.value) {
      host.log('receive: the saved copy of the text is removed');
    } else {
      host.log(allowed ? 'receive: the delete failed, the copy stays beside the note' : 'receive: the File delete permission is not granted, the copy stays beside the note');
      host.log(`receive: the saved copy of the text could not be removed: ${copied}`);
      return copy.receivedTextPagesKept(pieces.length, copied.slice(copied.lastIndexOf('/') + 1));
    }
  }
  return copy.receivedTextPages(pieces.length);
}

async function placeText(native: Relay, host: NoteHost, dir: string, text: string): Promise<string> {
  const size = await host.pageSize();
  if (!size.ok) {
    return copy.noNote;
  }
  const key = await host.pageKey();
  const page = key.ok ? key.value : null;
  const pieces = pagesOf(size.value, text);
  const at = openPage(page);
  const after = page !== null && lastText?.page === page ? lastText.bottom : null;
  const occupied = await host.occupied();
  const read = occupied.ok ? occupied.value : null;
  // A partial read places at the usual place, never by what was read (#152): placed by part of a
  // full page, a box landed over the person's ink.
  const known = read?.complete ? read.rects : null;
  const {rect, free} = freeTextBox(size.value, pieces[0], after, known);
  if (!free) {
    host.log(
      known === null
        ? `receive: ${read === null ? "the page's ink is not known" : "only part of the page's ink is known"}: the text goes at its usual place`
        : `receive: no free band of ${rect.bottom - rect.top} px: the text goes over the ink`,
    );
  }
  await host.closeView();
  if (pieces.length > 1) {
    return at === null
      ? keepText(native, host, dir, null, text, pieces.length, null)
      : placeOverPages(native, host, dir, size.value, at, text, pieces, rect);
  }
  const inserted = await host.insertText({text, rect, fontSize: TEXT_FONT_SIZE});
  if (!inserted.ok || inserted.value !== true) {
    return copy.insertFailed;
  }
  lastText = page === null ? null : {page, bottom: rect.bottom};
  // The text box's own frame, as the host stored it: lassoed by the rect asked for, the box reached
  // far below a short text on the tablet (#540).
  const frame = (await waitForAdded(host, read)) ?? rect;
  // Selected, so the person moves it at once, but never with the person's ink in it (#168).
  await lassoPlaced(host, frame, read, 'text');
  return copy.receivedText;
}

/**
 * The rect of the one picture the insert added: the rect in `after` that `before` lacks, or null
 * when either read failed or is partial, or when the insert added none or more than one (#196).
 */
export function addedRect(before: OccupiedRead | null, after: OccupiedRead | null): Rect | null {
  if (!before?.complete || !after?.complete) {
    return null;
  }
  const same = (a: Rect, b: Rect) =>
    a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
  const added = after.rects.filter(rect => !before.rects.some(old => same(old, rect)));
  return added.length === 1 ? added[0] : null;
}

/**
 * The received picture this run placed last, kept on disk until the next receive (#196): the host's
 * floating `insertImage` selection may still read it when the note saves it, and a photo whose file
 * was removed at once was gone after Back on the beta 7 round.
 * shortcut: one file stays after the last receive of a run until the next run's first receive.
 */
/** The pictures the last receive placed: kept until the next receive, as the host may still read one (#196). */
let keptImages: string[] = [];

async function removeKeptImages(native: Relay): Promise<void> {
  for (const path of keptImages.splice(0)) {
    await native.remove(path);
  }
}

/** How often, and how long, the page is read again until the inserted picture is on it (#196). */
export const PLACED_RETRY_MS = 250;
export const PLACED_WAIT_MS = 3000;

/**
 * The rect the host places an inserted picture at: its own size, scaled down to fit the page,
 * centred, rounded down (measured on the tablet: a 923 x 1200 JPEG on a 1920 x 2560 page landed at
 * `[498, 680, 1421, 1880]`, #196).
 * shortcut: the scale-down rounding is not measured; upgrade when a picture larger than the page
 * lands somewhere else.
 */
export function centredRect(page: Size, picture: Size): Rect {
  const scale = Math.min(1, page.width / picture.width, page.height / picture.height);
  const width = Math.floor(picture.width * scale);
  const height = Math.floor(picture.height * scale);
  const left = Math.floor((page.width - width) / 2);
  const top = Math.floor((page.height - height) / 2);
  return {left, top, right: left + width, bottom: top + height};
}

/**
 * Reads the page again, every `PLACED_RETRY_MS` up to `PLACED_WAIT_MS`, until it holds the one
 * rect the insert added: the host commits a floating `insertImage` picture only later, and a read
 * about 120 ms after the insert still held 0 elements on beta 8 (#196).
 */
async function waitForAdded(host: NoteHost, before: OccupiedRead | null): Promise<Rect | null> {
  if (!before?.complete) {
    return null;
  }
  for (let waited = 0; ; waited += PLACED_RETRY_MS) {
    const after = await host.occupied();
    const rect = addedRect(before, after.ok ? after.value : null);
    if (rect !== null || waited >= PLACED_WAIT_MS) {
      return rect;
    }
    await host.wait(PLACED_RETRY_MS);
  }
}

/** The centred rect the host chose for the picture, or null when its size or the page's is unknown. */
async function expectedRect(host: NoteHost, path: string): Promise<Rect | null> {
  const [page, picture] = [await host.pageSize(), await host.imageSize(path)];
  return page.ok && picture.ok ? centredRect(page.value, picture.value) : null;
}

/**
 * The free place for the picture on a page read whole (#540): its own size, scaled to the page, where
 * it crosses the fewest elements, the centre first; null when the page's or the picture's size is
 * unknown.
 */
async function freeImageRect(host: NoteHost, path: string, read: OccupiedRead): Promise<Rect | null> {
  const [page, picture] = [await host.pageSize(), await host.imageSize(path)];
  if (!picture.ok) {
    host.log(`receive: the picture's size is not read (${picture.message}): the host places it`);
  }
  if (!page.ok || !picture.ok) {
    return null;
  }
  // In the page's safe area, clear of the page bar and toolbar, as every other placement (#577).
  const rect = freePlaceRect(picture.value, page.value, read.rects);
  if (!isFree(rect, read.rects)) {
    host.log('receive: no free place for the picture: it goes where it covers the fewest elements');
  }
  return rect;
}

/**
 * The rect a placed item is lassoed by: its own rect grown by PLACE_GAP on each side, inside the
 * page, as the host selects only an element wholly inside the lasso (docs/supernote.md); a text
 * lassoed by its stored frame alone showed no lasso on the tablet (#540). The frame itself when the
 * grown rect would take other ink.
 */
export function lassoAround(rect: Rect, page: Size | null, read: OccupiedRead | null): Rect {
  const grown = {
    left: Math.max(0, rect.left - PLACE_GAP),
    top: Math.max(0, rect.top - PLACE_GAP),
    right: page === null ? rect.right + PLACE_GAP : Math.min(page.width, rect.right + PLACE_GAP),
    bottom: page === null ? rect.bottom + PLACE_GAP : Math.min(page.height, rect.bottom + PLACE_GAP),
  };
  return inkUnderRect(grown, read) === null ? grown : rect;
}

/**
 * Lassoes a placed item, picture or text, around its rect, never with the person's ink in it
 * (#168); each outcome is logged, so a device run says why no lasso shows (#540).
 */
async function lassoPlaced(host: NoteHost, rect: Rect, before: OccupiedRead | null, what: string): Promise<void> {
  const ink = inkUnderRect(rect, before);
  if (ink) {
    host.log(`receive: lassoElements skipped, ${ink}`);
    return;
  }
  const size = await host.pageSize();
  const around = lassoAround(rect, size.ok ? size.value : null, before);
  const lassoed = await host.lasso(around);
  // A failed lasso still leaves the item placed; only the lasso is missing.
  host.log(
    lassoed.ok && lassoed.value === true
      ? `receive: lassoed the placed ${what} at ${JSON.stringify(around)}`
      : `receive: lassoElements did not lasso the placed ${what} at ${JSON.stringify(around)}`,
  );
}

/**
 * Places a received PNG or JPEG as a Picture element at a free place of the page read whole, and
 * lassoes it there (#540): `insertImage` put it in the page's centre, over the person's writing.
 * Otherwise, with `insertImage`, then lassoes it by its rect, found as the one
 * rect the insert added to the page once the host commits it, else the centred rect the host
 * places it at, so another plugin's lasso row (Image Editing's «Document») acts on it: the host's
 * floating selection is no lasso for the plugin API (error 904, #196).
 * Under #168's rule, never when the page's ink is not all known or crosses the picture.
 */
/**
 * Places the picture at `path` clear of the writing and lassoes it. `keep` is a received file's:
 * kept until the next receive, then removed (#196). A file the person picked on the tablet (#710)
 * is theirs: never kept for removal and never removed, whatever happens.
 */
async function placeImage(native: Relay, host: NoteHost, path: string, keep = true): Promise<string> {
  const kept = (): void => {
    if (keep) {
      keptImages.push(path);
    }
  };
  const before = await host.occupied();
  const beforeRead = before.ok ? before.value : null;
  const free = beforeRead?.complete ? await freeImageRect(host, path, beforeRead) : null;
  await host.closeView();
  if (free !== null) {
    const placed = await host.insertImageAt(path, free);
    if (placed.ok && placed.value === true) {
      kept();
      await lassoPlaced(host, free, beforeRead, 'picture');
      return copy.receivedImage;
    }
    host.log('receive: the picture element was not inserted: insertImage places it');
  }
  const inserted = await host.insertImage(path);
  if (!inserted.ok || inserted.value !== true) {
    if (keep) {
      await native.remove(path);
    }
    return copy.insertFailed;
  }
  kept();
  let rect = await waitForAdded(host, beforeRead);
  if (rect === null && beforeRead?.complete) {
    rect = await expectedRect(host, path);
    if (rect !== null) {
      host.log(`receive: the placed picture is not on the page after ${PLACED_WAIT_MS} ms: lasso its centered rect`);
    }
  }
  if (rect === null) {
    host.log('receive: lassoElements skipped, the placed picture is not found on the page');
    return copy.receivedImage;
  }
  await lassoPlaced(host, rect, beforeRead, 'picture');
  return copy.receivedImage;
}

/** Places a picture the person picked on the tablet (#710): their own file, never removed. */
export function placePicked(native: Relay, host: NoteHost, path: string): Promise<string> {
  return placeImage(native, host, path, false);
}

/**
 * Places a page this plugin rendered (#710): the pictures the last receive or insert kept go first,
 * and this one is kept until the next, as the host may still read it (#196).
 */
export async function placeRendered(native: Relay, host: NoteHost, path: string): Promise<string> {
  await removeKeptImages(native);
  return placeImage(native, host, path);
}

/** The received pictures kept for removal at the next receive, for the tests (#710). */
export function keptImagesForTests(): readonly string[] {
  return keptImages;
}

function refusedLine(taken: Taken | null): string {
  if (taken === null || taken.kind !== 'refuse') {
    return copy.nothingArrived;
  }
  switch (taken.reason) {
    case 'type':
      return copy.notAnImage;
    case 'size':
      return copy.tooLarge;
    case 'shape':
      return copy.refusedOffer;
  }
}

/** The line of a browser pairing's code or end (#972). */
function browserLine(arrival: Extract<Arrival, {kind: 'browser-code' | 'browser-ended'}>): string {
  if (arrival.kind === 'browser-code') {
    return copy.browserCode(arrival.code);
  }
  return arrival.paired ? copy.browserPaired : arrival.locked ? copy.browserPairLocked : copy.browserPairFailed;
}

/** A pairing's code or end stays in the Receive view, never a toast alone (#977). */
function showPairing(code: boolean, line: string): void {
  if (code) {
    showPairingCode(line);
  } else {
    endPairing(line);
  }
}

/** A receive that failed: the view holds it in ui-kit's Error or Needs state (#438). */
export type ReceiveHeld = {problem: Problem; state: HeldState};

/** The Error state of a receiver that failed; the details go to the log. */
const RECEIVE_FAILED: ReceiveHeld = {problem: {what: copy.receiveFailed}, state: 'error'};

/**
 * Receives and places each item that comes in the window, until the window ends or «Stop»; answers
 * the last item's line, or, when none landed, why. `onReady` runs once the tablet is visible, and
 * `onItem` with each item's line as it lands. A refused offer keeps the window open for the next
 * one. A closed receive took only its first item before (device round 11, #289). A failure the view
 * holds (#438) is answered instead of a line. `windowMs` null is the background receive: no window
 * end, only «Stop» or the switch turned off ends it (#289). Items the receive cannot place, with
 * no note open, wait (`pending.ts`), and the ones waiting from before are placed first.
 */
export async function receiveOne(
  native: Relay,
  host: NoteHost,
  alias: string,
  onReady: () => void = () => {},
  now: () => number = Date.now,
  windowMs: number | null = RECEIVE_WINDOW_MS,
  onItem: (line: string) => void = () => {},
): Promise<string | ReceiveHeld> {
  // Before the first file, note or network call (#163): without it every file call fails.
  const missing = await host.permissions();
  if (missing !== null) {
    return {problem: refusedProblem(missing), state: 'needs'};
  }
  const dir = await host.pluginDir();
  if (!dir.ok) {
    return RECEIVE_FAILED;
  }
  const fingerprint = await native.identity(dir.value);
  if (!fingerprint.ok) {
    return RECEIVE_FAILED;
  }
  const self = {alias, fingerprint: fingerprint.value};
  const started = await native.startReceive(
    dir.value,
    tempDir(dir.value),
    LOCALSEND_PORT,
    MULTICAST_GROUP,
    receiverInfo(self),
    announce(self),
    announceAnswer(self),
  );
  if (!started.ok) {
    return RECEIVE_FAILED;
  }
  await removeKeptImages(native);
  onReady();
  let refused: Taken | null = null;
  let last: string | null = null;
  const landed = (line: string) => {
    last = line;
    onItem(line);
  };
  /** Places a text or a picture, or keeps it for the next open note (#289). */
  const placeOrKeep = async (item: PendingItem) => {
    if (!(await host.pageSize()).ok) {
      const kept = await addPending(native, dir.value, item);
      host.log(kept ? 'receive: no note open: the item waits' : 'receive: no note open, and the item could not be kept');
      landed(kept ? copy.keptForNote : copy.noNote);
      return;
    }
    landed(item.kind === 'text' ? await placeText(native, host, dir.value, item.text) : await placeImage(native, host, item.path));
  };
  await placePending(native, host, dir.value, landed);
  /** The name each accepted note offer brought, by its session, until its file arrives (#504). */
  const noteNames = new Map<string, string>();
  const placeReceivedNote = async (path: string) => {
    const session = path.slice(path.lastIndexOf('/received-') + '/received-'.length, -'.note'.length);
    const name = noteNames.get(session);
    noteNames.delete(session);
    if (name === undefined) {
      await native.remove(path);
      landed(copy.refusedOffer);
      return;
    }
    // The page key only after the bounded page read: with no note open, a read may never answer.
    const key = (await host.pageSize()).ok ? await host.pageKey() : null;
    landed(await placeNote(native, path, name, openNotePath(key?.ok ? key.value : null)));
  };
  try {
    const deadline = windowMs === null ? Number.POSITIVE_INFINITY : now() + windowMs;
    for (let left = deadline - now(); left > 0; left = deadline - now()) {
      const next = await native.nextReceived(windowMs === null ? BACKGROUND_WAIT_MS : left);
      if (!next.ok) {
        return RECEIVE_FAILED;
      }
      const arrival = next.value;
      if (arrival === null) {
        if (windowMs === null) {
          continue;
        }
        break;
      }
      if (arrival.kind === 'stopped') {
        return last ?? copy.receiveStopped;
      }
      if (arrival.kind === 'file') {
        if (arrival.path.endsWith('.note')) {
          await placeReceivedNote(arrival.path);
        } else if (arrival.path.endsWith('.pdf')) {
          landed(await pdfToNote(native, host, arrival.path));
        } else {
          await placeOrKeep({kind: 'image', path: arrival.path});
        }
        continue;
      }
      if (arrival.kind === 'browser') {
        // Ink Pages' extension over Wi-Fi (#972): Java decrypted it and encrypts the answer.
        const answered = await handleBrowser(native, arrival.body, line => host.log(line));
        await native.answerBrowser(arrival.seq, answered.body, answered.file, answered.forget);
        continue;
      }
      if (arrival.kind === 'browser-code' || arrival.kind === 'browser-ended' || arrival.kind === 'browser-off') {
        if (arrival.kind === 'browser-off') {
          host.log('browser: the listener did not start; its port is taken');
        } else {
          showPairing(arrival.kind === 'browser-code', browserLine(arrival));
        }
        continue;
      }
      if (arrival.kind === 'offer') {
        const decision = decideOffer(arrival.body, arrival.sessionId, arrival.token);
        if (decision.taken.kind === 'editor') {
          // Ink Pages' request (#493): its reply is the answer's body, and a pull sends after it.
          const {taken} = decision;
          const handled = await handleRemote(native, {...self, identityFolder: dir.value}, dir.value, taken.message, taken.info, arrival.token, line => host.log(line));
          await native.answer(handled.status, handled.body, null, null);
          if (handled.line !== null && handled.pairing !== undefined) {
            showPairing(handled.pairing === 'code', handled.line);
          } else if (handled.line !== null) {
            onItem(handled.line);
          }
          if (handled.after !== null) {
            host.log(`remote: pull: ${await handled.after()}`);
          }
          continue;
        }
        await native.answer(
          decision.status,
          decision.body,
          decision.fileId,
          decision.extension,
        );
        if (decision.taken.kind === 'note') {
          noteNames.set(arrival.sessionId, decision.taken.name);
        }
        if (decision.taken.kind === 'text') {
          await placeOrKeep({kind: 'text', text: decision.taken.text});
          continue;
        }
        if (decision.taken.kind === 'refuse') {
          refused = decision.taken;
          // A background receive has no window end and no view, so its reason shows at once (#677);
          // a tap's window keeps its view open and shows it at the end when nothing landed.
          if (windowMs === null) {
            onItem(refusedLine(refused));
          }
        }
      }
    }
    return last ?? refusedLine(refused);
  } finally {
    await native.stopReceive();
  }
}

/**
 * Places each item that waits from a receive with no note open (#289), in arrival order, while a
 * note is open; what still cannot be placed waits on. `onItem` gets each placed item's line.
 * Answers how many were placed.
 */
export async function placePending(
  native: Relay,
  host: NoteHost,
  pluginDir: string,
  onItem: (line: string) => void = () => {},
): Promise<number> {
  const waiting = await loadPending(native, pluginDir);
  if (waiting.length === 0 || !(await host.pageSize()).ok) {
    return 0;
  }
  // Saved first, so an item is never placed twice when a place throws.
  await savePending(native, pluginDir, []);
  for (const item of waiting) {
    onItem(item.kind === 'text' ? await placeText(native, host, pluginDir, item.text) : await placeImage(native, host, item.path));
  }
  return waiting.length;
}
