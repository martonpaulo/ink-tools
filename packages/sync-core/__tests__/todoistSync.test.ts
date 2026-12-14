import {applySync, createTodoistProvider, refusalOf, todoistCache} from '../src';
import {fakeTodoist} from '../testing/todoist';

/** A fake `/sync` that answers each request with the next answer and logs what was asked (#680). */
function syncing(answers: unknown[], fail = new Set<number>(), status = 503) {
  const asked: {url: string; body: Record<string, unknown>}[] = [];
  const fetch = async (url: string, init: {method: string; headers: Record<string, string>; body?: string}) => {
    expect(init.headers.Authorization).toBe('Bearer t');
    asked.push({url: `${init.method} ${url}`, body: init.body ? JSON.parse(init.body) : {}});
    const n = asked.length - 1;
    if (fail.has(n)) return {ok: false, status, json: async () => ({}), text: async () => ''};
    return {ok: true, status: 200, json: async () => answers[n], text: async () => ''};
  };
  return {asked, fetch};
}

const task = (id: string, content: string, extra: Record<string, unknown> = {}) => ({id, content, project_id: 'p1', ...extra});
const inbox = {id: 'p1', name: 'Inbox', inbox_project: true};

describe('Todoist incremental sync (#680)', () => {
  test('reads in full once, then asks only for the changes since its token', async () => {
    const {asked, fetch} = syncing([
      {sync_token: 's1', full_sync: true, items: [task('1', 'Buy milk'), task('2', 'Call the bank')], projects: [inbox]},
      {sync_token: 's2', full_sync: false, items: [task('2', 'Call the bank today'), task('3', 'New')], projects: []},
    ]);
    const cache = todoistCache();
    const provider = createTodoistProvider({token: 't', fetch, cache});
    expect((await provider.list()).map(t => t.title)).toEqual(['Buy milk', 'Call the bank']);
    expect((await provider.list()).map(t => t.title)).toEqual(['Buy milk', 'Call the bank today', 'New']);
    expect(asked.map(a => a.url)).toEqual(['POST https://api.todoist.com/api/v1/sync', 'POST https://api.todoist.com/api/v1/sync']);
    expect(asked.map(a => a.body)).toEqual([
      {sync_token: '*', resource_types: ['items', 'projects']},
      {sync_token: 's1', resource_types: ['items', 'projects']},
    ]);
  });

  test('a deleted or completed task and a deleted project leave the cache', () => {
    const cache = todoistCache();
    applySync(cache, {sync_token: 's1', full_sync: true, items: [task('1', 'a'), task('2', 'b'), task('3', 'c')], projects: [inbox, {id: 'p2', name: 'Home'}]});
    applySync(cache, {sync_token: 's2', items: [task('1', 'a', {is_deleted: true}), task('2', 'b', {checked: true})], projects: [{id: 'p2', name: 'Home', is_deleted: true}]});
    expect([...cache.items.keys()]).toEqual(['3']);
    expect([...cache.projects.keys()]).toEqual(['p1']);
    expect(cache.syncToken).toBe('s2');
  });

  test('a full sync replaces what the cache held', () => {
    const cache = todoistCache();
    applySync(cache, {sync_token: 's1', full_sync: true, items: [task('1', 'a')], projects: [inbox]});
    applySync(cache, {sync_token: 's2', full_sync: true, items: [task('2', 'b')], projects: []});
    expect([...cache.items.keys()]).toEqual(['2']);
    expect(cache.projects.size).toBe(0);
  });

  test('an offline pass fails closed: the cache and its token stay, and the next pass asks again from them', async () => {
    const {asked, fetch} = syncing(
      [
        {sync_token: 's1', full_sync: true, items: [task('1', 'Buy milk')], projects: [inbox]},
        null,
        {sync_token: 's2', items: [], projects: []},
      ],
      new Set([1]),
    );
    const cache = todoistCache();
    const provider = createTodoistProvider({token: 't', fetch, cache});
    await provider.list();
    await expect(provider.list()).rejects.toThrow(/HTTP 503/);
    expect(cache.syncToken).toBe('s1');
    expect([...cache.items.keys()]).toEqual(['1']);
    expect((await provider.list()).map(t => t.title)).toEqual(['Buy milk']);
    expect(asked[2].body.sync_token).toBe('s1');
  });

  test('an answer with no token is refused and changes nothing', () => {
    const cache = todoistCache();
    applySync(cache, {sync_token: 's1', full_sync: true, items: [task('1', 'a')], projects: []});
    expect(() => applySync(cache, {full_sync: true, items: [], projects: []})).toThrow(/sync_token/);
    expect([...cache.items.keys()]).toEqual(['1']);
  });

  test('another token starts over with a full read', async () => {
    const cache = todoistCache();
    applySync(cache, {sync_token: 's9', full_sync: true, items: [task('9', 'old account')], projects: []});
    cache.account = 'other';
    const {asked, fetch} = syncing([{sync_token: 's1', full_sync: true, items: [task('1', 'a')], projects: [inbox]}]);
    const provider = createTodoistProvider({token: 't', fetch, cache});
    expect((await provider.list()).map(t => t.remoteId)).toEqual(['1']);
    expect(asked[0].body.sync_token).toBe('*');
  });

  test('the lists come from the same cache, subprojects named with their parent', async () => {
    const {fetch} = syncing([{sync_token: 's1', full_sync: true, items: [], projects: [inbox, {id: 'p2', name: 'Casa'}, {id: 'p3', name: 'Cozinha', parent_id: 'p2'}]}]);
    const provider = createTodoistProvider({token: 't', fetch, cache: todoistCache()});
    expect((await provider.lists!()).map(l => l.name)).toEqual(['Inbox', 'Casa', 'Casa ❯ Cozinha']);
  });

  test('a pass with no change makes one small request (#764)', async () => {
    const {asked, fetch} = syncing([
      {sync_token: 's1', full_sync: true, items: [task('1', 'a')], projects: [inbox]},
      {sync_token: 's2', items: [], projects: []},
    ]);
    const provider = createTodoistProvider({token: 't', fetch, cache: todoistCache()});
    await provider.list();
    await provider.list();
    expect(asked).toHaveLength(2);
    expect(asked[1].body.sync_token).toBe('s1');
  });

  test('a refused token reads in full once in the same pass (#764)', async () => {
    const {asked, fetch} = syncing(
      [
        {sync_token: 's1', full_sync: true, items: [task('1', 'a')], projects: [inbox]},
        null,
        {sync_token: 's5', full_sync: true, items: [task('2', 'b')], projects: [inbox]},
      ],
      new Set([1]),
      400,
    );
    const cache = todoistCache();
    const provider = createTodoistProvider({token: 't', fetch, cache});
    await provider.list();
    expect((await provider.list()).map(t => t.remoteId)).toEqual(['2']);
    expect(asked.map(a => a.body.sync_token)).toEqual(['*', 's1', '*']);
    expect(cache.syncToken).toBe('s5');
  });

  test('a second refusal throws, so a pass never loops (#764)', async () => {
    const {asked, fetch} = syncing([{sync_token: 's1', full_sync: true, items: [], projects: [inbox]}, null, null], new Set([1, 2]), 400);
    const cache = todoistCache();
    const provider = createTodoistProvider({token: 't', fetch, cache});
    await provider.list();
    await expect(provider.list()).rejects.toThrow(/HTTP 400/);
    expect(asked).toHaveLength(3);
    expect(cache.syncToken).toBe('s1');
  });

  test('a rate or sign-in answer is not a refused token: no full read (#764)', async () => {
    for (const status of [401, 403, 429]) {
      const {asked, fetch} = syncing([{sync_token: 's1', full_sync: true, items: [], projects: [inbox]}, null], new Set([1]), status);
      const provider = createTodoistProvider({token: 't', fetch, cache: todoistCache()});
      await provider.list();
      await expect(provider.list()).rejects.toThrow(`HTTP ${status}`);
      expect(asked).toHaveLength(2);
    }
  });
});

