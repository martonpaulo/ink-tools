/**
 * The one scheduler of automatic sync passes, for every module and every plugin (#764, the
 * 2026-12-09 sync architecture in `docs/decisions.md`). It decides when a pass runs; the plugin
 * passes in what a pass is, its pace, its timers and the network check, so it holds no device or
 * service code and no interval of its own.
 *
 * - The pace: one pass every `backgroundMs`, and every `fastMs` while `foreground(true)`, such as
 *   while the tablet's To-Do app is open; a null `fastMs` turns the fast pace off, such as a module
 *   that is off.
 * - A trigger: `request`, such as a tablet edit, and `foreground(true)` start a pass at once.
 * - One pass at a time: a trigger while a pass runs is merged into one more pass after it; a tick
 *   while a pass runs is dropped, so a pass longer than the pace never runs back to back.
 * - The wait restarts when each pass ends, so the pace is the time between passes.
 * - After a failed pass, the next one waits at least `backoffMs(failures)`: 1, 2, 4… up to 30
 *   minutes. A trigger during that wait is dropped, the tick runs the pass, and a pass that ends
 *   `ok` clears it.
 * - With no network, no pass starts and the backoff does not grow; a network check that fails
 *   counts as online, so the pass runs and says why it failed.
 *
 * Its state lives in memory: a restart begins again with the `start` pass, the saved pace and no
 * backoff.
 */

const MINUTE = 60_000;

/** The wait after failed passes (owner, 2026-12-09, #764): the one owner of these values. */
export const SYNC_BACKOFF = {firstMs: MINUTE, maxMs: 30 * MINUTE} as const;

/** The wait after `failures` failed passes in a row; 0 after none. */
export function backoffMs(failures: number, backoff: {firstMs: number; maxMs: number} = SYNC_BACKOFF): number {
  return failures <= 0 ? 0 : Math.min(backoff.firstMs * 2 ** (failures - 1), backoff.maxMs);
}

/** Interval timers, such as sn-adapter's `nativeTimers`, which tick with no view open (#283). */
export interface SchedulerTimers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

/** How often passes run: always in the background, and fast while `foreground(true)`, if set. */
export interface SchedulerPace {
  backgroundMs: number;
  /** Null: no fast pace, so `foreground(true)` changes nothing. */
  fastMs: number | null;
}

/** Why a pass runs: the first at start, a timer tick, a `request`, or `foreground(true)`. */
export type PassReason = 'start' | 'tick' | 'request' | 'foreground';

export type PassResult = 'ok' | 'failed';

export interface SchedulerPorts {
  /** One pass; a throw counts as `failed`. */
  run(reason: PassReason): Promise<PassResult>;
  /** The pace from the saved settings; a throw keeps the pace known before. */
  pace(): Promise<SchedulerPace>;
  timers: SchedulerTimers;
  now(): number;
  /** Whether the network is up; absent, it always is. */
  online?(): Promise<boolean>;
  log?(line: string): void;
}

export interface SyncScheduler {
  /** A pass at once, such as after a tablet edit; merged with one that runs. */
  request(): void;
  /** The app that sets the fast pace came to the front (`true`) or left it (`false`). */
  foreground(fast: boolean): void;
  /** The settings changed: read the pace again, and re-arm the timer at once if it changed. */
  paceChanged(): void;
  stop(): void;
}

/** Starts the scheduler: the `start` pass now, then the pace `initial` until `pace()` answers. */
export function startScheduler(ports: SchedulerPorts, initial: SchedulerPace): SyncScheduler {
  const {timers, now, log = () => {}} = ports;
  let pace = initial;
  let fast = false;
  let failures = 0;
  let blockedUntil = 0;
  let running = false;
  let again = false;
  let stopped = false;
  let handle: unknown;
  let armedMs = 0;

  const paceMs = () => (fast && pace.fastMs !== null ? pace.fastMs : pace.backgroundMs);
  const periodMs = () => Math.max(paceMs(), backoffMs(failures));

  /** Sets the one timer to the period; `restart` begins the wait again even when it is unchanged. */
  function arm(restart: boolean) {
    const ms = periodMs();
    if (stopped || (!restart && handle !== undefined && ms === armedMs)) {
      return;
    }
    if (handle !== undefined) {
      timers.clearInterval(handle);
    }
    armedMs = ms;
    handle = timers.setInterval(() => {
      attempt('tick');
    }, ms);
  }

  function readPace(): Promise<void> {
    return ports.pace().then(
      next => {
        pace = next;
      },
      error => log(`scheduler: the pace did not read, kept: ${error instanceof Error ? error.message : String(error)}`),
    );
  }

  async function isOnline(): Promise<boolean> {
    if (!ports.online) {
      return true;
    }
    try {
      return await ports.online();
    } catch (error) {
      log(`scheduler: the network check failed, the pass runs: ${error instanceof Error ? error.message : String(error)}`);
      return true;
    }
  }

  async function attempt(reason: PassReason): Promise<void> {
    if (stopped) {
      return;
    }
    if (running) {
      // A tick while a pass runs is dropped; a trigger gets one more pass after it.
      again = again || reason === 'request' || reason === 'foreground';
      return;
    }
    if ((reason === 'request' || reason === 'foreground') && now() < blockedUntil) {
      log(`scheduler: ${reason} dropped: waiting after ${failures} failed passes`);
      return;
    }
    running = true;
    try {
      if (!(await isOnline())) {
        log(`scheduler: ${reason} skipped: no network`);
        return;
      }
      // This pass covers every trigger so far; one during the network check that found no network
      // stays queued for the next pass, which then runs no extra follow-up (#810).
      again = false;
      let result: PassResult;
      try {
        result = await ports.run(reason);
      } catch (error) {
        log(`scheduler: the pass threw: ${error instanceof Error ? error.message : String(error)}`);
        result = 'failed';
      }
      failures = result === 'ok' ? 0 : failures + 1;
      blockedUntil = failures ? now() + backoffMs(failures) : 0;
      if (failures) {
        log(`scheduler: ${failures} failed passes in a row: the next waits ${backoffMs(failures) / 1000} s`);
      }
      await readPace();
      arm(true);
    } finally {
      running = false;
    }
    if (again && !stopped) {
      attempt('request');
    }
  }

  attempt('start');
  arm(false);
  readPace().then(() => arm(false));

  return {
    request() {
      attempt('request');
    },
    foreground(next) {
      if (stopped || next === fast) {
        return;
      }
      fast = next;
      // The pace is read first, so a module turned on since the last read gets its pass.
      readPace().then(() => {
        if (stopped || fast !== next) {
          return;
        }
        if (fast && pace.fastMs !== null) {
          attempt('foreground');
        }
        arm(false);
      });
    },
    paceChanged() {
      readPace().then(() => arm(false));
    },
    stop() {
      stopped = true;
      if (handle !== undefined) {
        timers.clearInterval(handle);
      }
      handle = undefined;
    },
  };
}
