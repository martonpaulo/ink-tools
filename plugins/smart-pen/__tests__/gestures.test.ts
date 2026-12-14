/** Smart Pen's Gestures (#270): finger taps from the motion listener, the palm guard, the requirement and the request file. */
import {createDetector, FINGER, TIMING, type Touch} from '../src/modules/gestures/detect';
import {
  checkGestures,
  describeCheck,
  gestureRequirements,
  knownOrCheck,
  READY_FILE,
  type GestureCheck,
} from '../src/modules/gestures/requirement';
import {createGestures, type GesturesHost} from '../src/modules/gestures/run';
import {
  DEFAULT_SETTINGS,
  setSettings,
  type Gesture,
} from '../src/modules/gestures/settings';

const PEN = 2;
const DOWN = 0;
const UP = 1;
const MOVE = 2;
const POINTER_DOWN = 5;

/** A fake clock: timers run when `advance` passes their time. */
function fakeTimers() {
  let now = 0;
  let next = 1;
  const due = new Map<number, {at: number; run: () => void}>();
  return {
    timers: {
      set: (run: () => void, ms: number) => {
        const id = next++;
        due.set(id, {at: now + ms, run});
        return id;
      },
      clear: (timer: unknown) => {
        due.delete(timer as number);
      },
    },
    advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...due]) {
        if (timer.at <= now) {
          due.delete(id);
          timer.run();
        }
      }
    },
  };
}

function harness() {
  const clock = fakeTimers();
  const seen: Gesture[] = [];
  const detector = createDetector(gesture => seen.push(gesture), clock.timers);
  let t = 10_000;
  const send = (action: number, toolType = FINGER, x = 500, y = 500, extra: Partial<Touch> = {}) =>
    detector.motion({action, x, y, toolType, eventTime: t, ...extra});
  /** One finger tap at (x, y), then `pause` ms of nothing. */
  const tap = (pause = 100, x = 500, y = 500) => {
    send(DOWN, FINGER, x, y);
    t += 60;
    clock.advance(60);
    send(UP, FINGER, x, y);
    t += pause;
    clock.advance(pause);
  };
  const wait = (ms: number) => {
    t += ms;
    clock.advance(ms);
  };
  return {seen, send, tap, wait, advanceTime: (ms: number) => (t += ms)};
}

test('a double tap acts once the gap passed with no third tap', () => {
  const h = harness();
  h.tap();
  h.tap();
  expect(h.seen).toEqual([]);
  h.wait(TIMING.gapMs);
  expect(h.seen).toEqual(['doubleTap']);
});

test('a triple tap acts at its third lift and is never also a double tap', () => {
  const h = harness();
  h.tap();
  h.tap();
  h.tap(0);
  expect(h.seen).toEqual(['tripleTap']);
  h.wait(1000);
  expect(h.seen).toEqual(['tripleTap']);
});

test('a single tap and two taps too far apart in time do nothing', () => {
  const h = harness();
  h.tap(TIMING.gapMs + 50);
  h.tap(TIMING.gapMs + 50);
  h.wait(1000);
  expect(h.seen).toEqual([]);
});

test('two and three fingers make their own taps', () => {
  const h = harness();
  h.send(DOWN);
  h.send(POINTER_DOWN + 256);
  h.advanceTime(80);
  h.send(UP);
  h.send(DOWN);
  h.send(POINTER_DOWN + 256);
  h.send(POINTER_DOWN + 2 * 256);
  h.advanceTime(80);
  h.send(UP);
  expect(h.seen).toEqual(['twoFingerTap', 'threeFingerTap']);
});

test('a pen stroke never makes a gesture', () => {
  const h = harness();
  for (let i = 0; i < 3; i++) {
    h.send(DOWN, PEN);
    h.advanceTime(50);
    h.send(UP, PEN);
    h.advanceTime(100);
  }
  h.wait(1000);
  expect(h.seen).toEqual([]);
});

test('a palm touch while writing is ignored (palm guard)', () => {
  const h = harness();
  h.send(DOWN, PEN);
  h.send(MOVE, PEN, 520, 510);
  // The palm lands while the pen writes, and lifts in tap time, twice.
  h.tap(50);
  h.send(MOVE, PEN, 540, 520);
  h.tap(50);
  h.send(UP, PEN);
  h.wait(1000);
  expect(h.seen).toEqual([]);
  // Once the guard passed, a double tap acts again.
  h.tap();
  h.tap();
  h.wait(TIMING.gapMs);
  expect(h.seen).toEqual(['doubleTap']);
});

