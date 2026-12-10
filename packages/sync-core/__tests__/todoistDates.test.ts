import {createTodoistProvider, fromTodoist, localDate, toTodoistBody, updateBody} from '../src';
import {okCommands} from '../testing/todoist';

type Due = {date?: string; datetime?: string; is_recurring?: boolean};
const content = (over: Partial<{title: string; detail: string; due: number | null; completed: boolean}> = {}) => ({
  title: 'Pay rent',
  detail: '',
  due: null,
  completed: false,
  ...over,
});
const raw = (due: Due | null, over: Record<string, unknown> = {}) => ({id: '7', content: 'Pay rent', description: '', checked: false, due, ...over});

// packages/jest.config.js runs the suite west of UTC, where a date-only due read as UTC midnight
// showed the day before (#679).
test('the zone is west of UTC', () => {
  expect(new Date(Date.UTC(2026, 11, 1, 0)).getDate()).toBe(30);
});

test('bug 1: a date-only Todoist task shows its own day on the tablet', () => {
  const due = fromTodoist(raw({date: '2026-12-01'})).due as number;
  expect(localDate(due)).toBe('2026-12-01');
  expect(new Date(due).getHours()).toBe(12);
});

test('bug 2: a tablet date goes to Todoist as the local day, with no time', () => {
  // Confirmed at 22:30 local, already the next day in UTC.
  const late = new Date(2026, 11, 1, 22, 30).getTime();
  expect(toTodoistBody(content({due: late}))).toEqual({content: 'Pay rent', description: '', due: {date: '2026-12-01'}});
  expect(updateBody(raw({date: '2026-11-28'}), content({due: late}))).toEqual({due: {date: '2026-12-01'}});
});

test('bug 2: a timed Todoist task moved one day on the tablet keeps its time of day', () => {
  const before = raw({datetime: '2026-12-01T17:15:00Z'}); // 14:15 local
  const moved = new Date(2026, 11, 2, 9, 41).getTime();
  const body = updateBody(before, content({due: moved}));
  expect(body).toEqual({due: {date: '2026-12-02T17:15:00Z'}});
  // API v1 writes the time in `date` itself.
  expect(updateBody(raw({date: '2026-12-01T17:15:00Z'}), content({due: moved}))).toEqual({due: {date: '2026-12-02T17:15:00Z'}});
});

test('the due is sent only when its local day changed', () => {
  const sameDay = new Date(2026, 11, 1, 8).getTime();
  expect(updateBody(raw({date: '2026-12-01'}), content({due: sameDay}))).toEqual({});
  expect(updateBody(raw({date: '2026-12-01'}), content({due: null}))).toEqual({due: null});
  expect(updateBody(raw(null), content({due: null}))).toEqual({});
  expect(updateBody(raw(null), content({title: 'Pay rent today', detail: 'by card'}))).toEqual({content: 'Pay rent today', description: 'by card'});
});

test('bug 4: a recurring task never gets a due, and completing it is close alone', async () => {
  const recurring = raw({date: '2026-12-01', is_recurring: true});
  const otherDay = new Date(2026, 11, 5, 10).getTime();
  expect(updateBody(recurring, content({due: otherDay}))).toEqual({});
  expect(updateBody(recurring, content({due: null, title: 'Pay the rent'}))).toEqual({content: 'Pay the rent'});

  const calls: string[] = [];
  const provider = createTodoistProvider({
    token: 't',
    fetch: async (url, init) => {
      calls.push(`${init.method} ${url} ${init.body ?? ''}`.trim());
      return url.endsWith('/sync') ? okCommands(init) : {ok: true, status: 200, json: async () => recurring, text: async () => ''};
    },
    newId: () => 'u1',
  });
  const done = await provider.update('7', content({due: fromTodoist(recurring).due, completed: true}));
  expect(calls).toEqual([
    'GET https://api.todoist.com/api/v1/tasks/7',
    'POST https://api.todoist.com/api/v1/sync {"commands":[{"type":"item_close","args":{"id":"7"},"uuid":"u1"}]}',
  ]);
  expect(done?.completed).toBe(true);
});

