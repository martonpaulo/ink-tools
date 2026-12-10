import {createTodoistProvider, todoistCache} from '../src';
import services from '../src/services.json';

/** A fake Todoist that answers each request with the next answer and logs the URLs asked (#813). */
function answering(answers: unknown[]) {
  const asked: string[] = [];
  const fetch = async (url: string, init: {method: string}) => {
    asked.push(`${init.method} ${url}`);
    const body = answers[asked.length - 1];
    return {ok: true, status: 200, json: async () => body, text: async () => ''};
  };
  return {asked, fetch};
}

const NOW = Date.parse('2026-12-10T12:00:00Z');
const done = (id: string, content: string, extra: Record<string, unknown> = {}) => ({id, content, checked: true, project_id: 'p1', ...extra});
const COMPLETED = 'GET https://api.todoist.com/api/v1/tasks/completed/by_completion_date?';

describe('the done tasks among linked ids, for Verify Sync (#813)', () => {
  test('one page answers every id in one request, inside the window the SDK allows', async () => {
    const {asked, fetch} = answering([{items: [done('1', 'a'), done('2', 'b'), done('9', 'not linked')], next_cursor: null}]);
    const provider = createTodoistProvider({token: 't', fetch});
    const {tasks, unread} = await provider.doneAmong!(['1', '2'], NOW);
    expect(tasks.map(t => [t.remoteId, t.title, t.completed])).toEqual([['1', 'a', true], ['2', 'b', true]]);
    expect(unread).toEqual([]);
    expect(asked).toHaveLength(1);
    const query = new URLSearchParams(asked[0].slice(COMPLETED.length));
    expect(asked[0].startsWith(COMPLETED)).toBe(true);
    expect(query.get('limit')).toBe(String(services.todoistDonePageSize));
    expect(Date.parse(query.get('until')!) - Date.parse(query.get('since')!)).toBe(services.todoistDoneWindowDays * 86400000);
  });

  test('a second page is asked by its cursor, and only until every id is found', async () => {
    const {asked, fetch} = answering([
      {items: [done('1', 'a')], next_cursor: 'c1'},
      {items: [done('2', 'b')], next_cursor: 'c2'},
    ]);
    const provider = createTodoistProvider({token: 't', fetch});
    const {tasks} = await provider.doneAmong!(['1', '2'], NOW);
    expect(tasks.map(t => t.remoteId)).toEqual(['1', '2']);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain('cursor=c1');
  });

  test('an id the window does not answer is read by itself; a gone one is in neither list', async () => {
    const {asked, fetch} = answering([{items: [], next_cursor: null}, done('1', 'older'), null]);
    const provider = createTodoistProvider({token: 't', fetch});
    const {tasks, unread} = await provider.doneAmong!(['1', '2'], NOW);
    expect(tasks.map(t => t.title)).toEqual(['older']);
    expect(unread).toEqual([]);
    expect(asked.slice(1)).toEqual(['GET https://api.todoist.com/api/v1/tasks/1', 'GET https://api.todoist.com/api/v1/tasks/2']);
  });

  test('past the read cap, the ids are unread, never gone, and no more requests go out', async () => {
    const ids = Array.from({length: services.todoistDoneReadsMax + 3}, (_, i) => String(i + 1));
    const {asked, fetch} = answering([{items: [], next_cursor: null}, ...ids.map(id => done(id, `t${id}`))]);
    const provider = createTodoistProvider({token: 't', fetch});
    const {tasks, unread} = await provider.doneAmong!(ids, NOW);
    expect(tasks).toHaveLength(services.todoistDoneReadsMax);
    expect(unread).toEqual(ids.slice(services.todoistDoneReadsMax));
    expect(asked).toHaveLength(1 + services.todoistDoneReadsMax);
  });

  test('the pages stop at their cap even when Todoist offers more', async () => {
    const pages = Array.from({length: services.todoistDonePagesMax}, (_, i) => ({items: [], next_cursor: `c${i}`}));
    // After the last page allowed, the one id is read by itself, and Todoist answers it as gone.
    const {asked, fetch} = answering([...pages, null]);
    const provider = createTodoistProvider({token: 't', fetch});
    const {tasks, unread} = await provider.doneAmong!(['a'], NOW);
    expect(asked.filter(url => url.startsWith(COMPLETED))).toHaveLength(services.todoistDonePagesMax);
    expect(asked).toHaveLength(services.todoistDonePagesMax + 1);
    expect([tasks, unread]).toEqual([[], []]);
  });

  test('a subtask takes its parent name from the cache, with no request for it', async () => {
    const cache = todoistCache();
    cache.items.set('p', {id: 'p', content: 'Parent'});
    const {asked, fetch} = answering([{items: [done('1', 'child', {parent_id: 'p'})], next_cursor: null}]);
    const provider = createTodoistProvider({token: 't', fetch, cache});
    const {tasks} = await provider.doneAmong!(['1'], NOW);
    expect(tasks[0].title).toContain('Parent');
    expect(asked).toHaveLength(1);
  });
});
