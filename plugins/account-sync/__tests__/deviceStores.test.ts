/** The Calendar and To-Do stores over an in-memory content provider (#28, #29, #44). */
import type {Row} from '@ink-tools/sn-adapter';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {fingerprint, removeCalendarRows, removeImportedTasks, scopedProvider, scopedStore, syncTasks} from '@ink-tools/sync-core';
import type {TaskProvider} from '@ink-tools/sync-core';
import {
  ContentRows,
  createDeviceCalendar,
  createDeviceTasks,
  noteLinkOf,
  serviceTaskId,
} from '../src/deviceStores';
import {EVENTS, GROUPS, provider, TASKS} from '../testing/contentRows';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
/** The id a pull of the service task writes: its service id, then a random tail (#676). */
const pulled = (remoteId: string) => expect.stringMatching(new RegExp(`^${serviceTaskId(remoteId)}[0-9a-f]{8}$`));

/** The rows the Calendar app shows: every row that is not cancelled. */
const live = (table: Row[]) => table.filter(r => r.status !== 'cancelled');

const event = {
  eventId: 'g1',
  calendarId: 'work',
  title: 'Standup',
  content: '',
  start: NOW,
  end: NOW + HOUR,
  allDay: false,
};
const window = {from: NOW - 24 * HOUR, to: NOW + 24 * HOUR};

