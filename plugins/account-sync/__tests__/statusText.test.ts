/** A module's status in plain words, and the same record in the log (#88). */
import {BLOCKED_REASONS, moduleStatus} from '@ink-tools/sync-core';
import type {ModuleRun} from '@ink-tools/sync-core';
import {defaultSettings} from '@ink-tools/sync-core/settings';
import {
  logBlocked,
  logRun,
  runLogLines,
  lastErrorLine,
  SHOWN_MESSAGES,
  statusLine,
  progressOf,
  stepLine,
  stepWords,
} from '../src/statusText';

const run = (extra: Partial<ModuleRun> = {}): ModuleRun => ({
  module: 'calendar',
  at: new Date(2026, 10, 14, 9, 7).getTime(),
  counts: {added: 2, changed: 0, removed: 1},
  errors: [],
  warnings: [],
  ...extra,
});

const AT = new Date(2026, 10, 14, 9, 7).getTime();
const SAME_DAY = new Date(2026, 10, 14, 18, 0).getTime();
const ABOUT = 'Syncs Calendar with Google.';
const say = (status: Parameters<typeof statusLine>[0], now = SAME_DAY) =>
  statusLine(status, ABOUT, now);

describe('statusLine (#88, #411)', () => {
  it('says what an off module does, why one that is on does not run, and that nothing ran yet', () => {
    expect(say({state: 'off'})).toBe(ABOUT);
    expect(say({state: 'blocked', reasons: ['a', 'b']})).toBe('On, but not running: a; b.');
    expect(say({state: 'waiting'})).toBe('Not synced yet.');
  });

  it('says a pending device check in one sentence, with one colon (#368)', () => {
    const base = defaultSettings();
    const on = {...base, modules: {...base.modules, todo: true}};
    const said = say(moduleStatus('todo', on, {}, {}));
    expect(said).toBe('On, but not running: the device check runs with the next sync.');
    expect(said.split(':')).toHaveLength(2);
  });

  it('words every sync-core reason code in one sentence with one colon, on screen and in the log (#295, #368)', () => {
    for (const reason of BLOCKED_REASONS) {
      const said = say({state: 'blocked', reasons: [reason]});
      expect(said).not.toContain(reason);
      expect(said.split(':')).toHaveLength(2);
      const lines: string[] = [];
      logBlocked('todo', [reason], line => lines.push(line));
      expect(lines).toEqual([`[Bridge] sync todo: not run: ${said.slice('On, but not running: '.length, -1)}`]);
    }
  });

  it('says a module that could not run is not running, why, and when it tried, never «synced»', () => {
    const reasons = Array.from({length: SHOWN_MESSAGES + 1}, (_, i) => `r${i}`);
    expect(say({state: 'blocked', reasons, at: AT})).toBe(
      `On, but not running: ${reasons.slice(0, SHOWN_MESSAGES).join('; ')}. Last tried at 09:07.`,
    );
  });

  it('says «No changes» for a zero count, never «0 added, 0 changed, 0 removed»', () => {
    const zero = run({counts: {added: 0, changed: 0, removed: 0}});
    expect(say({state: 'ran', run: zero})).toBe('Synced at 09:07. No changes.');
  });

  it('names one item in the singular and more in the plural, leaving zero counts out', () => {
    const one = run({counts: {added: 0, changed: 0, removed: 1}});
    expect(say({state: 'ran', run: one})).toBe('Synced at 09:07. 1 event removed.');
    const many = run({module: 'todo', counts: {added: 2, changed: 1, removed: 0}});
    expect(say({state: 'ran', run: many})).toBe('Synced at 09:07. 2 tasks added, 1 task changed.');
  });

  it('says a sync in two sentences, the second with a capital, and no «·» (#779)', () => {
    const added = run({module: 'todo', counts: {added: 3, changed: 0, removed: 0}});
    expect(say({state: 'ran', run: added})).toBe('Synced at 09:07. 3 tasks added.');
    const failed = run({counts: {added: 0, changed: 0, removed: 0}, errors: ['event 1: refused']});
    expect(say({state: 'ran', run: failed})).toBe('Synced at 09:07. Some events not synced.');
  });

  it('gives the date of a sync on another day', () => {
    expect(say({state: 'ran', run: run()}, AT + 2 * 24 * 3600 * 1000)).toMatch(/^Synced at 2026-11-14 09:07\. /);
  });

  it('says only that some items failed or synced in part; the messages stay in the log', () => {
    const said = say({
      state: 'ran',
      run: run({errors: ['event 1: refused'], warnings: ['e1: TZID Europe/Paris is read as UTC']}),
    });
    expect(said).toBe('Synced at 09:07. 2 events added, 1 event removed, some events not synced, some events synced in part.');
    expect(said).not.toMatch(/\(s\)|\(\d+\)|read with care|TZID/);
  });
});