describe('the Dates rows (#680)', () => {
  const day10 = new Date(2026, 11, 10, 9).getTime();

  test('deadline only: the tablet shows the deadline day and moving it sets the due, keeping the deadline', () => {
    const before = raw(null, {deadline: {date: '2026-12-05'}});
    expect(localDate(fromTodoist(before).due as number)).toBe('2026-12-05');
    expect(updateBody(before, content({due: fromTodoist(before).due}))).toEqual({});
    expect(updateBody(before, content({due: day10}))).toEqual({due: {date: '2026-12-10'}});
    // Clearing the date sends nothing: the deadline stays and shows again.
    expect(updateBody(before, content({due: null}))).toEqual({});
  });

  test('date and deadline: the tablet shows the date and moving it moves the due', () => {
    const before = raw({date: '2026-12-03'}, {deadline: {date: '2026-12-05'}});
    expect(localDate(fromTodoist(before).due as number)).toBe('2026-12-03');
    expect(updateBody(before, content({due: day10}))).toEqual({due: {date: '2026-12-10'}});
  });

  test('a time in another zone shows the right local day and moves keeping its time', () => {
    // 01:30 in UTC on 2 December is still 1 December in the test zone (UTC-3).
    const before = raw({date: '2026-12-02T01:30:00Z', timezone: 'Europe/London'} as Due);
    expect(localDate(fromTodoist(before).due as number)).toBe('2026-12-01');
    expect(updateBody(before, content({due: day10}))).toEqual({due: {date: '2026-12-11T01:30:00Z'}});
  });

  test('no date: a new tablet date goes as a date only', () => {
    expect(updateBody(raw(null), content({due: day10}))).toEqual({due: {date: '2026-12-10'}});
  });
});

describe('comments, attachments and the assignee (#680)', () => {
  const tasks = [
    {id: '1', content: 'Plain', note_count: 0},
    {id: '2', content: 'Discussed', note_count: 3},
    {id: '3', content: 'Mine', responsible_uid: '42'},
    {id: '4', content: 'Theirs', responsible_uid: '99'},
  ];
  const comments = [{content: 'see this'}, {content: '', file_attachment: {file_name: 'a.pdf'}}, {content: 'and', file_attachment: {}}];

  function provider(calls: string[]) {
    return createTodoistProvider({
      token: 't',
      fetch: async (url, init) => {
        const path = url.replace('https://api.todoist.com/api/v1', '');
        calls.push(`${init.method} ${path}`);
        const body =
          path === '/projects' ? {results: []}
            : path === '/tasks' ? {results: tasks}
              : path === '/user' ? {id: 42, email: 'person@example.com'}
                : path.startsWith('/comments') ? {results: comments}
                  : tasks.find(t => path === `/tasks/${t.id}`);
        return {ok: true, status: 200, json: async () => body, text: async () => ''};
      },
    });
  }

  test('counts are read only for tasks with comments, and only own or unassigned tasks are listed', async () => {
    const calls: string[] = [];
    const listed = await provider(calls).list();
    expect(listed.map(t => t.title)).toEqual(['Plain', 'Discussed 🗨2 📎2', 'Mine']);
    expect(calls).toEqual(['GET /projects', 'GET /tasks', 'GET /comments?task_id=2', 'GET /user']);
  });

  test('a task assigned to someone else reads as gone and is never written', async () => {
    const calls: string[] = [];
    const p = provider(calls);
    expect(await p.get('4')).toBeNull();
    expect(await p.update('4', content({title: 'Theirs edited'}))).toBeNull();
    expect(calls.filter(c => c.startsWith('POST'))).toEqual([]);
    expect((await p.get('2'))?.title).toBe('Discussed 🗨2 📎2');
  });
});