describe('the Calendar store', () => {
  test('writes tag=task rows with the link in calendarId and eventId NULL, and lists only ours in the window (#28)', async () => {
    const {tables, rows} = provider({
      [EVENTS]: [
        {
          id: '1',
          tag: 'event',
          calendarId: 'x',
          eventId: 'n1',
          title: 'Native',
          startTime: NOW,
          endTime: NOW + HOUR,
        },
      ],
    });
    const cal = createDeviceCalendar(rows, () => NOW);
    await cal.create(event);
    await cal.create({
      ...event,
      eventId: 'g2',
      start: NOW + 72 * HOUR,
      end: NOW + 73 * HOUR,
    });
    expect(tables[EVENTS][1]).toEqual({
      id: '100',
      calendarId: 'inktools:work:g1',
      eventId: null,
      tag: 'task',
      state: 0,
      status: 'confirmed',
      readOnly: 1,
      isAllDay: 0,
      title: 'Standup',
      content: '',
      startTime: NOW,
      endTime: NOW + HOUR,
      startDate: null,
      endDate: null,
      lastModifiedTime: NOW,
    });
    expect((await cal.listOurs(window)).map(e => e.eventId)).toEqual(['g1']);
  });

  test('updates and removes by its keys; an event with no tablet row throws', async () => {
    const {tables, rows} = provider();
    const cal = createDeviceCalendar(rows, () => NOW);
    await cal.create(event);
    await cal.update({...event, title: 'Planning'});
    expect(tables[EVENTS][0].title).toBe('Planning');
    await expect(cal.update({...event, eventId: 'gone'})).rejects.toThrow(
      'event gone has 0 tablet rows',
    );
    await cal.remove('work', 'g1');
    expect(live(tables[EVENTS])).toEqual([]);
    await expect(cal.remove('work', 'g1')).rejects.toThrow('0 tablet rows');
  });

  test('a remove cancels the row by its id with a new modified time, never a delete (#43, #213)', async () => {
    const {tables, rows, calendarDeletes} = provider();
    let now = NOW;
    const cal = createDeviceCalendar(rows, () => now);
    await cal.create(event);
    now = NOW + HOUR;
    await cal.remove('work', 'g1');
    expect(calendarDeletes).toEqual([]);
    expect(tables[EVENTS]).toHaveLength(1);
    expect(tables[EVENTS][0]).toMatchObject({id: '100', status: 'cancelled', lastModifiedTime: NOW + HOUR});
    expect(await cal.listOurs(window)).toEqual([]);
  });

  test('an event back at its source takes its cancelled row again, never a second row (#43)', async () => {
    const {tables, rows} = provider();
    const cal = createDeviceCalendar(rows, () => NOW);
    await cal.create(event);
    await cal.remove('work', 'g1');
    await cal.create({...event, title: 'Back'});
    expect(tables[EVENTS].map(r => [r.id, r.title, r.status])).toEqual([['100', 'Back', 'confirmed']]);
    expect((await cal.listOurs(window)).map(e => e.title)).toEqual(['Back']);
  });

  test('updates and removes by the row id, as a provider that honours only id needs (#213)', async () => {
    const {tables, rows} = provider({
      [EVENTS]: [
        // A native row that shares the event's ids but not our tag is never written.
        {id: '1', tag: 'event', calendarId: 'work', eventId: 'g1', title: 'Native'},
      ],
    });
    // The tablet's Calendar provider ignored a delete selected by `title` (#43): this one changes
    // nothing for a write selected by anything but the row id.
    const writes: Row[] = [];
    const byIdOnly: ContentRows = {
      ...rows,
      update: async (uri, where, row) => {
        writes.push(where);
        return Object.keys(where).join() === 'id' ? rows.update(uri, where, row) : 0;
      },
      remove: async (uri, where) => {
        writes.push(where);
        return Object.keys(where).join() === 'id' ? rows.remove(uri, where) : 0;
      },
    };
    const cal = createDeviceCalendar(byIdOnly, () => NOW);
    await cal.create(event);
    await cal.update({...event, title: 'Planning'});
    expect(tables[EVENTS].map(r => r.title)).toEqual(['Native', 'Planning']);
    await cal.remove('work', 'g1');
    expect(live(tables[EVENTS]).map(r => r.id)).toEqual(['1']);
    expect(writes).toEqual([{id: '100'}, {id: '100'}]);
  });

  test('an update of an event held by two tablet rows keeps the newest and removes the other (#218)', async () => {
    const {tables, rows} = provider();
    const cal = createDeviceCalendar(rows, () => NOW);
    await cal.create(event);
    await cal.create(event);
    await cal.update({...event, title: 'Planning'});
    expect(live(tables[EVENTS]).map(r => [r.id, r.title])).toEqual([['101', 'Planning']]);
    expect(cal.takeWarnings()).toEqual([
      'event g1 had 2 tablet rows: kept the newest, removed 1',
    ]);
    expect(cal.takeWarnings()).toEqual([]);
  });

  test('a remove of an event held by three tablet rows removes them all (#218)', async () => {
    const {tables, rows} = provider();
    const cal = createDeviceCalendar(rows, () => NOW);
    await cal.create(event);
    await cal.create(event);
    await cal.create(event);
    await cal.remove('work', 'g1');
    expect(live(tables[EVENTS])).toEqual([]);
    expect(cal.takeWarnings()).toEqual(['event g1 had 3 tablet rows: removed them all']);
  });

  test('«Remove What Account Sync Wrote» removes duplicated rows too, and no other row (#218)', async () => {
    const native = {id: '1', tag: 'event', calendarId: 'work', eventId: 'g1', title: 'Native'};
    const {tables, rows} = provider({[EVENTS]: [native]});
    const cal = createDeviceCalendar(rows, () => NOW);
    await cal.create(event);
    await cal.create(event);
    await cal.create({...event, eventId: 'g2'});
    const out = await removeCalendarRows(cal);
    expect(out).toEqual({removed: 2, errors: []});
    expect(live(tables[EVENTS])).toEqual([native]);
  });

  test('a tablet-made row is an edit, and a relink gives it the service id', async () => {
    const {tables, rows} = provider({
      [EVENTS]: [
        {
          id: '7',
          tag: 'task',
          calendarId: 'work',
          eventId: '',
          title: 'Lunch',
          startTime: NOW,
          endTime: NOW + HOUR,
          status: 'normal',
        },
      ],
    });
    const cal = createDeviceCalendar(rows, () => NOW);
    expect(await cal.listOurs(window)).toEqual([]);
    const [edit] = await cal.listEdits(window);
    expect(edit).toMatchObject({
      cancelled: false,
      event: {eventId: '', title: 'Lunch'},
    });
    await cal.relink(edit.event, {calendarId: 'work', eventId: 'g9'});
    expect(tables[EVENTS][0]).toMatchObject({id: '7', calendarId: 'inktools:work:g9', eventId: null});
    expect((await cal.listOurs(window)).map(e => [e.calendarId, e.eventId])).toEqual([['work', 'g9']]);
    await expect(
      cal.relink(edit.event, {calendarId: 'work', eventId: 'g9'}),
    ).rejects.toThrow('waiting for its id');
  });

  test('a relink takes the live tablet row, never a cancelled one with the same title and times (#630)', async () => {
    const made = {tag: 'task', calendarId: 'work', eventId: '', title: 'Lunch', startTime: NOW, endTime: NOW + HOUR};
    const {tables, rows} = provider({
      [EVENTS]: [
        {...made, id: '513', status: 'cancelled'},
        {...made, id: '514', status: 'normal'},
      ],
    });
    const cal = createDeviceCalendar(rows, () => NOW);
    const live514 = (await cal.listEdits(window)).find(e => !e.cancelled)!;
    await cal.relink(live514.event, {calendarId: 'work', eventId: 'g9'});
    expect(tables[EVENTS]).toEqual([
      {...made, id: '513', status: 'cancelled'},
      {...made, id: '514', status: 'normal', calendarId: 'inktools:work:g9', eventId: null},
    ]);
  });

  /** A row as Account Sync beta 23 wrote it: the Google ids in calendarId and eventId (#28). */
  const beta23 = (id: string, eventId: string, o: Row = {}): Row => ({
    id,
    calendarId: 'work',
    eventId,
    tag: 'task',
    state: 0,
    status: 'confirmed',
    readOnly: 1,
    isAllDay: 0,
    title: 'Standup',
    content: '',
    startTime: NOW,
    endTime: NOW + HOUR,
    lastModifiedTime: NOW - HOUR,
    ...o,
  });

  test('the repair gives the rows of beta 23 their visible shape in place, by row id, and the pull then adds none (#28)', async () => {
    const native = {id: '1', tag: 'event', calendarId: 'work', eventId: 'n1', title: 'Native'};
    const local = {id: '2', tag: 'task', calendarId: 'Home', eventId: null, title: 'Lunch', startTime: NOW, endTime: NOW + HOUR};
    const {tables, rows, calendarDeletes} = provider({
      [EVENTS]: [native, local, beta23('50', 'g1'), beta23('51', 'g2', {status: 'cancelled'})],
    });
    const inserts: Row[] = [];
    const writes: Row[] = [];
    const watched: ContentRows = {
      ...rows,
      insert: async (uri, row) => {
        inserts.push(row);
        return rows.insert(uri, row);
      },
      update: async (uri, where, row) => {
        writes.push(where);
        return rows.update(uri, where, row);
      },
    };
    const cal = createDeviceCalendar(watched, () => NOW);
    // Before the repair a beta 23 row is not a pulled event, so the pull would add a second row.
    expect(await cal.listOurs(window)).toEqual([]);
    expect(await cal.repair!()).toBe(2);
    expect(writes).toEqual([{id: '50'}, {id: '51'}]);
    expect(tables[EVENTS].map(r => [r.id, r.calendarId, r.eventId, r.status])).toEqual([
      ['1', 'work', 'n1', undefined],
      ['2', 'Home', null, undefined],
      ['50', 'inktools:work:g1', null, 'confirmed'],
      ['51', 'inktools:work:g2', null, 'cancelled'],
    ]);
    expect((await cal.listOurs(window)).map(e => [e.calendarId, e.eventId])).toEqual([['work', 'g1']]);
    // A second repair finds nothing; an event back at its source takes its cancelled row again.
    expect(await cal.repair!()).toBe(0);
    await cal.create({...event, eventId: 'g2'});
    expect(inserts).toEqual([]);
    expect(calendarDeletes).toEqual([]);
    expect(tables[EVENTS]).toHaveLength(4);
  });

  test('the repair fills the dates of an all-day row an older build left NULL, by row id, and leaves a tablet-made row (#28)', async () => {
    const DAY = 24 * HOUR;
    const start = Date.UTC(2026, 10, 17);
    const beta24 = {...beta23('60', 'g3', {isAllDay: 1, startTime: start, endTime: start + DAY, startDate: null, endDate: null}), calendarId: 'inktools:work:g3', eventId: null};
    const local = {id: '61', tag: 'task', calendarId: 'Home', eventId: null, isAllDay: 1, title: 'Holiday', startTime: start, endTime: start + DAY, startDate: null, endDate: null};
    const {tables, rows} = provider({[EVENTS]: [beta24, local]});
    const cal = createDeviceCalendar(rows, () => NOW);
    expect(await cal.repair!()).toBe(1);
    expect(tables[EVENTS].map(r => [r.id, r.startDate, r.endDate])).toEqual([
      ['60', '2026-11-17', '2026-11-18'],
      ['61', null, null],
    ]);
    expect(await cal.repair!()).toBe(0);
  });

  test('«Remove What Account Sync Wrote» repairs first, so it finds the rows of beta 23 too (#28)', async () => {
    const {tables, rows} = provider({[EVENTS]: [beta23('50', 'g1')]});
    const cal = createDeviceCalendar(rows, () => NOW);
    expect(await removeCalendarRows(cal)).toEqual({removed: 1, errors: []});
    expect(live(tables[EVENTS])).toEqual([]);
  });
});

