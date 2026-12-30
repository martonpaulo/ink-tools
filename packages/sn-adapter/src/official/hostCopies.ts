/**
 * The host's picture copies (#641): each plugin read of a picture element (`getLassoElements`,
 * `getElement`) makes the host write a copy of the picture at the root of `.data/plugin/`, named
 * by the time in ms it is written. No note refers to such a copy: a saved note holds its pictures'
 * data itself, and a note still showed its picture after the copy was deleted [measured, Manta,
 * 2026-11-29, #641].
 *
 * The element's `picture.picturePath` does not name that file: it names a new ms path where no file
 * exists, and a delete of it answered true while every copy stayed [measured, Image Editing,
 * tablet shift 33, #641]. So a plugin finds the copies its reads made by their names' time: it
 * lists the root once and removes the ms-named PNGs written since its first read, and nothing older.
 *
 * The delete needs FILE:DELETE on Allow: with «Ask Every Time» the host showed no question and the
 * call gave no answer in 20 s [measured, #641]. So nothing is deleted unless the permission is held
 * now, and a press never waits on a question it cannot show.
 */
import {FileUtils} from 'sn-plugin-lib';
import {REGISTRY} from '../registry.generated';
import {PICTURE_TYPE} from './elementValues';
import {hasPermission, PERMISSION_FILE_DELETE} from './plugin';
import {getLassoElements} from './lasso';
import {getElement} from './noteEdit';
import {attempt, ok, Result} from './result';
import {FolderEntry, listFolder, SHARED_ROOT} from './storage';

/** Where the host writes its copies: the root of the hidden plugin folder, never a plugin's own. */
export const HOST_COPY_FOLDER = `${SHARED_ROOT}/${REGISTRY.pluginhostFileSandbox.hiddenFolder}/`;

/** A copy's name: the ms time it was written and `.png`, nothing else (`1795941339642.png`). */
const COPY_NAME = /^(\d{10,16})\.png$/;

/** The ms time a host copy's name holds, or null when `path` is not a host copy. */
export function hostCopyTime(path: unknown): number | null {
  // A listing may answer the folder with a doubled slash (`plugin//1795….png`): one slash counts.
  const clean = typeof path === 'string' ? path.replace(/\/{2,}/g, '/') : null;
  if (clean === null || !clean.startsWith(HOST_COPY_FOLDER)) {
    return null;
  }
  const name = COPY_NAME.exec(clean.slice(HOST_COPY_FOLDER.length));
  return name ? Number(name[1]) : null;
}

/** Whether `path` is a host copy: a ms-named PNG straight in {@link HOST_COPY_FOLDER}. */
export function isHostCopy(path: unknown): path is string {
  return hostCopyTime(path) !== null;
}

/** Whether a read's answer holds a picture element, the only kind that makes a copy. */
export function holdsPicture(elements: readonly unknown[]): boolean {
  return elements.some(element => (element as {type?: unknown} | null)?.type === PICTURE_TYPE);
}

/**
 * How far before a read's start a copy's name may fall and still be that read's: the host names
 * the copy by its own clock, the same device clock, so this only absorbs the call's way in.
 */
export const HOST_COPY_SLACK_MS = 1000;

export type HostCopyDeps = {
  has: (permission: string) => Promise<Result<boolean>>;
  list: (folder: string) => Promise<Result<FolderEntry[]>>;
  remove: (path: string) => Promise<Result<boolean>>;
};

const DEVICE: HostCopyDeps = {
  has: hasPermission,
  list: listFolder,
  remove: path => attempt(() => FileUtils.deleteFile(path), raw => ok(raw === true)),
};

/** What a removal did, for the plugin's log line. */
export type HostCopyRemoval = {removed: number; of: number; kept?: string};

/**
 * The host copies named from `since` to `until` (ms, each widened by {@link HOST_COPY_SLACK_MS}),
 * oldest first: the copies the reads of that span made. Merge keeps them to put its pictures back
 * (#712).
 */
export async function listHostCopies(
  since: number,
  until: number = Number.POSITIVE_INFINITY,
  list: HostCopyDeps['list'] = DEVICE.list,
): Promise<Result<string[]>> {
  const listed = await list(HOST_COPY_FOLDER);
  if (!listed.ok) {
    return listed;
  }
  const from = since - HOST_COPY_SLACK_MS;
  const to = until + HOST_COPY_SLACK_MS;
  const timed = listed.value.flatMap(entry => {
    const time = entry.folder ? null : hostCopyTime(entry.path);
    return time !== null && time >= from && time <= to ? [{time, path: entry.path}] : [];
  });
  return ok(timed.sort((a, b) => a.time - b.time).map(each => each.path));
}

/**
 * Removes the host copies written since `since` (ms, the start of the first read that held a
 * picture), up to `until` when given, both widened as in listHostCopies, when FILE:DELETE is held
 * now; a copy outside the span and any other file are never touched. A failed list or delete is
 * counted as kept, never thrown, so the press that read goes on.
 */
export async function removeHostCopiesSince(
  since: number,
  deps: HostCopyDeps = DEVICE,
  until: number = Number.POSITIVE_INFINITY,
): Promise<HostCopyRemoval> {
  const held = await deps.has(PERMISSION_FILE_DELETE);
  if (!held.ok || !held.value) {
    return {removed: 0, of: 0, kept: 'FILE:DELETE is not on Allow'};
  }
  const listed = await listHostCopies(since, until, deps.list);
  if (!listed.ok) {
    return {removed: 0, of: 0, kept: `list failed: ${listed.message}`};
  }
  const copies = listed.value;
  let removed = 0;
  for (const path of copies) {
    const gone = await deps.remove(path);
    if (gone.ok && gone.value) {
      removed += 1;
    }
  }
  return removed === copies.length
    ? {removed, of: copies.length}
    : {removed, of: copies.length, kept: 'a delete failed'};
}

/**
 * `read` that removes the copies its own answer made (#1048): when the answer holds a picture, the
 * copies named from the read's start to now go, only while FILE:DELETE is held and never waiting on
 * a question. For a reader that does not keep the copy (Merge and Break Apart keep it, and use
 * `removeHostCopiesSince` themselves). The answer is returned unchanged; a failed removal is only
 * counted as kept, so the press that read goes on.
 */
export function droppingHostCopies<Args extends unknown[], T>(
  read: (...args: Args) => Promise<Result<T>>,
  elementsOf: (value: T) => readonly unknown[],
  deps: HostCopyDeps = DEVICE,
  now: () => number = Date.now,
): (...args: Args) => Promise<Result<T>> {
  return async (...args: Args) => {
    const started = now();
    const answer = await read(...args);
    if (answer.ok && holdsPicture(elementsOf(answer.value))) {
      await removeHostCopiesSince(started, deps, now());
    }
    return answer;
  };
}

/** `getLassoElements` that removes the picture copies its read made. */
export const getLassoElementsDropping = droppingHostCopies(getLassoElements, elements => elements);

/** `getElement` that removes the picture copy its read made. */
export const getElementDropping = droppingHostCopies(getElement, element => [element]);
