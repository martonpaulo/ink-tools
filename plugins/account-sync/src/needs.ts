/**
 * What each Account Sync module needs to run (#778), from ui-kit's shared checkers: the clock and
 * the internet for Calendar and To-Do, the clock for Digest, and Ink Tools Helper for To-Do, a need
 * people would not guess, so it gets a row of its own. An account is not declared here: each
 * provider's sign-in row already says Connect or Connected (#116).
 *
 * The checks run when Settings opens, as each pass starts and when the foreground watch reads a
 * change (`askNeedsCheck`), never on a timer; before each pass the scheduler also checks the
 * internet itself (`startAutoSync`'s `online`).
 */
import {checkNeeds, clockNeed, helperNeed, internetNeed, type HelperState, type Need, type NeedResult} from '@ink-tools/ui-kit';
import type {ModuleId} from '@ink-tools/sync-core/settings';
import {MODULES} from '@ink-tools/sync-core/settings';
import {copy} from './copy';

/**
 * shortcut: the clock is wrong when it reads before 2026-01-01, a date no Account Sync build
 * predates; upgrade to the build's own date if a wrong clock ever reads later than that.
 */
export const CLOCK_EARLIEST = Date.UTC(2026, 0, 1);

export type NeedsDeps = {
  online: () => Promise<boolean>;
  helper: () => Promise<HelperState>;
  now?: () => number;
};

export type ModuleNeeds = Partial<Record<ModuleId, NeedResult[]>>;

/** The Helper row's fixes: the steps only the person can do on the tablet. */
export const HELPER_FIXES = {
  install: {steps: [copy['helper.installStep']]},
  turnOn: {steps: [copy['helper.turnOnStep']]},
};

/**
 * The To-Do group's note while Ink Tools Helper is not ready (#771, #778): why the faster sync needs
 * it, then the one step for its state, install when it is missing, turn on when it is off. Null when
 * Helper is ready or was not read yet.
 */
export function helperNote(results: readonly NeedResult[] = []): string | null {
  const helper = results.find(result => result.id === 'helper');
  if (helper?.state.status !== 'missing') {
    return null;
  }
  const fix = helper.state.problem.fix;
  const step = fix && 'steps' in fix ? fix.steps[0] : undefined;
  return step ? `${copy['todo.needsHelper']} ${step}` : copy['todo.needsHelper'];
}

/** The needs of `module`, in the order its status line names a failure. */
export function moduleNeeds(module: ModuleId, {online, helper, now = Date.now}: NeedsDeps): Need[] {
  const clock = clockNeed(now, CLOCK_EARLIEST);
  switch (module) {
    case 'calendar':
      return [clock, internetNeed(online)];
    case 'todo':
      return [clock, internetNeed(online), helperNeed(helper, HELPER_FIXES)];
    case 'digest':
      return [clock];
  }
}

/** Every module's needs, checked at once; the shared reads (internet, Helper) run once each. */
export async function checkModules(deps: NeedsDeps): Promise<ModuleNeeds> {
  const once = <T,>(read: () => Promise<T>) => {
    let value: Promise<T> | null = null;
    return () => (value ??= read());
  };
  const shared = {...deps, online: once(deps.online), helper: once(deps.helper)};
  const entries = await Promise.all(MODULES.map(async module => [module, await checkNeeds(moduleNeeds(module, shared))] as const));
  return Object.fromEntries(entries);
}

const checkAsked = new Set<() => void>();

/**
 * Asks an open Settings to check the needs again (#778): `index.js` calls it when the foreground
 * watch reads a change, the third moment beside Settings opening and a pass starting. Nothing
 * runs while no Settings listens: the next opening checks anyway.
 */
export function askNeedsCheck(): void {
  checkAsked.forEach(listener => listener());
}

/** Calls `listener` on each `askNeedsCheck`; answers the stop function. */
export function onNeedsCheckAsked(listener: () => void): () => void {
  checkAsked.add(listener);
  return () => checkAsked.delete(listener);
}