describe('the To-Do store', () => {
  const list = {id: '1', taskListId: 'inbox', title: 'Inbox', deleted: 0};
  const open = (title: string) => ({
    title,
    detail: '',
    due: null,
    completed: false,
  });
  const habits = {name: 'Habits', inbox: false};

  test('writes every column a native insert fills, known by the taskId it writes (#212)', async () => {
    const {tables, rows} = provider({
      [GROUPS]: [{...list, title: 'Habits', taskListId: 'h'}],
    });
    const tasks = createDeviceTasks(rows, () => NOW);
    const made = await tasks.create(open('Buy milk'), habits, 'r9');
    expect(made).toMatchObject({
      localId: pulled('r9'),
      title: 'Buy milk',
      deleted: false,
    });
    const {id, ...row} = tables[TASKS][0];
    expect(id).toBe('100');
    expect(row).toEqual({
      taskListId: 'h',
      taskId: made.localId,
      title: 'Buy milk',
      detail: '',
      status: 'needsAction',
      lastModified: NOW,
      dueTime: 0,
      completedTime: 0,
      isReminderOn: 0,
      deleted: 0,
      hasSync: 0,
      sort: 0,
      sortCompleted: 0,
      sortTime: NOW,
      plannedSort: 0,
      plannedSortTime: NOW,
    });
    expect((await tasks.list()).map(t => t.localId)).toEqual([made.localId]);
  });

  /** A `links` value as the tablet writes it for a lasso task: Base64 of one JSON object (docs/supernote.md). */
  const linksOf = (filePath: string, page: number) =>
    Buffer.from(JSON.stringify({appName: 'note', fileId: 'F1', filePath, page, pageId: 'P1'}), 'utf8').toString('base64');

  test('reads the note page of a lasso task from its links column, UTF-8 names too, and nothing else (#680)', () => {
    expect(noteLinkOf(linksOf('/storage/emulated/0/Note/Plano de Ação.note', 2))).toEqual({note: 'Plano de Ação', page: 2});
    // Android's Base64.DEFAULT wraps at 76 characters.
    expect(noteLinkOf(linksOf('/Note/Plan.note', 1).replace(/(.{76})/g, '$1\n'))).toEqual({note: 'Plan', page: 1});
    expect(noteLinkOf(null)).toBeNull();
    expect(noteLinkOf('')).toBeNull();
    expect(noteLinkOf('not base64!')).toBeNull();
    expect(noteLinkOf(Buffer.from('{"page":1}').toString('base64'))).toBeNull();
    expect(noteLinkOf(linksOf('/Note/Plan.note', 0))).toBeNull();
  });

  test('a linked task shows its note line as the last detail line, and the tablet detail never holds it (#680)', async () => {
    const {tables, rows} = provider({
      [TASKS]: [{id: '7', taskId: 't7', title: 'Call back', detail: 'Ask about the dates', status: 'needsAction', lastModified: NOW, deleted: 0, links: linksOf('/storage/emulated/0/Note/Week 49.note', 3)}],
    });
    const tasks = createDeviceTasks(rows, () => NOW);
    const [task] = await tasks.list();
    expect(task.detail).toBe('Ask about the dates\nLinked to Supernote › Week 49 › Page 3');
    await tasks.update('t7', {...open('Call back'), detail: 'Ask about the dates first\nLinked to Supernote › Week 49 › Page 3'});
    expect(tables[TASKS][0].detail).toBe('Ask about the dates first');
    // The link is removed on the tablet: the line goes with it.
    tables[TASKS][0].links = null;
    expect((await tasks.list())[0].detail).toBe('Ask about the dates first');
  });

  test('lists are read, made, renamed, removed and a task moved between them (#680)', async () => {
    const {tables, rows} = provider({
      [GROUPS]: [
        {...list, id: '1', taskListId: 'h', title: 'Habits', lastModified: 5},
        {...list, id: '2', taskListId: 'old', title: 'Inbox'},
        {...list, id: '3', taskListId: 'gone', title: 'Old', deleted: 1},
      ],
    });
    const tasks = createDeviceTasks(rows, () => NOW);
    expect(await tasks.lists!()).toEqual([
      {localId: 'h', name: 'Habits', deleted: false, modified: 5},
      {localId: 'gone', name: 'Old', deleted: true, modified: 0},
    ]);
    const made = await tasks.createList!('Casa ❯ Cozinha');
    expect(made).toMatchObject({name: 'Casa ❯ Cozinha', deleted: false});
    await tasks.renameList!('h', 'Daily');
    expect(tables[GROUPS].find(g => g.taskListId === 'h')).toMatchObject({title: 'Daily', lastModified: NOW, hasSync: 0});

    const task = await tasks.create(open('stretch'), {name: 'Daily', inbox: false}, 'r1');
    expect((await tasks.list()).find(t => t.localId === task.localId)?.list).toBe('Daily');
    await tasks.move!(task.localId, 'Casa ❯ Cozinha');
    expect((await tasks.list())[0].list).toBe('Casa ❯ Cozinha');
    await tasks.move!(task.localId, null);
    expect((await tasks.list())[0].list).toBeNull();

    await tasks.removeList!('h');
    expect(tables[GROUPS].find(g => g.taskListId === 'h')).toMatchObject({deleted: 1});
    await expect(tasks.renameList!('missing', 'x')).rejects.toThrow('rename list missing changed 0 rows, not 1');
  });

  test('a tablet with no list gets one list per project; Inbox tasks go to no list (#212)', async () => {
    const {tables, rows} = provider();
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.create(open('a'), {name: 'Inbox', inbox: true});
    await tasks.create(open('b'));
    await tasks.create(open('c'), habits);
    await tasks.create(open('d'), habits);
    expect(tables[GROUPS]).toHaveLength(1);
    const {id, taskListId, ...group} = tables[GROUPS][0];
    expect(id).toEqual(expect.any(String));
    expect(group).toEqual({
      title: 'Habits',
      lastModified: NOW,
      createTime: NOW,
      deleted: 0,
      hasSync: 0,
    });
    expect(tables[TASKS].map(t => [t.title, t.taskListId])).toEqual([
      ['a', null],
      ['b', null],
      ['c', taskListId],
      ['d', taskListId],
    ]);
  });

  test('a project whose list exists reuses it; a deleted list of that name is not reused (#212)', async () => {
    const {tables, rows} = provider({
      [GROUPS]: [
        {id: '1', taskListId: 'old', title: 'Mirror', deleted: 1, userId: 'u1'},
        {
          id: '2',
          taskListId: 'habits',
          title: 'Habits',
          deleted: 0,
          userId: 'u1',
        },
      ],
    });
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.create(open('stretch'), habits);
    await tasks.create(open('look'), {name: 'Mirror', inbox: false});
    expect(tables[GROUPS]).toHaveLength(3);
    const mirror = tables[GROUPS][2];
    expect(mirror).toMatchObject({title: 'Mirror', deleted: 0, userId: 'u1'});
    expect(mirror.taskListId).not.toBe('old');
    expect(tables[TASKS].map(t => t.taskListId)).toEqual([
      'habits',
      mirror.taskListId,
    ]);
  });

  test('a list the provider refuses fails the task instead of writing a lost row', async () => {
    const {rows} = provider();
    rows.insert = async () => {
      throw new Error('the provider refused the row');
    };
    const tasks = createDeviceTasks(rows, () => NOW);
    await expect(tasks.create(open('x'), habits)).rejects.toThrow('refused');
  });

  test('a device round whose subprojects Todoist deleted with their tasks: one pass removes every row and list, with no error (#676)', async () => {
    const row = (id: string, listId: string) => ({id, taskId: `t${id}`, taskListId: listId, title: `task ${id}`, detail: '', status: 'needsAction', deleted: 0, hasSync: 1});
    const {tables, rows} = provider({
      [GROUPS]: [{...list, id: '1', taskListId: 'g0', title: 'Round'}, {...list, id: '2', taskListId: 'gA', title: 'Round ❯ A'}, {...list, id: '3', taskListId: 'gB', title: 'Round ❯ B'}],
      [TASKS]: [row('1', 'gA'), row('2', 'gA'), row('3', 'gB')],
    });
    const none = async () => {};
    const service: TaskProvider = {
      list: async () => [],
      get: async () => null,
      create: async () => Promise.reject(new Error('nothing is sent')),
      update: async () => null,
      remove: none,
      lists: async () => [{remoteId: 'p0', name: 'Round', own: 'Round', inbox: false}],
      createList: async () => Promise.reject(new Error('no list is made')),
      renameList: none,
      archiveList: none,
      move: none,
    };
    const links = ['1', '2', '3'].map(id => ({
      remoteId: `s${id}`,
      localId: `t${id}`,
      fingerprint: fingerprint({title: `task ${id}`, detail: '', due: null, completed: false}),
      origin: 'service' as const,
      list: id === '3' ? 'Round ❯ B' : 'Round ❯ A',
    }));
    const lists = [{remoteId: 'p0', localId: 'g0', name: 'Round'}, {remoteId: 'pA', localId: 'gA', name: 'Round ❯ A'}, {remoteId: 'pB', localId: 'gB', name: 'Round ❯ B'}];
    const store = createDeviceTasks(rows, () => NOW);
    const out = await syncTasks(scopedProvider(service, 'Round'), scopedStore(store, 'Round'), links, {sendTabletOnly: false}, lists);
    expect(out.errors).toEqual([]);
    expect(out.counts.removedLocal).toBe(3);
    expect(out.lists.map(l => l.change)).toEqual(['removed', 'removed']);
    expect(tables[TASKS].map(r => [r.id, r.deleted, r.taskListId])).toEqual([['1', 1, null], ['2', 1, null], ['3', 1, null]]);
    expect(tables[GROUPS].map(g => [g.taskListId, g.deleted])).toEqual([['g0', 0], ['gA', 1], ['gB', 1]]);
  });

  test('a removed list files its open and completed tasks under no list first, and leaves deleted ones (#676)', async () => {
    const task = (id: string, extra: Row) => ({id, taskId: `t${id}`, taskListId: 'h', title: `task ${id}`, status: 'needsAction', deleted: 0, hasSync: 1, ...extra});
    const {tables, rows} = provider({
      [GROUPS]: [{...list, taskListId: 'h', title: 'Habits'}],
      [TASKS]: [task('1', {}), task('2', {status: 'completed'}), task('3', {deleted: 1}), task('4', {taskListId: 'other'})],
    });
    await createDeviceTasks(rows, () => NOW).removeList!('h');
    expect(tables[TASKS].map(r => [r.id, r.taskListId, r.hasSync, r.lastModified ?? null])).toEqual([
      ['1', null, 0, NOW],
      ['2', null, 0, NOW],
      ['3', 'h', 1, null],
      ['4', 'other', 1, null],
    ]);
    expect(tables[GROUPS][0]).toMatchObject({deleted: 1, hasSync: 0});
  });

  test('an update writes the native insert\'s empty due and completion times, never NULL; reopening empties the completion time (#676)', async () => {
    const {tables, rows} = provider({
      [TASKS]: [{id: '5', taskId: 't5', taskListId: null, title: 'Old', status: 'needsAction', deleted: 0, dueTime: 7, completedTime: 0, hasSync: 1}],
    });
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.update('t5', {title: 'Old', detail: '', due: null, completed: true});
    expect(tables[TASKS][0]).toMatchObject({dueTime: 0, completedTime: NOW, status: 'completed'});
    await tasks.update('t5', {title: 'Old', detail: '', due: null, completed: false});
    expect(tables[TASKS][0]).toMatchObject({dueTime: 0, completedTime: 0, status: 'needsAction'});
  });

  test('the store takes the tablet\'s text limit from the device facts and reads the whole table (#676)', () => {
    const tasks = createDeviceTasks(provider().rows, () => NOW);
    expect(tasks.limits).toEqual({detail: REGISTRY.todoRowRules.textMax, listName: REGISTRY.todoRowRules.textMax});
    expect(tasks.readsWholeTable).toBe(true);
  });

  test('update and soft delete mark the row for the native sync', async () => {
    const {tables, rows} = provider({
      [GROUPS]: [list],
      [TASKS]: [
        {
          id: '5',
          taskId: 't5',
          taskListId: 'inbox',
          title: 'Old',
          status: 'needsAction',
          deleted: 0,
          hasSync: 1,
        },
      ],
    });
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.update('t5', {
      title: 'New',
      detail: 'd',
      due: null,
      completed: true,
    });
    expect(tables[TASKS][0]).toMatchObject({
      title: 'New',
      status: 'completed',
      hasSync: 0,
      lastModified: NOW,
    });
    await tasks.remove('t5');
    expect(tables[TASKS][0]).toMatchObject({deleted: 1, hasSync: 0});
    await expect(
      tasks.update('nope', {
        title: '',
        detail: '',
        due: null,
        completed: false,
      }),
    ).rejects.toThrow('no task nope');
  });

  describe('repairs the rows Account Sync beta 15 wrote (#212)', () => {
    const LATER = NOW + HOUR;
    const remote = (remoteId: string, title: string, inbox = false) => ({
      remoteId,
      ...open(title),
      modified: 1,
      list: {name: inbox ? 'Inbox' : 'Habits', inbox},
    });
    /** A beta 15 row: no taskId, deleted, sort and their siblings NULL, hasSync 0. */
    const hidden = (id: string, title: string, taskListId: string) => ({
      id,
      taskListId,
      taskId: null,
      title,
      detail: '',
      status: 'needsAction',
      lastModified: NOW,
      dueTime: null,
      completedTime: null,
      deleted: null,
      hasSync: 0,
      sort: null,
      sortCompleted: null,
      sortTime: null,
      plannedSort: null,
      plannedSortTime: null,
    });
    const beta15 = () =>
      provider({
        [GROUPS]: [
          {
            id: '1',
            taskListId: 'inktools19a1',
            title: 'Habits',
            deleted: 0,
            hasSync: 1,
          },
          {
            id: '2',
            taskListId: 'inktools19a2',
            title: 'Inbox',
            deleted: 0,
            hasSync: 1,
          },
          {
            id: '3',
            taskListId: 'native',
            title: 'Work',
            deleted: 0,
            hasSync: 1,
          },
        ],
        [TASKS]: [
          hidden('10', 'Stretch', 'inktools19a1'),
          hidden('11', 'Stretch', 'inktools19a1'),
          hidden('12', 'Call mum', 'inktools19a2'),
          hidden('13', 'Done since', 'inktools19a1'),
          // Rewritten by the native sync after the insert: shown, with its own taskId.
          {
            ...hidden('14', 'Walk', 'inktools19a1'),
            taskId: 'n14',
            hasSync: 1,
            ...{deleted: 0, isReminderOn: 0, dueTime: 0, completedTime: 0},
            ...{
              sort: 0,
              sortCompleted: 0,
              sortTime: NOW,
              plannedSort: 0,
              plannedSortTime: NOW,
            },
          },
          // The owner's own task in a native list, never touched.
          {
            ...hidden('15', 'Stretch', 'native'),
            taskId: 'n15',
            deleted: 0,
            hasSync: 1,
          },
        ],
      });
    const remotes = [
      remote('r1', 'Stretch'),
      remote('r2', 'Stretch'),
      remote('r3', 'Call mum', true),
      remote('r4', 'Walk'),
    ];

    test('with no stored link: every pulled row is shown, linked once, and the old Inbox list goes', async () => {
      const {tables, rows} = beta15();
      const tasks = createDeviceTasks(rows, () => LATER);
      const fix = await tasks.repair!(remotes, []);
      expect(fix.moved).toEqual({});
      expect(fix.found).toEqual([
        {remoteId: 'r1', localId: pulled('r1')},
        {remoteId: 'r2', localId: pulled('r2')},
        {remoteId: 'r3', localId: pulled('r3')},
        {remoteId: 'r4', localId: 'n14'},
      ]);
      const byId = (id: string) => tables[TASKS].find(t => t.id === id)!;
      expect(byId('10')).toMatchObject({
        taskId: pulled('r1'),
        taskListId: 'inktools19a1',
        deleted: 0,
        hasSync: 0,
        sort: 0,
        sortCompleted: 0,
        sortTime: LATER,
        plannedSort: 0,
        plannedSortTime: LATER,
        dueTime: 0,
        completedTime: 0,
        isReminderOn: 0,
        lastModified: NOW,
      });
      expect(byId('12')).toMatchObject({
        taskId: pulled('r3'),
        taskListId: null,
        deleted: 0,
      });
      // A hidden row whose service task is gone was never shown nor uploaded: removed.
      expect(tables[TASKS].find(t => t.id === '13')).toBeUndefined();
      expect(byId('14')).toMatchObject({taskId: 'n14', hasSync: 1});
      expect(byId('15')).toEqual({
        ...hidden('15', 'Stretch', 'native'),
        taskId: 'n15',
        deleted: 0,
        hasSync: 1,
      });
      expect(tables[GROUPS].map(g => [g.title, g.deleted, g.hasSync])).toEqual([
        ['Habits', 0, 1],
        ['Inbox', 1, 0],
        ['Work', 0, 1],
      ]);
      // A second repair changes nothing and finds nothing new for linked tasks.
      const before = JSON.stringify(tables);
      const again = await tasks.repair!(
        remotes,
        fix.found.map(f => ({...f, fingerprint: ''})),
      );
      expect(again).toEqual({moved: {}, found: []});
      expect(JSON.stringify(tables)).toBe(before);
    });

    test('with the links of the beta 15 pass: each link follows its row to the new taskId', async () => {
      const {tables, rows} = beta15();
      const tasks = createDeviceTasks(rows, () => LATER);
      const links = ['10', '11', '12', '13', '14'].map((localId, i) => ({
        remoteId: `r${i + 1}`,
        localId,
        fingerprint: '',
      }));
      const fix = await tasks.repair!(
        [...remotes, remote('r5', 'Done since')],
        links,
      );
      expect(fix.found).toEqual([]);
      expect(fix.moved['14']).toBe('n14');
      expect(fix.moved['10']).toMatch(/^inktools/);
      expect(new Set(Object.values(fix.moved)).size).toBe(5);
      expect(tables[TASKS]).toHaveLength(6);
      expect(tables[TASKS].every(t => t.deleted === 0)).toBe(true);
      const listed = (await tasks.list()).map(t => t.localId);
      expect(listed).toEqual(expect.arrayContaining(Object.values(fix.moved)));
    });

    test('a twin the native cloud sync made of a pulled row is soft-deleted, never sent (beta 18)', async () => {
      const shown = (id: string, title: string, taskId: string, due = 0) => ({
        ...hidden(id, title, 'inktools19a1'),
        taskId,
        hasSync: 1,
        deleted: 0,
        dueTime: due,
        completedTime: 0,
        isReminderOn: 0,
        ...{sort: 0, sortCompleted: 0, sortTime: NOW},
        ...{plannedSort: 0, plannedSortTime: NOW},
      });
      const titles = ['Stretch', 'Walk', 'Read', 'Water', 'Journal'];
      const {tables, rows} = provider({
        [GROUPS]: [
          {id: '1', taskListId: 'inktools19a1', title: 'Mirror', deleted: 0, hasSync: 1},
        ],
        [TASKS]: [
          // The 5 pulled rows, then their 5 twins with the native sync's own taskId, then the
          // owner's own task in the same list, with a title no pulled row has.
          ...titles.map((t, i) => shown(`${20 + i}`, t, serviceTaskId(`r${i + 1}`))),
          ...titles.map((t, i) => shown(`${30 + i}`, t, `native${i}`)),
          shown('40', 'Plant seeds', 'native9'),
          // Same title as a pulled row but another due time: not a twin.
          shown('41', 'Stretch', 'native8', NOW + 9 * HOUR),
        ],
      });
      const tasks = createDeviceTasks(rows, () => LATER);
      const services = titles.map((t, i) => ({
        ...remote(`r${i + 1}`, t),
        list: {name: 'Mirror', inbox: false},
      }));
      const fix = await tasks.repair!(services, []);
      expect(fix.found).toEqual(
        titles.map((_, i) => ({
          remoteId: `r${i + 1}`,
          localId: serviceTaskId(`r${i + 1}`),
        })),
      );
      const deleted = tables[TASKS].filter(t => t.deleted === 1).map(t => t.id);
      expect(deleted).toEqual(['30', '31', '32', '33', '34']);
      expect(tables[TASKS]).toHaveLength(12);
      expect(tables[TASKS].find(t => t.id === '30')).toMatchObject({
        lastModified: LATER,
        hasSync: 0,
      });
      const kept = (await tasks.list()).filter(t => !t.deleted);
      const linked = new Set(fix.found.map(f => f.localId));
      // Only the owner's two tasks stay tablet-only.
      expect(kept.filter(t => !linked.has(t.localId)).map(t => t.localId)).toEqual([
        'native9',
        'native8',
      ]);
      // A second repair finds the same pairs and deletes nothing more.
      const before = JSON.stringify(tables);
      const again = await tasks.repair!(services, fix.found.map(f => ({...f, fingerprint: ''})));
      expect(again).toEqual({moved: {}, found: []});
      expect(JSON.stringify(tables)).toBe(before);
    });

    test('a row whose taskId names its service task is found after a restart', async () => {
      const {rows} = provider();
      const tasks = createDeviceTasks(rows, () => NOW);
      const made = await tasks.create(open('Stretch'), habits, 'r1');
      const fix = await tasks.repair!([remote('r1', 'Stretched')], []);
      expect(fix).toEqual({
        moved: {},
        found: [{remoteId: 'r1', localId: made.localId}],
      });
    });

    test('a row names its service task by its id, in the old and the new form, and no other row does (#676)', async () => {
      const {rows} = provider();
      const tasks = createDeviceTasks(rows, () => NOW);
      const made = await tasks.create(open('Stretch'), habits, 'r1');
      const known = new Map([['r1', 1], ['r12', 1]]);
      const as = (localId: string) => ({...made, localId});
      expect(tasks.serviceIdOf!(made, known)).toBe('r1');
      expect(tasks.serviceIdOf!(as(serviceTaskId('r12')), known)).toBe('r12');
      expect(tasks.serviceIdOf!(as(serviceTaskId('r7')), known)).toBeNull();
      expect(tasks.serviceIdOf!(as('native1'), known)).toBeNull();
    });

    test('a row an earlier build pulled, whose taskId is the service id alone, is still found and kept (#676)', async () => {
      const {tables, rows} = provider({
        [TASKS]: [{...hidden('10', 'Stretch', 'native'), taskId: serviceTaskId('r1'), deleted: 0, hasSync: 1}],
      });
      const tasks = createDeviceTasks(rows, () => NOW);
      const fix = await tasks.repair!([remote('r1', 'Stretch'), remote('r12', 'Other')], []);
      expect(fix).toEqual({moved: {}, found: [{remoteId: 'r1', localId: serviceTaskId('r1')}]});
      expect(tables[TASKS][0].taskId).toBe(serviceTaskId('r1'));
      expect(tasks.fromService!((await tasks.list())[0])).toBe(true);
    });
  });
});

