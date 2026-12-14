import {okCommands} from '../testing/todoist';
/** The Lists and projects rows of #680: lists and task moves both ways. */
import {
  DeviceList,
  DeviceTask,
  DeviceTaskStore,
  ListLink,
  RemoteList,
  RemoteTask,
  TaskContent,
  TaskLink,
  TaskProvider,
  createTodoistProvider,
  fingerprint,
  syncTasks,
} from '../src';
import {projectLists} from '../src/todoist';

const c = (title: string): TaskContent => ({title, detail: '', due: null, completed: false});
const INBOX: RemoteList = {remoteId: 'in', name: 'Inbox', own: 'Inbox', inbox: true};
const SEND = {sendTabletOnly: true};
const PULL = {sendTabletOnly: false};

function world(remoteLists: RemoteList[], deviceLists: DeviceList[], remote: RemoteTask[] = [], device: DeviceTask[] = []) {
  const log: string[] = [];
  let n = 1;
  const listOf = (id: string) => [INBOX, ...remoteLists].find(l => l.remoteId === id)!;
  const provider: TaskProvider = {
    list: async () => remote,
    get: async id => remote.find(t => t.remoteId === id) ?? null,
    create: async (x, listId) => {
      const t = {...x, remoteId: `r${n++}`, modified: 1, list: listId ? listOf(listId) : INBOX};
      remote.push(t);
      log.push(`create remote ${x.title}${listId ? ` in ${listOf(listId).name}` : ''}`);
      return t;
    },
    update: async (id, x) => Object.assign(remote.find(t => t.remoteId === id)!, x),
    remove: async id => {
      log.push(`remove remote ${id}`);
    },
    lists: async () => [INBOX, ...remoteLists],
    createList: async name => {
      const l = {remoteId: `made${n++}`, name, own: name, inbox: false};
      remoteLists.push(l);
      log.push(`create project ${name}`);
      return l;
    },
    renameList: async (id, name) => {
      log.push(`rename project ${id} ${name}`);
    },
    archiveList: async id => {
      log.push(`archive project ${id}`);
    },
    move: async (id, listId) => {
      remote.find(t => t.remoteId === id)!.list = listOf(listId);
      log.push(`move remote ${id} ${listOf(listId).name}`);
    },
  };
  const store: DeviceTaskStore = {
    list: async () => device,
    create: async (x, list) => {
      const t = {...x, localId: `l${n++}`, modified: 1, deleted: false, list: list && !list.inbox ? list.name : null};
      device.push(t);
      return t;
    },
    update: async (id, x) => Object.assign(device.find(t => t.localId === id)!, x),
    remove: async id => {
      device.find(t => t.localId === id)!.deleted = true;
      log.push(`remove local ${id}`);
    },
    lists: async () => deviceLists,
    createList: async name => {
      const l = {localId: `made${n++}`, name, deleted: false, modified: 1};
      deviceLists.push(l);
      log.push(`create list ${name}`);
      return l;
    },
    renameList: async (id, name) => {
      deviceLists.find(l => l.localId === id)!.name = name;
      log.push(`rename list ${id} ${name}`);
    },
    removeList: async id => {
      log.push(`remove list ${id}`);
    },
    move: async (id, list) => {
      device.find(t => t.localId === id)!.list = list;
      log.push(`move local ${id} ${list}`);
    },
  };
  return {provider, store, log};
}

const P = (remoteId: string, own: string, parent?: string): RemoteList => ({
  remoteId,
  own,
  inbox: false,
  name: parent ? `${parent} ❯ ${own}` : own,
  ...(parent ? {parent} : {}),
});
const G = (localId: string, name: string, deleted = false): DeviceList => ({localId, name, deleted, modified: 5});
const pair = (remoteId: string, localId: string, name: string): ListLink => ({remoteId, localId, name});