test('a page swipe triggers nothing and drops the taps before it', () => {
  const h = harness();
  h.tap();
  h.send(DOWN, FINGER, 900, 1200);
  h.advanceTime(40);
  h.send(MOVE, FINGER, 600, 1200);
  h.advanceTime(40);
  h.send(UP, FINGER, 300, 1200);
  h.wait(1000);
  expect(h.seen).toEqual([]);
});

test('a long press is no tap', () => {
  const h = harness();
  h.send(DOWN);
  h.advanceTime(TIMING.tapMaxMs + 1);
  h.send(UP);
  h.tap();
  h.wait(1000);
  expect(h.seen).toEqual([]);
});

const READY = `/shared/${READY_FILE}`;
const PERMISSIONS = ['plugin.permission.FILE:READ', 'plugin.permission.FILE:WRITE'];
const requirements = gestureRequirements('/shared', PERMISSIONS);

test('the requirement is data: the file permissions and the service by its ready file', () => {
  expect(requirements).toEqual([
    {kind: 'permission', permission: PERMISSIONS[0]},
    {kind: 'permission', permission: PERMISSIONS[1]},
    {kind: 'service', readyFile: READY},
  ]);
});

test('a missing service makes Gestures unavailable, with no step the shipped build cannot take (#270)', async () => {
  const check = await checkGestures(requirements, {
    has: async () => ({ok: true, value: true}),
    read: async () => ({ok: true, value: null}),
  });
  expect(check).toEqual({kind: 'unmet', missing: [requirements[2]]});
  expect(describeCheck(check).steps).toEqual([]);
});

test('each host call of the check is logged with its time (#686)', async () => {
  let clock = 0;
  const lines: string[] = [];
  await checkGestures(requirements, {
    has: async () => {
      clock += 40;
      return {ok: true, value: true};
    },
    read: async () => {
      clock += 8800;
      return {ok: true, value: null};
    },
    now: () => clock,
    log: line => lines.push(line),
  });
  expect(lines).toEqual([
    'hasPermission plugin.permission.FILE:READ took 40 ms',
    'hasPermission plugin.permission.FILE:WRITE took 40 ms',
    `read ${requirements[2].kind === 'service' ? requirements[2].readyFile : ''} took 8800 ms`,
  ]);
});

test('Settings use the check Gestures made at start, and check only when none was made (#686)', async () => {
  const check = jest.fn(async (): Promise<GestureCheck> => ({kind: 'met'}));
  const known: GestureCheck = {kind: 'unmet', missing: [requirements[2]]};
  expect(await knownOrCheck(known, check)).toBe(known);
  expect(check).not.toHaveBeenCalled();
  expect(await knownOrCheck(null, check)).toEqual({kind: 'met'});
  expect(check).toHaveBeenCalledTimes(1);
});

test('a check the host cannot answer is failed, never met', async () => {
  const check = await checkGestures(requirements, {
    has: async () => ({ok: false, message: 'no answer'}),
    read: async () => ({ok: true, value: '{}'}),
  });
  expect(check.kind).toBe('failed');
});

type Pages = {count: Answer<number>; current: Answer<number>; jump?: Answer<boolean>};
type Answer<T> = {ok: true; value: T} | {ok: false; message: string};

function fakeHost(ready: boolean, pages: Pages = {count: {ok: true, value: 5}, current: {ok: true, value: 0}}) {
  const clock = fakeTimers();
  const writes: {path: string; text: string}[] = [];
  const jumps: number[] = [];
  const failures: string[] = [];
  const logs: string[] = [];
  let listener: ((touch: Touch) => void) | null = null;
  const host: GesturesHost = {
    has: async () => ({ok: true, value: true}),
    read: async () => ({ok: true, value: ready ? '{}' : null}),
    write: async (path, text) => {
      writes.push({path, text});
      return {ok: true, value: null};
    },
    onMotion: next => {
      listener = next;
      return {ok: true, value: () => (listener = null)};
    },
    pageCount: async () => pages.count,
    currentPage: async () => pages.current,
    jumpToPage: async page => {
      jumps.push(page);
      return pages.jump ?? {ok: true, value: true};
    },
    fail: problem => failures.push(problem.what),
    requirements,
    requestPath: '/shared/tool-request.json',
    timers: clock.timers,
    now: () => 1234,
    log: line => logs.push(line),
  };
  const touch = (action: number, eventTime: number) =>
    listener?.({action, x: 10, y: 10, toolType: FINGER, eventTime});
  /** One finger double tap, then the gap that ends it, and the promises it started. */
  const doubleTap = async () => {
    touch(DOWN, 1000);
    touch(UP, 1050);
    touch(DOWN, 1100);
    touch(UP, 1150);
    clock.advance(TIMING.gapMs);
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  };
  return {host, writes, jumps, failures, logs, clock, touch, doubleTap, get listening() {
    return listener !== null;
  }};
}

