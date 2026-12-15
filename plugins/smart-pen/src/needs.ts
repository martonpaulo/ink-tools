/**
 * What each Smart Pen module needs to run (#866), from ui-kit's shared checkers (#778): Real-Time
 * Text, Smart Shapes and Table write to the note, so each needs Read Files and Modify Files. A
 * missing one is the module's status line in Settings, in the shared sentence.
 *
 * Gestures declares none here: «Go to Last Page» runs without the file permissions, so Gestures is
 * not stopped by them, and its own check (`modules/gestures/requirement.ts`) already says in its
 * section which tool actions need the permissions and the helper service. The service stays there,
 * so the slow ready-file read of #686 runs once.
 *
 * The checks only read (`hasPermission`), never ask, and run when Settings opens; no timer or poll.
 */
import {checkNeeds, permissionNeed, type Need, type NeedResult} from '@ink-tools/ui-kit';
import {hasPermission, PERMISSION_FILE_READ, PERMISSION_FILE_WRITE} from '@ink-tools/sn-adapter/official';
import type {ModuleId} from './modules';
import {MODULE_IDS} from './modules';

/** Each file permission by the name Smart Pen's other lines give it: «Allow Read Files and Modify Files». */
export const PERMISSION_NAMES: Readonly<Record<string, string>> = {
  [PERMISSION_FILE_READ]: 'Read Files',
  [PERMISSION_FILE_WRITE]: 'Modify Files',
};

const FILES = [PERMISSION_FILE_READ, PERMISSION_FILE_WRITE] as const;

export type NeedsDeps = {
  /** Whether the host grants `permission`; throws when the host cannot answer, so the need is unknown. */
  granted: (permission: string) => Promise<boolean>;
};

export type ModuleNeeds = Partial<Record<ModuleId, NeedResult[]>>;

/** The needs of `module`, in the order its status line names a failure. */
export function moduleNeeds(module: ModuleId, {granted}: NeedsDeps): Need[] {
  if (module === 'gestures') {
    return [];
  }
  return FILES.map(permission => permissionNeed(PERMISSION_NAMES[permission], () => granted(permission)));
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

/** The tablet's answer: a failed `hasPermission` throws, so the need reads unknown, never missing. */
export const DEVICE_NEEDS: NeedsDeps = {
  granted: async permission => {
    const held = await hasPermission(permission);
    if (!held.ok) {
      throw new Error(`hasPermission ${permission}: ${held.message}`);
    }
    return held.value;
  },
};

/** Settings' check as it opens. */
export const checkPenNeeds = (): Promise<ModuleNeeds> => checkModules(DEVICE_NEEDS);