describe('the log record (#88)', () => {
  it('writes every message with the plugin tag inkctl filters on', () => {
    const lines: string[] = [];
    logRun(
      run({errors: ['x: HTTP 500'], warnings: ['y: unsupported FREQ HOURLY']}),
      line => lines.push(line),
    );
    expect(lines).toEqual([
      `[Bridge] sync calendar: ${new Date(
        run().at,
      ).toISOString()}, 2 added, 0 changed, 1 removed, 1 errors, 1 warnings`,
      '[Bridge] sync calendar error: x: HTTP 500',
      '[Bridge] sync calendar warning: y: unsupported FREQ HOURLY',
    ]);
  });

  it('writes a run that could not start as one «not run» line', () => {
    const lines: string[] = [];
    logRun(
      run({errors: ['google: HTTP 401', 'ics: offline'], notRun: true}),
      line => lines.push(line),
    );
    expect(lines).toEqual([
      '[Bridge] sync calendar: not run: google: HTTP 401; ics: offline',
    ]);
  });

  it('writes why a module that is on did not run', () => {
    const lines: string[] = [];
    logBlocked('todo', ['the device check has not answered'], line =>
      lines.push(line),
    );
    expect(lines).toEqual([
      '[Bridge] sync todo: not run: the device check has not answered',
    ]);
  });
});

