/**
 * The one scheduler of automatic passes (#764): every edge with fake interval timers, a fake clock
 * and passes the test ends by hand.
 */
import {backoffMs, PassReason, PassResult, SchedulerPace, startScheduler, SYNC_BACKOFF} from '../src/scheduler';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const PACE: SchedulerPace = {backgroundMs: 5 * MINUTE, fastMs: 20 * SECOND};

/** Native-like interval timers on one clock: `advance` fires each due timer in time order. */
function fakeTimers() {
  let now = 0;
  let next = 1;
  const live = new Map<number, {fn: () => void; ms: number; due: number}>();
  return {
    live,
    now: () => now,
    setInterval: jest.fn((fn: () => void, ms: number) => {
      live.set(next, {fn, ms, due: now + ms});
      return next++;
    }),
    clearInterval: jest.fn((h: unknown) => {
      live.delete(h as number);
    }),
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = [...live.values()].filter(t => t.due <= end).sort((a, b) => a.due - b.due)[0];
        if (!due) {
          break;
        }
        now = due.due;
        due.due += due.ms;
        due.fn();
      }
      now = end;
    },
  };
}

const flush = async () => {
  for (let i = 0; i < 30; i++) {
    await Promise.resolve();
  }
};

/** Passes the test ends: `end(result)` ends the oldest open one. */
function passes() {
  const reasons: PassReason[] = [];
  const open: ((r: PassResult) => void)[] = [];
  let running = 0;
  let most = 0;
  return {
    reasons,
    get most() {
      return most;
    },
    run: jest.fn((reason: PassReason) => {
      reasons.push(reason);
      running += 1;
      most = Math.max(most, running);
      return new Promise<PassResult>(resolve =>
        open.push(r => {
          running -= 1;
          resolve(r);
        }),
      );
    }),
    async end(result: PassResult = 'ok') {
      open.shift()?.(result);
      await flush();
    },
    get open() {
      return open.length;
    },
  };
}

async function started(options: {pace?: () => Promise<SchedulerPace>; online?: () => Promise<boolean>} = {}) {
  const timers = fakeTimers();
  const p = passes();
  const log = jest.fn();
  const scheduler = startScheduler(
    {run: p.run, pace: options.pace ?? (async () => PACE), timers, now: timers.now, online: options.online, log},
    {backgroundMs: 5 * MINUTE, fastMs: null},
  );
  await flush();
  await p.end();
  return {timers, p, scheduler, log};
}

/** The next pass starts exactly `ms` from now: none a moment before, one at `ms`. */
async function nextPassAfter(timers: ReturnType<typeof fakeTimers>, p: ReturnType<typeof passes>, ms: number) {
  const before = p.run.mock.calls.length;
  timers.advance(ms - 1);
  expect(p.run).toHaveBeenCalledTimes(before);
  timers.advance(1);
  await flush();
  expect(p.run).toHaveBeenCalledTimes(before + 1);
}

test('the start pass, then one every 5 minutes in the background, counted from each pass end', async () => {
  const {timers, p} = await started();
  expect(p.reasons).toEqual(['start']);
  await nextPassAfter(timers, p, 5 * MINUTE);
  expect(p.reasons).toEqual(['start', 'tick']);
  timers.advance(MINUTE);
  await p.end();
  await nextPassAfter(timers, p, 5 * MINUTE);
  expect(timers.live.size).toBe(1);
});

test('without the foreground signal (no Helper), only the background pace runs', async () => {
  const {timers, p} = await started();
  for (let i = 0; i < 3; i++) {
    timers.advance(5 * MINUTE);
    await flush();
    await p.end();
  }
  expect(p.reasons).toEqual(['start', 'tick', 'tick', 'tick']);
  expect([...timers.live.values()].map(t => t.ms)).toEqual([5 * MINUTE]);
});

test('the app opening runs a pass at once, then one every 20 s; closing goes back to 5 minutes', async () => {
  const {timers, p, scheduler} = await started();
  scheduler.foreground(true);
  await flush();
  expect(p.reasons).toEqual(['start', 'foreground']);
  await p.end();
  for (let i = 0; i < 3; i++) {
    timers.advance(20 * SECOND);
    await flush();
    await p.end();
  }
  expect(p.run).toHaveBeenCalledTimes(5);
  scheduler.foreground(false);
  await flush();
  await nextPassAfter(timers, p, 5 * MINUTE);
});

test('the app closing while a pass runs leaves no fast tick after it', async () => {
  const {timers, p, scheduler} = await started();
  scheduler.foreground(true);
  await flush();
  scheduler.foreground(false);
  await flush();
  await p.end();
  timers.advance(4 * MINUTE);
  await flush();
  expect(p.reasons).toEqual(['start', 'foreground']);
  expect([...timers.live.values()].map(t => t.ms)).toEqual([5 * MINUTE]);
});

test('with no fast pace (the module off), the app opening changes nothing', async () => {
  const {timers, p, scheduler} = await started({pace: async () => ({...PACE, fastMs: null})});
  scheduler.foreground(true);
  await flush();
  timers.advance(5 * MINUTE - 1);
  expect(p.reasons).toEqual(['start']);
});

test('overlapping triggers never run two passes at once: they merge into one more after it', async () => {
  const {timers, p, scheduler} = await started();
  scheduler.request();
  await flush();
  scheduler.request();
  scheduler.foreground(true);
  await flush();
  timers.advance(5 * MINUTE);
  await flush();
  expect(p.open).toBe(1);
  await p.end();
  expect(p.reasons).toEqual(['start', 'request', 'request']);
  await p.end();
  expect(p.most).toBe(1);
  expect(timers.live.size).toBe(1);
});

