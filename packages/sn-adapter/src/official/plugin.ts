import {PluginManager} from 'sn-plugin-lib';
import {attempt, fail, ok, Result, THROWN_CODE} from './result';

export const PERMISSION_INTERNET = 'plugin.permission.INTERNET';
export const PERMISSION_FILE_READ = 'plugin.permission.FILE:READ';
export const PERMISSION_FILE_WRITE = 'plugin.permission.FILE:WRITE';
/** Deleting, replacing or renaming a file in shared storage needs it (docs/supernote.md › Plugins). */
export const PERMISSION_FILE_DELETE = 'plugin.permission.FILE:DELETE';

/**
 * `hasPermission` and `requestPermission` answers that mean granted: the SDK's Java documents 1
 * and 2 (this time, always), its JS only 1; both count (sn-plugin-lib 0.2.3 source, #34).
 */
const GRANTED = new Set([1, 2]);

export function isGranted(answer: number): boolean {
  return GRANTED.has(answer);
}

/** A numeric host answer; anything else is a failure, never NaN reported as success. */
function toNumber(raw: unknown): Result<number> {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? ok(raw)
    : fail(THROWN_CODE, `expected a number, got ${String(raw)}`);
}

/** The host's answer: 0 denied, 1 allowed once, 2 always, -1 cancelled (brief section 3.6). */
export function requestPermission(
  permission: string,
  description?: string,
): Promise<Result<number>> {
  return attempt(
    () => PluginManager.requestPermission(permission, description),
    toNumber,
  );
}

export function hasPermission(permission: string): Promise<Result<boolean>> {
  return attempt(
    () => PluginManager.hasPermission(permission),
    raw => {
      const answer = toNumber(raw);
      return answer.ok ? ok(isGranted(answer.value)) : answer;
    },
  );
}

/**
 * The permissions the host refused in this run (ink-tools#866). `hasPermission` answers false for «Ask
 * Every Time» as for «Don't Allow» (`docs/supernote.md`, #593), and a plugin asks at the first use,
 * so only a request the host refused stops a module; one granted later stops nothing again.
 * shortcut: the record lives in memory, so after a plugin restart a refusal shows again only once
 * it was asked and refused again; upgrade to a record in the plugin's settings file if a device
 * round needs it.
 */
export type PermissionRefusals = {
  /** Records a `requestPermission` answer: a refusal or a failed request stops the module until one is granted. */
  noteRequest: (permission: string, answer: Result<number>) => void;
  /** Forgets every refusal; tests start clean. */
  forgetRequests: () => void;
  /** Whether `permission` lets a module run: held, or never refused in this run; throws when the host cannot say. */
  grantedOrUnasked: (permission: string, has?: typeof hasPermission) => Promise<boolean>;
};

export function permissionRefusals(): PermissionRefusals {
  const refused = new Set<string>();
  return {
    noteRequest: (permission, answer) => {
      if (answer.ok && isGranted(answer.value)) {
        refused.delete(permission);
      } else {
        refused.add(permission);
      }
    },
    forgetRequests: () => refused.clear(),
    grantedOrUnasked: async (permission, has = hasPermission) => {
      const held = await has(permission);
      if (!held.ok) {
        throw new Error(`hasPermission ${permission}: ${held.message}`);
      }
      return held.value || !refused.has(permission);
    },
  };
}

/** The private plugin directory, which needs no permission (brief section 3.6). */
/** The device's type: 0 A5, 1 A6, 2 A6X, 3 A5X, 4 A6X2 (Nomad), 5 A5X2 (Manta) (#35). */
export function getDeviceType(): Promise<Result<number>> {
  return attempt(() => PluginManager.getDeviceType(), toNumber);
}

export function getPluginDirPath(): Promise<Result<string>> {
  return attempt(
    () => PluginManager.getPluginDirPath(),
    raw =>
      typeof raw === 'string' && raw
        ? ok(raw)
        : fail(THROWN_CODE, 'getPluginDirPath returned nothing'),
  );
}

export function closePluginView(): Promise<Result<boolean>> {
  return attempt(
    () => PluginManager.closePluginView(),
    raw => ok(Boolean(raw)),
  );
}

/** Shows the plugin view, for a config click while it is closed (#68). */
export function showPluginView(): Promise<Result<boolean>> {
  return attempt(
    () => PluginManager.showPluginView(),
    raw => ok(Boolean(raw)),
  );
}