describe('the step and the last error in plain words (#675)', () => {
  it('names each step, with its count when it has one', () => {
    expect(stepLine({module: 'calendar', action: 'send', provider: 'google', done: 12, total: 40})).toBe('Sending 12 of 40 events to Google');
    expect(stepLine({module: 'calendar', action: 'read', provider: 'icloud', done: 0, total: 3})).toBe('Reading 0 of 3 events from iCloud');
    expect(stepLine({module: 'calendar', action: 'write', provider: 'ics', done: 4, total: 9})).toBe('Writing 4 of 9 events to the tablet Calendar');
    expect(stepLine({module: 'todo', action: 'remove', done: 120, total: 742})).toBe('Removing 120 of 742 tasks from the tablet To-Do');
  });

  test('a removal waiting behind a pass is said after the pass\'s step, in the progress area (#685)', () => {
    const sending = {module: 'calendar' as const, action: 'send' as const, provider: 'google' as const, done: 12, total: 40};
    expect(progressOf(sending, {state: 'waiting', module: 'todo'})).toEqual({
      label: 'Sending 12 of 40 events to Google; then removing from the tablet To-Do',
      step: 'Sending to Google',
      done: 12,
      total: 40,
      // The running pass's row shows it, with the pass's count (#774).
      module: 'calendar',
    });
    expect(progressOf(undefined, {state: 'waiting', module: 'todo'})?.module).toBe('todo');
    expect(progressOf(undefined, {state: 'waiting', module: 'calendar'})?.label).toBe('Removing from the tablet Calendar starts when this sync ends.');
    expect(progressOf(undefined)).toBeUndefined();
    expect(stepLine({module: 'calendar', action: 'repair', done: 0})).toBe('Checking the tablet Calendar');
    expect(stepLine({module: 'todo', action: 'read', done: 0})).toBe('Reading the tablet To-Do');
    expect(stepLine({module: 'todo', action: 'send', provider: 'todoist', done: 1, total: 1})).toBe('Sending 1 of 1 task to Todoist');
    expect(stepWords({module: 'calendar', action: 'send', provider: 'google'})).toBe('Sending to Google');
    expect(stepLine({module: 'todo', action: 'send', provider: 'todoist', done: 3})).toBe('Sending to Todoist, 3 tasks done');
  });

  it('says where the last error happened and when, never the provider details', () => {
    const at = new Date(2026, 10, 14, 14, 5).getTime();
    expect(lastErrorLine({at, module: 'calendar', place: {module: 'calendar', action: 'read', provider: 'google'}}, at)).toBe(
      'Last error, at 14:05: could not read Google. Try Sync Now; if it fails again, sign in to Google again.',
    );
    expect(lastErrorLine({at, module: 'todo', place: {module: 'todo', action: 'write', provider: 'todoist'}}, at)).toBe(
      'Last error, at 14:05: could not write to the tablet To-Do. Try Sync Now; if it fails again, sign in to Todoist again.',
    );
    expect(lastErrorLine({at, module: 'calendar'}, at)).toBe('Last error, at 14:05: Calendar did not sync everything. Try Sync Now.');
    // A full Todoist project says so, and what to do, never «sign in again» (#676).
    expect(lastErrorLine({at, module: 'todo', place: {module: 'todo', action: 'send', provider: 'todoist'}, reason: 'listFull'}, at)).toBe(
      'Last error, at 14:05: could not send changes to Todoist. The Todoist project is full: complete or remove some of its tasks, then Sync Now.',
    );
    // A sign-in the service no longer accepts names that cause, never Sync Now, which cannot help (#933).
    expect(lastErrorLine({at, module: 'todo', place: {module: 'todo', action: 'read', provider: 'todoist'}, reason: 'signedOut'}, at)).toBe(
      'Last error, at 14:05: could not read Todoist. The Todoist sign-in has ended: press Connect Again.',
    );
    expect(lastErrorLine({at, module: 'calendar', place: {module: 'calendar', action: 'write', provider: 'ics'}}, at)).toBe(
      'Last error, at 14:05: could not write to the tablet Calendar. Try Sync Now.',
    );
  });
});

it('words each list change apart from the task counts (#857)', () => {
  const synced = (lists: ModuleRun['lists'], added = 0) =>
    statusLine({state: 'ran', run: {module: 'todo', at: 0, counts: {added, changed: 0, removed: 0}, lists, errors: [], warnings: []}}, 'about', 0).replace(/^Synced at [^.]+\. /, '');
  expect(synced([{change: 'added', name: 'A'}, {change: 'renamed', name: 'B'}], 2)).toBe('2 tasks added, 1 list added, 1 list renamed.');
  expect(synced([{change: 'removed', name: 'Travel', tasks: 4}])).toBe('List Travel removed; 4 tasks now have no list.');
  expect(synced([{change: 'removed', name: 'Travel', tasks: 0}, {change: 'archived', name: 'Work'}])).toBe('List Travel removed, list Work archived.');
  expect(synced([])).toBe('No changes.');
});

it('writes the list counts to the log, with no list name (#857)', () => {
  const [head] = runLogLines({module: 'todo', at: 0, counts: {added: 0, changed: 0, removed: 0}, lists: [{change: 'removed', name: 'Travel'}], errors: [], warnings: []});
  expect(head).toContain('0 removed, 0 lists added, 0 lists renamed, 1 lists removed, 0 lists archived, 0 errors');
  expect(head).not.toContain('Travel');
});
