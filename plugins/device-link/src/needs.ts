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
 * run counts (`noteRequest`). sn-adapter's `permissionRefusals` keeps the record (and its shortcut).
 *
 * The checks only read, never ask, and run when Settings opens; no timer or poll.
 */
import {checkNeeds, permissionsNeed, type Need, type NeedResult} from '@ink-tools/ui-kit';
import {permissionRefusals, PERMISSION_FILE_READ, PERMISSION_FILE_WRITE, PERMISSION_INTERNET} from '@ink-tools/sn-adapter/official';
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

/** The refusals this run met, which each request records (`noteRequest`). */
export const {noteRequest, forgetRequests, grantedOrUnasked} = permissionRefusals();

/** Settings' check as it opens. */
export const checkLinkNeeds = (): Promise<NeedResult[]> => checkReceiveNeeds({granted: permission => grantedOrUnasked(permission)});