describe('removing what Account Sync wrote (#685)', () => {
  /**
   * The provider's rows, each counting the reads of its `field`. A scan of the table per item reads
   * it items × rows times: 705 tasks in 2,000 rows took 17 s on the tablet before the first update.
   */
  const countingReads = (rows: ContentRows, field: string) => {
    let reads = 0;
    const query = rows.query;
    rows.query = async (uri, where) =>
      (await query(uri, where)).map(r => {
        const {[field]: value, ...rest} = r;
        return Object.defineProperty(rest, field, {
          enumerable: true,
          get: () => {
            reads++;
            return value;
          },
        });
      });
    return () => reads;
  };

  /** 2,000 To-Do rows, the first 705 made from the service, each with a long detail. */
  const bigTable = (): Row[] =>
    Array.from({length: 2000}, (_, i) => ({
      id: i + 1,
      taskId: i < 705 ? serviceTaskId(`r${i}`) : `own${i}`,
      taskListId: null,
      title: `task ${i}`,
      detail: 'd'.repeat(1800),
      status: 'needsAction',
      lastModified: NOW,
      deleted: 0,
      hasSync: 0,
    }));

  test('705 tasks in a table of 2,000 are matched to their rows in one pass, not one table scan per task', async () => {
    const {rows} = provider({[TASKS]: bigTable()});
    const reads = countingReads(rows, 'taskId');
    const out = await removeImportedTasks(createDeviceTasks(rows, () => NOW), []);
    expect(out).toMatchObject({removed: 705, errors: []});
    expect(reads()).toBeLessThan(10 * 2000);
  });

  test('a pass that updates, moves and removes 705 tasks reads the table once, at its list, not once per task', async () => {
    const {tables, rows} = provider({[TASKS]: bigTable()});
    const reads = countingReads(rows, 'taskId');
    let tableReads = 0;
    const query = rows.query;
    rows.query = async (uri, where) => {
      if (uri === TASKS) {tableReads++;}
      return query(uri, where);
    };
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.list();
    for (let i = 0; i < 705; i++) {
      const localId = serviceTaskId(`r${i}`);
      if (i % 3 === 0) {
        await tasks.update(localId, {title: `edited ${i}`, detail: '', due: null, completed: false});
      } else if (i % 3 === 1) {
        await tasks.move!(localId, null);
      } else {
        await tasks.remove(localId);
      }
    }
    expect(tableReads).toBe(1);
    expect(reads()).toBeLessThan(10 * 2000);
    expect(tables[TASKS][0].title).toBe('edited 0');
    expect(tables[TASKS][2].deleted).toBe(1);
  });

  test('a task the pass made, or one the tablet made after the list, is still found', async () => {
    const {tables, rows} = provider();
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.list();
    const made = await tasks.create({title: 'new', detail: '', due: null, completed: false}, undefined, 'r1');
    await tasks.update(made.localId, {title: 'renamed', detail: '', due: null, completed: false});
    tables[TASKS].push({id: '900', taskId: 'tablet1', title: 'on the tablet', deleted: 0, status: 'needsAction'});
    await tasks.remove('tablet1');
    expect(tables[TASKS].map(r => [r.title, r.deleted])).toEqual([['renamed', 0], ['on the tablet', 1]]);
  });

  test('705 Calendar events are matched to their rows in one pass, not one scan per event', async () => {
    const {rows} = provider();
    const cal = createDeviceCalendar(rows, () => NOW);
    for (let i = 0; i < 705; i++) {
      await cal.create({...event, eventId: `g${i}`});
    }
    const reads = countingReads(rows, 'calendarId');
    expect(await removeCalendarRows(cal)).toEqual({removed: 705, errors: []});
    expect(reads()).toBeLessThan(10 * 705);
  });

  /** The provider with a count of the reads of one table. */
  const counted = (start: Record<string, Row[]>, uri: string) => {
    const p = provider(start);
    let reads = 0;
    const query = p.rows.query;
    p.rows.query = async (u, where) => {
      if (u === uri) {reads++;}
      return query(u, where);
    };
    return {...p, reads: () => reads};
  };

  test('500 To-Do tasks go from a fixed number of table reads, and the owner\'s own tasks stay', async () => {
    const {tables, rows, reads} = counted({}, TASKS);
    const tasks = createDeviceTasks(rows, () => NOW);
    for (let i = 0; i < 500; i++) {
      await tasks.create({title: `task ${i}`, detail: '', due: null, completed: false}, undefined, `r${i}`);
    }
    const mine = await tasks.create({title: 'my own', detail: '', due: null, completed: false});
    const before = reads();
    const steps: string[] = [];
    const out = await removeImportedTasks(tasks, [], (done, total) => steps.push(`${done}/${total}`));
    expect(out.removed).toBe(500);
    expect(out.errors).toEqual([]);
    expect(reads() - before).toBeLessThanOrEqual(2);
    expect(tables[TASKS].filter(r => r.deleted === 1)).toHaveLength(500);
    expect(tables[TASKS].find(r => r.taskId === mine.localId)?.deleted).toBe(0);
    expect(steps[0]).toBe('0/500');
    expect(steps[steps.length - 1]).toBe('500/500');
  });

  test('the Calendar reads Account Sync\'s rows once for the whole removal, and cancels each one', async () => {
    const {tables, rows, reads} = counted({}, EVENTS);
    const cal = createDeviceCalendar(rows, () => NOW);
    for (let i = 0; i < 50; i++) {
      await cal.create({...event, eventId: `g${i}`});
    }
    const before = reads();
    const out = await removeCalendarRows(cal);
    expect(out).toEqual({removed: 50, errors: []});
    // The repair and the listing read the table as before; the removal adds one read, not 50.
    expect(reads() - before).toBeLessThanOrEqual(3);
    expect(live(tables[EVENTS])).toEqual([]);
  });

  /** The provider with a log of its writes and of the removal's progress, in the order they ran. */
  const logged = () => {
    const p = provider();
    const log: string[] = [];
    const {update, updateIn} = p.rows;
    p.rows.update = async (uri, where, row) => {
      log.push('update');
      return update(uri, where, row);
    };
    p.rows.updateIn = async (uri, column, ids, row) => {
      log.push(`updateIn ${ids.length}`);
      return updateIn(uri, column, ids, row);
    };
    return {...p, log};
  };

  test('500 To-Do tasks go in three provider calls of at most 200 ids, and the count moves after each one', async () => {
    const {tables, rows, log} = logged();
    const tasks = createDeviceTasks(rows, () => NOW);
    for (let i = 0; i < 500; i++) {
      await tasks.create({title: `task ${i}`, detail: '', due: null, completed: false}, undefined, `r${i}`);
    }
    log.length = 0;
    const out = await removeImportedTasks(tasks, [], (done, total) => {
      if (done % 100 === 0) {log.push(`${done}/${total}`);}
    });
    expect(out).toMatchObject({removed: 500, errors: []});
    expect(log).toEqual([
      '0/500',
      'updateIn 200', '100/500', '200/500',
      'updateIn 200', '300/500', '400/500',
      'updateIn 100', '500/500',
    ]);
    expect(tables[TASKS].every(r => r.deleted === 1 && r.hasSync === 0 && r.lastModified === NOW)).toBe(true);
  });

  test('a call that changes fewer rows than it names fails only the tasks the table still holds', async () => {
    const {tables, rows} = provider();
    const tasks = createDeviceTasks(rows, () => NOW);
    const made: string[] = [];
    for (const r of ['r1', 'r2', 'r3']) {
      made.push((await tasks.create({title: `task ${r}`, detail: '', due: null, completed: false}, undefined, r)).localId);
    }
    // The provider skips the second row, as a row another writer holds would be skipped.
    const skipped = tables[TASKS][1].id;
    const {updateIn} = rows;
    rows.updateIn = async (uri, column, ids, row) => updateIn(uri, column, ids.filter(id => id !== skipped), row);
    const out = await removeImportedTasks(tasks, []);
    expect(out.removed).toBe(2);
    expect(out.errors).toEqual([`remove task r2: remove task ${made[1]} changed 2 of 3 rows`]);
    expect(out.links).toEqual([]);
  });

  test('a refused call fails each task it names, and the count still reaches the total', async () => {
    const {rows} = provider();
    const tasks = createDeviceTasks(rows, () => NOW);
    await tasks.create({title: 'task r1', detail: '', due: null, completed: false}, undefined, 'r1');
    rows.updateIn = async () => {
      throw new Error('the provider refused the update');
    };
    const steps: string[] = [];
    const out = await removeImportedTasks(tasks, [], (done, total) => steps.push(`${done}/${total}`));
    expect(out).toMatchObject({removed: 0, errors: ['remove task r1: the provider refused the update']});
    expect(steps).toEqual(['0/1', '1/1']);
  });

  test('the Calendar cancels every row of every event in one provider call, duplicates included', async () => {
    const {tables, rows, log} = logged();
    const cal = createDeviceCalendar(rows, () => NOW);
    for (let i = 0; i < 50; i++) {
      await cal.create({...event, eventId: `g${i}`});
    }
    await cal.create({...event, eventId: 'g0'});
    log.length = 0;
    expect(await removeCalendarRows(cal)).toEqual({removed: 50, errors: []});
    expect(log).toEqual(['updateIn 51']);
    expect(live(tables[EVENTS])).toEqual([]);
    expect(cal.takeWarnings()).toEqual(['event g0 had 2 tablet rows: removed them all']);
  });
});

test('a task pulled again after its removal gets a new row and id, its deleted row stays deleted, and later edits reach the new row (#676)', async () => {
  const {tables, rows} = provider();
  const tasks = createDeviceTasks(rows, () => NOW);
  const c = {title: 'Buy milk', detail: '', due: null, completed: false};
  const first = await tasks.create(c, undefined, 'r1');
  await removeImportedTasks(tasks, []);
  const again = await tasks.create(c, undefined, 'r1');
  expect(again.localId).toEqual(pulled('r1'));
  expect(again.localId).not.toBe(first.localId);
  expect(tables[TASKS].map(r => [r.taskId, r.deleted])).toEqual([
    [first.localId, 1],
    [again.localId, 0],
  ]);
  await tasks.update(again.localId, {...c, title: 'Buy oat milk'});
  expect((await tasks.list()).map(t => [t.title, t.deleted])).toEqual([
    ['Buy milk', true],
    ['Buy oat milk', false],
  ]);
  // «Remove What Account Sync Wrote» still proves the new row is its own after a restart.
  expect(tasks.fromService!((await tasks.list())[1])).toBe(true);
});