test('create: a project reaches the tablet and a tablet list reaches Todoist as a top-level project', async () => {
  const w = world([P('p1', 'Casa')], [G('g1', 'Viagem')]);
  const out = await syncTasks(w.provider, w.store, [], SEND, []);
  expect(out.errors).toEqual([]);
  expect(w.log).toEqual(['create list Casa', 'create project Viagem']);
  expect(out.listLinks.map(l => l.name).sort()).toEqual(['Casa', 'Viagem']);
  expect(out.lists).toEqual([{change: 'added', name: 'Casa'}, {change: 'added', name: 'Viagem'}]);
  expect(Object.values(out.counts).every(n => n === 0)).toBe(true);
});

test('create: an unpaired list of the same name on both sides is paired, not made twice', async () => {
  const w = world([P('p1', 'Casa')], [G('g1', 'Casa')]);
  const out = await syncTasks(w.provider, w.store, [], SEND, []);
  expect(w.log).toEqual([]);
  expect(out.listLinks).toEqual([pair('p1', 'g1', 'Casa')]);
});

test('a project inside a project is one tablet list named with its parent', () => {
  const lists = projectLists([
    {id: '1', name: 'Casa'},
    {id: '2', name: 'Cozinha', parent_id: '1'},
    {id: '3', name: 'Old', is_archived: true},
  ]);
  expect(lists.map(l => l.name)).toEqual(['Casa', 'Casa ❯ Cozinha']);
  expect(lists[1]).toMatchObject({own: 'Cozinha', parent: 'Casa'});
});

test('rename on Todoist renames the tablet list', async () => {
  const w = world([P('p1', 'Lar')], [G('g1', 'Casa')]);
  const out = await syncTasks(w.provider, w.store, [], PULL, [pair('p1', 'g1', 'Casa')]);
  expect(w.log).toEqual(['rename list g1 Lar']);
  expect(out.listLinks).toEqual([pair('p1', 'g1', 'Lar')]);
  expect(out.lists).toEqual([{change: 'renamed', name: 'Casa'}]);
  expect(Object.values(out.counts).every(n => n === 0)).toBe(true);
});

test('rename on the tablet renames the project; for a subproject only its last segment', async () => {
  const w = world([P('p1', 'Casa'), P('p2', 'Cozinha', 'Casa')], [G('g1', 'Lar'), G('g2', 'Casa ❯ Copa')]);
  const out = await syncTasks(w.provider, w.store, [], PULL, [pair('p1', 'g1', 'Casa'), pair('p2', 'g2', 'Casa ❯ Cozinha')]);
  expect(w.log).toEqual(['rename project p1 Lar', 'rename project p2 Copa']);
  expect(out.listLinks.map(l => l.name)).toEqual(['Lar', 'Casa ❯ Copa']);
  expect(out.lists.map(l => l.change)).toEqual(['renamed', 'renamed']);
  expect(Object.values(out.counts).every(n => n === 0)).toBe(true);
});

test('a changed path prefix is ignored and restored', async () => {
  const w = world([P('p2', 'Cozinha', 'Casa')], [G('g2', 'Lar ❯ Cozinha')]);
  await syncTasks(w.provider, w.store, [], PULL, [pair('p2', 'g2', 'Casa ❯ Cozinha')]);
  expect(w.log).toEqual(['rename list g2 Casa ❯ Cozinha']);
});

test('delete project: the list leaves the tablet, and its tasks with it', async () => {
  const base = c('Lavar');
  const w = world([], [G('g1', 'Casa')], [], [{...base, localId: 'l1', modified: 1, deleted: false, list: 'Casa'}]);
  const links: TaskLink[] = [{remoteId: 'r1', localId: 'l1', fingerprint: fingerprint(base), list: 'Casa'}];
  const out = await syncTasks(w.provider, w.store, links, PULL, [pair('p1', 'g1', 'Casa')]);
  expect(w.log).toEqual(['remove list g1', 'remove local l1']);
  expect(out.listLinks).toEqual([]);
  // Its one task was deleted with the project, so none is left with no list.
  expect(out.lists).toEqual([{change: 'removed', name: 'Casa', tasks: 0}]);
  expect(out.counts.removedLocal).toBe(1);
});