test('with the service there, a double tap writes the request for pen 1', async () => {
  setSettings(DEFAULT_SETTINGS);
  const fake = fakeHost(true);
  const gestures = createGestures(fake.host);
  expect((await gestures.start()).kind).toBe('met');
  fake.touch(DOWN, 1000);
  fake.touch(UP, 1050);
  fake.clock.advance(100);
  fake.touch(DOWN, 1150);
  fake.touch(UP, 1200);
  fake.clock.advance(TIMING.gapMs);
  await Promise.resolve();
  expect(fake.writes).toHaveLength(1);
  expect(fake.writes[0].path).toBe('/shared/tool-request.json');
  expect(JSON.parse(fake.writes[0].text)).toEqual({
    id: '1234-1',
    at: 1234,
    gesture: 'doubleTap',
    action: 'pen1',
    button: 'pen_1',
  });
  gestures.stop();
  expect(fake.listening).toBe(false);
});

test('without the service, a tool gesture writes no request (#270, #862)', async () => {
  setSettings(DEFAULT_SETTINGS);
  const fake = fakeHost(false);
  const gestures = createGestures(fake.host);
  expect((await gestures.start()).kind).toBe('unmet');
  await fake.doubleTap();
  expect(fake.writes).toEqual([]);
  expect(fake.jumps).toEqual([]);
  gestures.stop();
});

test('Go to last page jumps to the last page, from 0, with no service (#862)', async () => {
  setSettings({...DEFAULT_SETTINGS, doubleTap: 'lastPage'});
  const fake = fakeHost(false);
  const gestures = createGestures(fake.host);
  expect((await gestures.start()).kind).toBe('unmet');
  await fake.doubleTap();
  expect(fake.jumps).toEqual([4]);
  expect(fake.writes).toEqual([]);
  expect(fake.failures).toEqual([]);
  expect(fake.logs).toContain('doubleTap: lastPage: page 5 of 5');
  gestures.stop();
  setSettings(DEFAULT_SETTINGS);
});

test('Go to last page on the last page stays there, with no jump and no error (#862)', async () => {
  setSettings({...DEFAULT_SETTINGS, doubleTap: 'lastPage'});
  const fake = fakeHost(true, {count: {ok: true, value: 3}, current: {ok: true, value: 2}});
  const gestures = createGestures(fake.host);
  await gestures.start();
  await fake.doubleTap();
  expect(fake.jumps).toEqual([]);
  expect(fake.failures).toEqual([]);
  expect(fake.logs).toContain('doubleTap: lastPage: already on the last page (3)');
  gestures.stop();
  setSettings(DEFAULT_SETTINGS);
});

test.each<[string, Pages, string]>([
  ['a failed page read', {count: {ok: false, message: '904 no note'}, current: {ok: true, value: 0}}, 'page count: 904 no note'],
  ['a page count of 0', {count: {ok: true, value: 0}, current: {ok: true, value: 0}}, 'page count: 0'],
  ['a failed current page', {count: {ok: true, value: 3}, current: {ok: false, message: 'thrown'}}, 'current page: thrown'],
  ['a jump answered false', {count: {ok: true, value: 3}, current: {ok: true, value: 0}, jump: {ok: true, value: false}}, 'jumpToPage 2: answered false'],
])('Go to last page with %s is logged and held in the Error state, never done (#862)', async (_name, pages, line) => {
  setSettings({...DEFAULT_SETTINGS, doubleTap: 'lastPage'});
  const fake = fakeHost(true, pages);
  const gestures = createGestures(fake.host);
  await gestures.start();
  await fake.doubleTap();
  expect(fake.logs).toContain(`doubleTap: lastPage failed: ${line}`);
  expect(fake.failures).toEqual(['Could not go to the last page']);
  gestures.stop();
  setSettings(DEFAULT_SETTINGS);
});

test('a gesture mapped to nothing writes nothing', async () => {
  setSettings({...DEFAULT_SETTINGS, doubleTap: 'none'});
  const fake = fakeHost(true);
  const gestures = createGestures(fake.host);
  await gestures.start();
  fake.touch(DOWN, 1000);
  fake.touch(UP, 1050);
  fake.touch(DOWN, 1100);
  fake.touch(UP, 1150);
  fake.clock.advance(TIMING.gapMs);
  await Promise.resolve();
  expect(fake.writes).toEqual([]);
  setSettings(DEFAULT_SETTINGS);
});