describe('a task made from the tablet (#676)', () => {
  const made = () => {
    const todoist = fakeTodoist({projects: [inbox, {id: 'p2', name: 'Home'}]});
    return {todoist, provider: createTodoistProvider({token: 't', fetch: todoist.fetch})};
  };
  const content = {title: 'Pay rent', detail: '', due: null, completed: false};

  test('is made in its project by the create itself, with no move', async () => {
    const {todoist, provider} = made();
    const task = await provider.create(content, 'p2');
    expect(todoist.log.commands.map(c => c.type)).toEqual(['item_add']);
    expect(todoist.log.commands[0].args).toMatchObject({content: 'Pay rent', project_id: 'p2'});
    expect(todoist.items.get(task.remoteId)).toMatchObject({content: 'Pay rent', project_id: 'p2'});
  });

  test('a done task is closed in the same request, by its temporary id', async () => {
    const {todoist, provider} = made();
    const task = await provider.create({...content, completed: true}, 'p2');
    expect(todoist.log.requests.filter(r => r.startsWith('POST'))).toHaveLength(1);
    expect(todoist.items.get(task.remoteId)?.checked).toBe(true);
  });

  test('a project at its task cap refuses it as a full list, and nothing was made', async () => {
    const {todoist, provider} = made();
    todoist.refuseNext('item_add', {error_tag: 'MAX_ITEMS_LIMIT_REACHED', http_code: 403, error: 'Maximum number of items per project limit reached'});
    const error = await provider.create(content, 'p2').catch(e => e);
    expect(refusalOf(error)).toBe('listFull');
    expect(error.message).toBe('Todoist refused item_add: Maximum number of items per project limit reached: the project holds the most tasks Todoist allows');
    expect(todoist.open()).toEqual([]);
  });

  test('another refusal stays a plain failure', async () => {
    const {todoist, provider} = made();
    todoist.refuseNext('item_add', {error_tag: 'FORBIDDEN', http_code: 403, error: 'Forbidden'});
    const error = await provider.create(content, 'p2').catch(e => e);
    expect(refusalOf(error)).toBeUndefined();
    expect(error.message).toBe('Todoist refused item_add: Forbidden');
  });
});


describe('a link in a task or project name (#856)', () => {
  const link = '[Buy the ticket](https://www.example.com/offers/long/path)';

  async function pulled() {
    const todoist = fakeTodoist({projects: [{id: 'p1', name: 'Inbox', inbox_project: true}], items: [{id: 't1', content: link, project_id: 'p1'}]});
    const provider = createTodoistProvider({token: 't', fetch: todoist.fetch});
    const [task] = await provider.list();
    return {todoist, provider, task};
  }

  test('an edit of the title on the tablet keeps the link in Todoist', async () => {
    const {todoist, provider, task} = await pulled();
    expect(task.title).toBe('Buy the ticket (example.com)');
    await provider.update('t1', {...task, title: 'Buy two tickets (example.com)'});
    expect(todoist.items.get('t1')?.content).toBe('[Buy two tickets](https://www.example.com/offers/long/path)');
  });

  test('an untouched title sends no change to Todoist', async () => {
    const {todoist, provider, task} = await pulled();
    await provider.update('t1', task);
    expect(todoist.log.commands).toEqual([]);
    expect(todoist.items.get('t1')?.content).toBe(link);
  });
});