test('delete project: the tasks it leaves on the tablet with no list are counted (#857)', async () => {
  const w = world([], [G('g1', 'Casa')], [], [{...c('Lavar'), localId: 'l1', modified: 1, deleted: false, list: 'Casa'}]);
  const out = await syncTasks(w.provider, w.store, [], PULL, [pair('p1', 'g1', 'Casa')]);
  expect(out.lists).toEqual([{change: 'removed', name: 'Casa', tasks: 1}]);
});

test('delete list on the tablet: the project is archived and its tasks are never deleted', async () => {
  const base = c('Lavar');
  const casa = P('p1', 'Casa');
  const remote = [{...base, remoteId: 'r1', modified: 1, list: casa}];
  const device = [{...base, localId: 'l1', modified: 1, deleted: true}];
  const w = world([casa], [G('g1', 'Casa', true)], remote, device);
  const links: TaskLink[] = [{remoteId: 'r1', localId: 'l1', fingerprint: fingerprint(base), list: 'Casa'}];
  const out = await syncTasks(w.provider, w.store, links, PULL, [pair('p1', 'g1', 'Casa')]);
  expect(w.log).toEqual(['archive project p1']);
  expect(out.links).toEqual([]);
  expect(out.listLinks).toEqual([]);
  expect(out.lists).toEqual([{change: 'archived', name: 'Casa'}]);
  expect(Object.values(out.counts).every(n => n === 0)).toBe(true);
});

test('move a task on either side moves it on the other; no list is the Inbox', async () => {
  const base = c('Lavar');
  const casa = P('p1', 'Casa');
  const remote = [
    {...base, remoteId: 'r1', modified: 1, list: INBOX},
    {...base, remoteId: 'r2', modified: 1, list: casa},
  ];
  const device = [
    {...base, localId: 'l1', modified: 1, deleted: false, list: 'Casa'},
    {...base, localId: 'l2', modified: 1, deleted: false, list: null},
  ];
  const w = world([casa], [G('g1', 'Casa')], remote, device);
  const links: TaskLink[] = [
    {remoteId: 'r1', localId: 'l1', fingerprint: fingerprint(base), list: null}, // moved on the tablet
    {remoteId: 'r2', localId: 'l2', fingerprint: fingerprint(base), list: null}, // moved on Todoist
  ];
  const out = await syncTasks(w.provider, w.store, links, PULL, [pair('p1', 'g1', 'Casa')]);
  expect(w.log).toEqual(['move remote r1 Casa', 'move local l2 Casa']);
  expect(out.links.map(l => l.list)).toEqual(['Casa', 'Casa']);

  device[0].list = null;
  const back = world([casa], [G('g1', 'Casa')], remote, device);
  await syncTasks(back.provider, back.store, out.links, PULL, out.listLinks);
  expect(back.log).toEqual(['move remote r1 Inbox']);
});

test('a task moved to another list on each side: the later move wins and the log keeps the older list (#769)', async () => {
  const base = c('Lavar');
  const casa = P('p1', 'Casa');
  const obra = P('p2', 'Obra');
  const lists = () => [pair('p1', 'g1', 'Casa'), pair('p2', 'g2', 'Obra')];
  const link: TaskLink = {remoteId: 'r1', localId: 'l1', fingerprint: fingerprint(base), list: null};
  const run = async (tabletAt: number, serviceAt: number) => {
    const remote = [{...base, remoteId: 'r1', modified: serviceAt, list: obra}];
    const device = [{...base, localId: 'l1', modified: tabletAt, deleted: false, list: 'Casa'}];
    const w = world([casa, obra], [G('g1', 'Casa'), G('g2', 'Obra')], remote, device);
    const out = await syncTasks(w.provider, w.store, [link], PULL, lists());
    return {log: w.log, out};
  };

  const tablet = await run(9, 5);
  expect(tablet.log).toEqual(['move remote r1 Casa']);
  expect(tablet.out.links[0].list).toBe('Casa');
  expect(tablet.out.warnings).toEqual([`Changed on both sides: kept the tablet's list of "Lavar"; the service's was "Obra"`]);

  const service = await run(5, 5);
  expect(service.log).toEqual(['move local l1 Obra']);
  expect(service.out.links[0].list).toBe('Obra');
  expect(service.out.warnings).toEqual([`Changed on both sides: kept the service's list of "Lavar"; the tablet's was "Casa"`]);
});

