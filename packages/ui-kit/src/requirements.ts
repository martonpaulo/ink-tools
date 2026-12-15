/**
 * What a module needs to run, from one shared set of checkers (#778): each module declares its
 * needs, and the plugin runs them when Settings opens, before each sync and on a system change it
 * already hears. Nothing here starts a timer or a poll.
 *
 * A need is `known` when people already know it (internet, free space, the clock, the tablet's
 * own apps): it shows only when it fails, as the module's status line. It is `hidden` when people
 * would not guess it (Ink Tools Helper): the module page gives it its own row, with its action and
 * its ready state. Each checker reads the platform through the function it is given, so a test
 * passes a fake, and returns our own `Problem`, never a device shape.
 */
import type {Fix, Problem} from './problem';
import {NEEDS_COPY, notRunningLine} from './requirementsCopy';

export type NeedKind = 'known' | 'hidden';

/**
 * `unknown` when the check itself could not run (no module in this build, a refused read): never
 * ready, and never a failure the status line states, since the module may well run.
 */
export type NeedState = {status: 'ready'} | {status: 'missing'; problem: Problem} | {status: 'unknown'; reason: string};

export type Need = {
  /** Stable, for the log and Copy Diagnostics: `internet`, `app:todo`. */
  id: string;
  kind: NeedKind;
  check: () => Promise<NeedState>;
};

export type NeedResult = {id: string; kind: NeedKind; state: NeedState};

const READY: NeedState = {status: 'ready'};
const missing = (what: string, reason?: string, fix?: Fix): NeedState => ({
  status: 'missing',
  problem: {what, ...(reason ? {reason} : {}), ...(fix ? {fix} : {})},
});

/** The internet, read through the plugin's network adapter. */
export function internetNeed(online: () => Promise<boolean>): Need {
  return {
    id: 'internet',
    kind: 'known',
    check: async () => ((await online()) ? READY : missing(NEEDS_COPY.noInternet, NEEDS_COPY.internetReason)),
  };
}

/** An account the module syncs with, connected in Settings. */
export function accountNeed(account: string, connected: () => Promise<boolean>, fix?: Fix): Need {
  return {
    id: `account:${account}`,
    kind: 'known',
    check: async () =>
      (await connected()) ? READY : missing(NEEDS_COPY.accountMissing(account), NEEDS_COPY.accountReason(account), fix),
  };
}

/** Numeric parts of a version, «1.10.2» after «1.9»; a part that is not a number counts as 0. */
function versionAtLeast(version: string, needed: string): boolean {
  const parts = (text: string) => text.split(/[.-]/).map(part => Number.parseInt(part, 10) || 0);
  const have = parts(version);
  const want = parts(needed);
  for (let index = 0; index < Math.max(have.length, want.length); index++) {
    const a = have[index] ?? 0;
    const b = want[index] ?? 0;
    if (a !== b) {
      return a > b;
    }
  }
  return true;
}

/** An app installed on the tablet, at `minVersion` or newer when given; `version` is null when it is not installed. */
export function appNeed(
  app: string,
  version: () => Promise<string | null>,
  options: {kind?: NeedKind; minVersion?: string; fix?: Fix} = {},
): Need {
  const {kind = 'known', minVersion, fix} = options;
  return {
    id: `app:${app}`,
    kind,
    check: async () => {
      const installed = await version();
      if (installed === null) {
        return missing(NEEDS_COPY.appMissing(app), undefined, fix);
      }
      return minVersion && !versionAtLeast(installed, minVersion) ? missing(NEEDS_COPY.appOld(app, minVersion), undefined, fix) : READY;
    },
  };
}

/** A permission the plugin holds, named as the tablet's Settings names it. */
export function permissionNeed(permission: string, granted: () => Promise<boolean>, fix?: Fix): Need {
  return {
    id: `permission:${permission}`,
    kind: 'known',
    check: async () => ((await granted()) ? READY : missing(NEEDS_COPY.permissionMissing(permission), undefined, fix)),
  };
}

/**
 * Permissions a module needs together (#866), one line naming them all and `where` the tablet sets
 * them: «allow Read Files and Modify Files in Settings › Apps › Plugins › Smart Pen».
 */
export function permissionsNeed(names: readonly string[], granted: () => Promise<boolean>, where: string, fix?: Fix): Need {
  return {
    id: `permissions:${names.join('+')}`,
    kind: 'known',
    check: async () => ((await granted()) ? READY : missing(NEEDS_COPY.permissionsMissing(names, where), undefined, fix)),
  };
}

const MEGABYTE = 1024 * 1024;

/** Free space on the tablet, at least `minBytes`. */
export function freeSpaceNeed(free: () => Promise<number>, minBytes: number): Need {
  return {
    id: 'free-space',
    kind: 'known',
    check: async () =>
      (await free()) >= minBytes ? READY : missing(NEEDS_COPY.lowSpace, NEEDS_COPY.lowSpaceReason(`${Math.ceil(minBytes / MEGABYTE)} MB`)),
  };
}

/** The tablet's clock: a time before `earliest` (the build's date) is a clock that was never set. */
export function clockNeed(now: () => number, earliest: number): Need {
  return {
    id: 'clock',
    kind: 'known',
    check: async () => (now() >= earliest ? READY : missing(NEEDS_COPY.clockWrong, NEEDS_COPY.clockReason)),
  };
}

/** The tablet app a module writes to still passes its device check (the probe's verdict). */
export function deviceCheckNeed(app: string, passes: () => Promise<boolean>, reason?: string): Need {
  return {
    id: `device:${app}`,
    kind: 'known',
    check: async () => ((await passes()) ? READY : missing(NEEDS_COPY.deviceCheckFailed(app), reason)),
  };
}

/** Ink Tools Helper's three states: not installed, installed with its service or storage off, ready. */
export type HelperState = 'missing' | 'off' | 'ready';

/** Ink Tools Helper, a need people would not guess, so a row of its own with the fix for each state. */
export function helperNeed(state: () => Promise<HelperState>, fixes: {install: Fix; turnOn: Fix}, reason?: string): Need {
  return {
    id: 'helper',
    kind: 'hidden',
    check: async () => {
      const now = await state();
      if (now === 'ready') {
        return READY;
      }
      return now === 'missing'
        ? missing(NEEDS_COPY.helperMissing, reason, fixes.install)
        : missing(NEEDS_COPY.helperOff, reason, fixes.turnOn);
    },
  };
}

/**
 * Runs every need at once. A checker that throws is that need unknown with the error's reason,
 * never ready, and the others still answer.
 */
export async function checkNeeds(needs: readonly Need[]): Promise<NeedResult[]> {
  return Promise.all(
    needs.map(async ({id, kind, check}): Promise<NeedResult> => {
      try {
        return {id, kind, state: await check()};
      } catch (error) {
        const reason = error instanceof Error ? error.message.trim() : String(error ?? '').trim();
        return {id, kind, state: {status: 'unknown', reason: reason || NEEDS_COPY.checkFailed}};
      }
    }),
  );
}

/**
 * The module's status line when a known need fails: one plain sentence for the first in the
 * module's declared order, null when every known need is ready. Hidden needs have their own rows.
 */
export function knownFailureLine(results: readonly NeedResult[]): string | null {
  for (const {kind, state} of results) {
    if (kind === 'known' && state.status === 'missing') {
      return notRunningLine(state.problem.what);
    }
  }
  return null;
}

/** The hidden needs, in order, each with its state, for their rows. */
export const hiddenNeeds = (results: readonly NeedResult[]): NeedResult[] => results.filter(result => result.kind === 'hidden');