test('repeated signals keep one timer', async () => {
  const {timers, scheduler, p} = await started();
  scheduler.foreground(true);
  scheduler.foreground(true);
  await flush();
  await p.end();
  scheduler.foreground(false);
  scheduler.foreground(false);
  await flush();
  expect(timers.live.size).toBe(1);
  expect(p.reasons).toEqual(['start', 'foreground']);
});

test('the backoff after errors: 1, 2, 4… up to 30 minutes', () => {
  expect([0, 1, 2, 3, 4, 5, 6, 7].map(n => backoffMs(n) / MINUTE)).toEqual([0, 1, 2, 4, 8, 16, 30, 30]);
  expect(SYNC_BACKOFF).toEqual({firstMs: MINUTE, maxMs: 30 * MINUTE});
});

test('failed passes wait longer each time, drop triggers meanwhile, and a good pass clears the wait', async () => {
  const {timers, p, scheduler} = await started();
  scheduler.foreground(true);
  await flush();
  await p.end('failed');
  // One failure: the fast pace of 20 s waits 1 minute; a trigger meanwhile is dropped.
  scheduler.request();
  await flush();
  await nextPassAfter(timers, p, MINUTE);
  expect(p.run).toHaveBeenCalledTimes(3);
  await p.end('failed');
  await nextPassAfter(timers, p, 2 * MINUTE);
  await p.end('ok');
  timers.advance(20 * SECOND);
  await flush();
  expect(p.run).toHaveBeenCalledTimes(5);
  await p.end();
  scheduler.request();
  await flush();
  expect(p.reasons[p.reasons.length - 1]).toBe('request');
});

test('a pass that throws counts as failed', async () => {
  const timers = fakeTimers();
  const run = jest.fn(async () => {
    throw new Error('the token was refused');
  });
  startScheduler({run, pace: async () => PACE, timers, now: timers.now}, PACE);
  await flush();
  const periods: number[] = [];
  for (let i = 0; i < 7; i++) {
    const [period] = [...timers.live.values()].map(t => t.ms);
    periods.push(period / MINUTE);
    timers.advance(period);
    await flush();
  }
  // The 5-minute pace until the backoff passes it: 8, 16, then 30 minutes at most.
  expect(periods).toEqual([5, 5, 5, 8, 16, 30, 30]);
  expect(run).toHaveBeenCalledTimes(8);
});

test('with no network no pass starts and the wait does not grow; a failed check runs the pass', async () => {
  let online: () => Promise<boolean> = async () => false;
  const timers = fakeTimers();
  const p = passes();
  const scheduler = startScheduler({run: p.run, pace: async () => PACE, timers, now: timers.now, online: () => online()}, PACE);
  await flush();
  scheduler.request();
  timers.advance(15 * MINUTE);
  await flush();
  expect(p.run).not.toHaveBeenCalled();
  expect([...timers.live.values()].map(t => t.ms)).toEqual([5 * MINUTE]);
  online = async () => {
    throw new Error('no answer');
  };
  timers.advance(5 * MINUTE);
  await flush();
  expect(p.reasons).toEqual(['tick']);
});

test('a request during a network check that finds none runs once with the next pass, with no extra follow-up (#810)', async () => {
  let answer: (up: boolean) => void = () => {};
  let online: () => Promise<boolean> = async () => true;
  const {timers, p, scheduler} = await started({online: () => online()});
  online = () => new Promise<boolean>(resolve => (answer = resolve));
  timers.advance(5 * MINUTE);
  await flush();
  // A tablet edit asks for a pass while the tick's network check runs; the network is down.
  scheduler.request();
  answer(false);
  await flush();
  expect(p.reasons).toEqual(['start']);
  // The network returns: the next tick's pass covers the edit, and no follow-up pass comes after it.
  online = async () => true;
  timers.advance(5 * MINUTE);
  await flush();
  await p.end();
  expect(p.reasons).toEqual(['start', 'tick']);
});

test('a Settings change applies at once; a pace that does not read keeps the one before', async () => {
  let pace: () => Promise<SchedulerPace> = async () => PACE;
  const {timers, p, scheduler, log} = await started({pace: () => pace()});
  pace = async () => ({backgroundMs: 2 * MINUTE, fastMs: 10 * SECOND});
  scheduler.paceChanged();
  await flush();
  timers.advance(2 * MINUTE);
  await flush();
  expect(p.run).toHaveBeenCalledTimes(2);
  await p.end();
  pace = async () => {
    throw new Error('the saved settings are unreadable');
  };
  scheduler.paceChanged();
  await flush();
  expect([...timers.live.values()].map(t => t.ms)).toEqual([2 * MINUTE]);
  expect(log).toHaveBeenCalledWith(expect.stringContaining('unreadable'));
});

test('a host restart begins again: the start pass, the saved pace, no backoff', async () => {
  const first = await started();
  await first.timers.advance(5 * MINUTE);
  await flush();
  await first.p.end('failed');
  first.scheduler.stop();
  expect(first.timers.live.size).toBe(0);
  first.scheduler.request();
  await flush();
  expect(first.p.run).toHaveBeenCalledTimes(2);
  const second = await started();
  expect(second.p.reasons).toEqual(['start']);
  expect([...second.timers.live.values()].map(t => t.ms)).toEqual([5 * MINUTE]);
});
