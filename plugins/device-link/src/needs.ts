/**
 * What «Receive in the Background» needs to run (#866), from ui-kit's shared checkers (#778): the
 * Network, File read and File write permissions, without which `receiveOne` stops before its first
 * call. A background receive has no view to show its Needs state in, so a refused one is the
 * switch's status line in Settings, in the shared sentence, with where to allow it. File delete is
 * left out: a refused one stops nothing (#593). The capabilities' `requires` list stays its own:
 * those are steps on the Mac and the tablet that no shared checker reads.
 *
 * `hasPermission` answers false for «Ask Every Time» as for «Don't Allow» (`docs/supernote.md`,
 * #593), and `ensurePermissions` asks at the first use, so only a request the host refused in this
 * run counts (`noteRequest`). shortcut: the record lives in memory, so after a plugin restart a
 * refused permission shows again only once it was asked and refused again; upgrade to a record in
 * the settings file if a device round needs it.
 *
 * The checks only read, never ask, and run when Settings opens; no timer or poll.
 */
import {checkNeeds, permissionsNeed, type Need, type NeedResult} from '@ink-tools/ui-kit';
import {
  hasPermission,
  isGranted,
  PERMISSION_FILE_READ,
  PERMISSION_FILE_WRITE,
  PERMISSION_INTERNET,
  type Result,
} from '@ink-tools/sn-adapter/official';
import {copy} from './copy';

/** The permissions a background receive cannot run without, in the order `ensurePermissions` asks them. */
export const RECEIVE_NEEDS = [PERMISSION_INTERNET, PERMISSION_FILE_READ, PERMISSION_FILE_WRITE] as const;

export type NeedsDeps = {
  /** False only when `permission` stops the receive now; throws when the host cannot answer, so the need is unknown. */
  granted: (permission: string) => Promise<boolean>;
};

/** The background receive's needs, one per permission, so the status line names the one refused. */
export function receiveNeeds({granted}: NeedsDeps): Need[] {
  return RECEIVE_NEEDS.map(permission =>
    permissionsNeed([copy.permissionNames[permission] ?? permission], () => granted(permission), copy['needs.place']),
  );
}

export const checkReceiveNeeds = (deps: NeedsDeps): Promise<NeedResult[]> => checkNeeds(receiveNeeds(deps));

const refused = new Set<string>();

/** Records a `requestPermission` answer: a refusal or a failed request stops the receive until one is granted. */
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

/** Whether a permission stops the receive: granted, or never refused in this run, reads as not stopping it. */
export async function grantedOrUnasked(permission: string, has: typeof hasPermission = hasPermission): Promise<boolean> {
  const held = await has(permission);
  if (!held.ok) {
    throw new Error(`hasPermission ${permission}: ${held.message}`);
  }
  return held.value || !refused.has(permission);
}

/** Settings' check as it opens. */
export const checkLinkNeeds = (): Promise<NeedResult[]> => checkReceiveNeeds({granted: permission => grantedOrUnasked(permission)});