test('a task moved out of every list on one side and into another on the other: no list is a value the log names (#769)', async () => {
  const base = c('Lavar');
  const casa = P('p1', 'Casa');
  const obra = P('p2', 'Obra');
  const remote = [{...base, remoteId: 'r1', modified: 9, list: obra}];
  const device = [{...base, localId: 'l1', modified: 5, deleted: false, list: null}];
  const w = world([casa, obra], [G('g1', 'Casa'), G('g2', 'Obra')], remote, device);
  const link: TaskLink = {remoteId: 'r1', localId: 'l1', fingerprint: fingerprint(base), list: 'Casa'};
  const out = await syncTasks(w.provider, w.store, [link], PULL, [pair('p1', 'g1', 'Casa'), pair('p2', 'g2', 'Obra')]);
  expect(w.log).toEqual(['move local l1 Obra']);
  expect(out.warnings).toEqual([`Changed on both sides: kept the service's list of "Lavar"; the tablet's was no list`]);
});

test('a new tablet task in a list is made in its project in one request, never in the Inbox first (#676); a link made before #680 takes the list with no move', async () => {
  const casa = P('p1', 'Casa');
  const w = world([casa], [G('g1', 'Casa')], [{...c('old'), remoteId: 'r0', modified: 1, list: casa}], [
    {...c('new'), localId: 'l1', modified: 1, deleted: false, list: 'Casa'},
    {...c('old'), localId: 'l0', modified: 1, deleted: false, list: null},
  ]);
  const out = await syncTasks(w.provider, w.store, [{remoteId: 'r0', localId: 'l0', fingerprint: fingerprint(c('old'))}], SEND, [pair('p1', 'g1', 'Casa')]);
  expect(w.log).toEqual(['create remote new in Casa']);
  expect(out.links.map(l => l.list)).toEqual(['Casa', 'Casa']);
});

test('the Todoist calls: projects listed, made, renamed, archived, and a task moved', async () => {
  const calls: string[] = [];
  let n = 0;
  const provider = createTodoistProvider({
    token: 't',
    fetch: async (url, init) => {
      calls.push(`${init.method} ${url.replace('https://api.todoist.com/api/v1', '')} ${init.body ?? ''}`.trim());
      if (url.endsWith('/sync')) return okCommands(init, {u1: 'p9'});
      const body = {results: [{id: 'in', name: 'Inbox', inbox_project: true}]};
      return {ok: true, status: 200, json: async () => body, text: async () => ''};
    },
    newId: () => `u${++n}`,
  });
  expect(await provider.lists!()).toEqual([{remoteId: 'in', name: 'Inbox', own: 'Inbox', inbox: true}]);
  expect(await provider.createList!('Viagem')).toEqual({remoteId: 'p9', name: 'Viagem', own: 'Viagem', inbox: false});
  await provider.renameList!('p9', 'Férias');
  await provider.archiveList!('p9');
  await provider.move!('7', 'p9');
  const command = (body: object) => `POST /sync ${JSON.stringify({commands: [body]})}`;
  expect(calls).toEqual([
    'GET /projects',
    command({type: 'project_add', temp_id: 'u1', args: {name: 'Viagem'}, uuid: 'u2'}),
    command({type: 'project_update', args: {id: 'p9', name: 'Férias'}, uuid: 'u3'}),
    command({type: 'project_archive', args: {id: 'p9'}, uuid: 'u4'}),
    command({type: 'item_move', args: {id: '7', project_id: 'p9'}, uuid: 'u5'}),
  ]);
});


test('a project renamed on the tablet keeps the link in its Todoist name (#856)', async () => {
  const project: RemoteList = {remoteId: 'p1', own: '[Trip](https://example.com/t)', name: 'Trip (example.com)', inbox: false};
  const w = world([project], [G('g1', 'Holiday (example.com)')]);
  await syncTasks(w.provider, w.store, [], SEND, [pair('p1', 'g1', 'Trip (example.com)')]);
  expect(w.log).toContain('rename project p1 [Holiday](https://example.com/t)');
});
