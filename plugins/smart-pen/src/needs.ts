/**
 * What each Smart Pen module needs to run (#866), from ui-kit's shared checkers (#778): Real-Time
 * Text, Smart Shapes and Table write to the note, so each needs Read Files and Modify Files. A
 * refused one is the module's status line in Settings, in the shared sentence, with where to allow it.
 *
 * `hasPermission` answers false for «Ask Every Time» as for «Don't Allow» (`docs/supernote.md`,
 * #593), and each module asks at its first use, so a permission not yet asked does not stop a
 * module: only a request the host refused in this run counts (`noteRequest`). shortcut: the record
 * lives in memory, so after a plugin restart a refused permission shows again only once a module
 * asked and was refused again; upgrade to a record in the settings file if a device round needs it.
 *
 * Gestures declares none here: «Go to Last Page» runs without the file permissions, so Gestures is
 * not stopped by them, and its own check (`modules/gestures/requirement.ts`) already says in its
 * section which tool actions need the permissions and the helper service. The service stays there,
 * so the slow ready-file read of #686 runs once.
 *
 * The checks only read, never ask, and run when Settings opens; no timer or poll.
 */
import {checkNeeds, permissionsNeed, type Need, type NeedResult} from '@ink-tools/ui-kit';
import {hasPermission, isGranted, PERMISSION_FILE_READ, PERMISSION_FILE_WRITE, type Result} from '@ink-tools/sn-adapter/official';
import type {ModuleId} from './modules';
import {MODULE_IDS} from './modules';

/** The file permissions by the names Smart Pen's other lines give them: «Allow Read Files and Modify Files». */
export const FILE_NAMES = ['Read Files', 'Modify Files'] as const;
/** Where the tablet sets a plugin's permissions (`docs/supernote.md` › Plugins). */
export const PERMISSIONS_PLACE = 'Settings › Apps › Plugins › Smart Pen';

const FILES = [PERMISSION_FILE_READ, PERMISSION_FILE_WRITE] as const;

export type NeedsDeps = {
  /**
   * False only when `permission` stops a module now; throws when the host cannot answer, so the
   * need is unknown.
   */
  granted: (permission: string) => Promise<boolean>;
};

export type ModuleNeeds = Partial<Record<ModuleId, NeedResult[]>>;

/** The needs of `module`, in the order its status line names a failure. */
export function moduleNeeds(module: ModuleId, {granted}: NeedsDeps): Need[] {
  if (module === 'gestures') {
    return [];
  }
  return [
    permissionsNeed(FILE_NAMES, async () => (await Promise.all(FILES.map(granted))).every(Boolean), PERMISSIONS_PLACE),
  ];
}

/** Every module's needs, checked at once; each permission is read once. */
export async function checkModules(deps: NeedsDeps): Promise<ModuleNeeds> {
  const reads = new Map<string, Promise<boolean>>();
  const once: NeedsDeps = {
    granted: permission => {
      let read = reads.get(permission);
      if (!read) {
        read = deps.granted(permission);
        reads.set(permission, read);
      }
      return read;
    },
  };
  const entries = await Promise.all(MODULE_IDS.map(async id => [id, await checkNeeds(moduleNeeds(id, once))] as const));
  return Object.fromEntries(entries);
}

const refused = new Set<string>();

/** Records a module's `requestPermission` answer: a refusal or a failed request stops the modules until one is granted. */
export function noteRequest(permission: string, answer: Result<number>): void {
  if (answer.ok && isGranted(answer.value)) {
    refused.delete(permission);
  } else {
    refused.add(permission);
  }
}

/** Forgets every refusal; tests start clean. */
export function forgetRequests(): void {
  refused.clear();
}

/**
 * Whether a permission stops a module: granted, or never refused in this run («Ask Every Time»,
 * which the module asks at its first use), reads as not stopping it.
 */
export async function grantedOrUnasked(permission: string, has: typeof hasPermission = hasPermission): Promise<boolean> {
  const held = await has(permission);
  if (!held.ok) {
    throw new Error(`hasPermission ${permission}: ${held.message}`);
  }
  return held.value || !refused.has(permission);
}

/** Settings' check as it opens. */
export const checkPenNeeds = (): Promise<ModuleNeeds> => checkModules({granted: permission => grantedOrUnasked(permission)});
