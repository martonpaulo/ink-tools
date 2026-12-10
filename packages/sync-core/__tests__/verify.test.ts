/**
 * #790: Verify Sync's counts over the sync's own pairing, and a report that holds numbers only.
 */
import type {DeviceTask, RemoteTask, TaskLink} from '../src';
import {DEFAULT_TITLE_MARKS, MISMATCH_KINDS, splitTitle, verifyReport, verifyTasks} from '../src';

const DAY = Date.UTC(2026, 11, 10, 12);
const SEND = {sendTabletOnly: true};
const remote = (remoteId: string, title: string, more: Partial<RemoteTask> = {}): RemoteTask => ({
  remoteId, title, detail: '', due: null, completed: false, modified: 0, ...more,
});
const row = (localId: string, title: string, more: Partial<DeviceTask> = {}): DeviceTask => ({
  localId, title, detail: '', due: null, completed: false, modified: 0, deleted: false, ...more,
});
const link = (remoteId: string, localId: string): TaskLink => ({remoteId, localId, fingerprint: ''});
const none = Object.fromEntries(MISMATCH_KINDS.map(kind => [kind, 0]));

describe('Verify Sync counts (#790)', () => {
  test('a matched pair with equal fields counts once and differs in nothing', () => {
    const counts = verifyTasks([remote('r1', 'Buy milk')], [row('l1', 'Buy milk')], [link('r1', 'l1')], {policy: SEND});
    expect(counts).toEqual({service: 1, tablet: 1, matched: 1, duplicates: 0, missingOnTablet: 0, missingOnService: 0, unread: 0, mismatches: none});
  });

  test('a second live row for one service task is a duplicate, by a link or by its own id', () => {
    const counts = verifyTasks([remote('r1', 'A')], [row('l1', 'A'), row('l2', 'A')], [link('r1', 'l1')], {
      policy: SEND,
      serviceIdOf: d => (d.localId === 'l2' ? 'r1' : null),
    });
    expect(counts).toMatchObject({matched: 1, duplicates: 1, missingOnService: 0});
  });

  test('missing on each side: an open service task with no row, a tablet row the settings send', () => {
    const counts = verifyTasks([remote('r1', 'A'), remote('r2', 'B')], [row('l1', 'A'), row('l9', 'Tablet only', {modified: 5})], [link('r1', 'l1')], {policy: SEND});
    expect(counts).toMatchObject({missingOnTablet: 1, missingOnService: 1});
  });

  test('what the settings exclude is not missing: a kept tablet-only row, a pulled row, a done row', () => {
    const rows = [row('l1', 'Kept', {modified: 1}), row('l2', 'Pulled', {modified: 9}), row('l3', 'Done', {completed: true, modified: 9})];
    const counts = verifyTasks([], rows, [], {policy: {sendTabletOnly: false, firstLinked: 5}, fromService: d => d.localId === 'l2'});
    expect(counts.missingOnService).toBe(0);
  });

  test('a row linked to a service task Verify did not read is neither matched nor missing (#813)', () => {
    const counts = verifyTasks([], [row('l1', 'Open', {modified: 9})], [link('r1', 'l1')], {policy: SEND, unread: ['r1']});
    expect(counts).toMatchObject({tablet: 1, matched: 0, missingOnService: 0, unread: 1});
  });

  test('a completed service task with no row is not missing; a deleted row is neither live nor missing', () => {
    const counts = verifyTasks([remote('r1', 'Done', {completed: true})], [row('l1', 'Gone', {deleted: true})], [], {policy: SEND});
    expect(counts).toMatchObject({service: 0, tablet: 0, matched: 0, missingOnTablet: 0, missingOnService: 0});
  });

  test.each([
    ['title', remote('r', 'Buy milk'), row('l', 'Buy bread')],
    ['completed', remote('r', 'A'), row('l', 'A', {completed: true})],
    ['parent', remote('r', 'Home ❯ Paint'), row('l', 'Work ❯ Paint')],
    ['list', remote('r', 'A', {list: {name: 'Home', inbox: false}}), row('l', 'A', {list: 'Work'})],
    ['dueDate', remote('r', 'A', {due: DAY}), row('l', 'A', {due: DAY + 2 * 86_400_000})],
    ['dueTime', remote('r', 'A 9:30'), row('l', 'A 10:30')],
    ['recurrence', remote('r', 'A 🔁'), row('l', 'A')],
  ])('a pair that differs in %s counts that kind only', (kind, r, d) => {
    const counts = verifyTasks([r], [d], [link('r', 'l')], {policy: SEND});
    expect(counts.mismatches).toEqual({...none, [kind]: 1});
  });

  test('a title split reads the parent, the repeat mark and a 12-hour time', () => {
    expect(splitTitle('!! Home ❯ Paint the door 🔁 🗨2 3:00 PM', DEFAULT_TITLE_MARKS)).toEqual({
      parent: 'Home', recurring: true, time: '3:00 PM', rest: '!! Paint the door',
    });
  });

  test('the report holds counts and kind names, never a title or a list name', () => {
    const counts = verifyTasks(
      [remote('r1', 'Secret errand', {list: {name: 'Private list', inbox: false}})],
      [row('l1', 'Secret errand renamed', {list: 'Other list'})],
      [link('r1', 'l1')],
      {policy: SEND},
    );
    const report = verifyReport(counts, 'Account Sync verify');
    for (const text of ['Secret', 'errand', 'Private', 'Other list']) expect(report).not.toContain(text);
    expect(report).toContain('matched: 1');
    expect(report).toContain('mismatch list: 1');
  });
});
