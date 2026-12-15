/**
 * What each Lasso Actions module needs to run (#866), from ui-kit's shared checkers (#778): Image
 * Editing keeps each picture's states in shared storage, so it needs Read Files and Modify Files
 * (`IMAGE_FILES`). A refused one is the module's status line in Settings,
 * in the shared sentence, with where to allow it. File delete is left out: it only removes the
 * preview and old states, and a press runs without it.
 *
 * Lookup's Dictionaries and pictures need the internet and free space only to download a pack,
 * which pack-store checks at that moment and shows as ui-kit's Needs (`packs.ts`); Lookup runs
 * offline on the packs it holds, so a status line saying it is not running would be false.
 * Headings and Merge declare none here: each asks for what it needs at its own press.
 *
 * `hasPermission` answers false for «Ask Every Time» as for «Don't Allow» (`docs/supernote.md`,
 * #593), and Image Editing asks at its first press, so only a request the host refused in this run
 * counts (`noteRequest`). sn-adapter's `permissionRefusals` keeps the record (and its shortcut).
 *
 * The checks only read, never ask, and run when Settings opens; no timer or poll.
 */
import {checkNeeds, permissionsNeed, type Need, type NeedResult} from '@ink-tools/ui-kit';
import {permissionRefusals, PERMISSION_FILE_READ, PERMISSION_FILE_WRITE} from '@ink-tools/sn-adapter/official';
import {copy} from './copy';
import {MODULE_IDS, type ModuleId} from './moduleIds';

/** The file permissions by the names the tablet's Settings gives them. */
export const FILE_NAMES = ['Read Files', 'Modify Files'] as const;

/** The permissions an Image Editing press needs, as `PRESS_NEEDS` (a test checks both match); not imported, as press.ts reads this file. */
export const IMAGE_FILES = [PERMISSION_FILE_READ, PERMISSION_FILE_WRITE] as const;

export type NeedsDeps = {
  /** False only when `permission` stops a module now; throws when the host cannot answer, so the need is unknown. */
  granted: (permission: string) => Promise<boolean>;
};

export type ModuleNeeds = Partial<Record<ModuleId, NeedResult[]>>;

/** The needs of `module`, in the order its status line names a failure. */
export function moduleNeeds(module: ModuleId, {granted}: NeedsDeps): Need[] {
  if (module !== 'imageEditing') {
    return [];
  }
  return [permissionsNeed(FILE_NAMES, async () => (await Promise.all(IMAGE_FILES.map(granted))).every(Boolean), copy['needs.place'])];
}

/** Every module's needs, checked at once. */
export async function checkModules(deps: NeedsDeps): Promise<ModuleNeeds> {
  const entries = await Promise.all(MODULE_IDS.map(async id => [id, await checkNeeds(moduleNeeds(id, deps))] as const));
  return Object.fromEntries(entries);
}

/** The refusals this run met, which each request records (`noteRequest`). */
export const {noteRequest, forgetRequests, grantedOrUnasked} = permissionRefusals();

/** Settings' check as it opens. */
export const checkLassoNeeds = (): Promise<ModuleNeeds> => checkModules({granted: permission => grantedOrUnasked(permission)});
