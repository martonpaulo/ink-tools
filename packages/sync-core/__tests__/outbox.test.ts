/**
 * The outbox (#765): each Todoist write is kept with its `uuid` before it is sent, sent again with
 * the same `uuid` after a lost answer, which Todoist applies once, and removed once confirmed.
 */
import {createOutbox, newUuid, OutboxEntry} from '../src/outbox';
import {runTodoModule} from '../src/run';
import {TaskLink} from '../src/tasks';
import {createTodoistProvider, todoistCache} from '../src/todoist';
import {fakeTodoist} from '../testing/todoist';
import {memoryTablet} from '../testing/tablet';

const NOW = 1_800_000_000_000;
const SEND = {sendTabletOnly: true};
const task = (title: string) => ({title, detail: '', due: null, completed: false});

/** A plugin host: an outbox kept in `disk`, and a provider over it; a new host reads the same disk. */
function host(todoist: ReturnType<typeof fakeTodoist>, disk: {entries: OutboxEntry[]}) {
  const outbox = createOutbox(disk.entries, async entries => {
    disk.entries = entries;
  });
  const provider = createTodoistProvider({token: 't', fetch: todoist.fetch, cache: todoistCache(), outbox});
  return {outbox, provider};
}

test('a write whose answer was lost is sent again with the same uuid after a restart, and applied once', async () => {
  const todoist = fakeTodoist();
  const tablet = memoryTablet();
  tablet.add('l1', task('Pay rent'));
  const disk = {entries: [] as OutboxEntry[]};

  const first = host(todoist, disk);
  todoist.loseNextAnswer();
  const lost = await runTodoModule({...first, store: tablet.store}, [], () => NOW, SEND);
  expect(lost.run.errors).toEqual([expect.stringMatching(/create on service l1: Network request failed/)]);
  expect(lost.links).toEqual([]);
  // Todoist made it; the entry stays on disk with its uuid and the tablet row it came from.
  expect(todoist.open().map(i => i.content)).toEqual(['Pay rent']);
  expect(disk.entries).toEqual([expect.objectContaining({localId: 'l1', command: expect.objectContaining({type: 'item_add'})})]);
  const uuid = disk.entries[0].uuid;

  // A restart: a new host over the same disk, with the links the last pass kept.
  const second = host(todoist, disk);
  const again = await runTodoModule({...second, store: tablet.store}, lost.links, () => NOW, SEND);
  expect(again.run.errors).toEqual([]);
  expect(todoist.log.commands.filter(c => c.type === 'item_add').map(c => c.uuid)).toEqual([uuid, uuid]);
  expect(todoist.log.applied).toBe(1);
  expect(todoist.open()).toHaveLength(1);
  expect(again.links).toEqual([expect.objectContaining({localId: 'l1', remoteId: todoist.open()[0].id})]);
  // Its link is kept now, so the entry leaves.
  expect(second.outbox.entries()).toEqual([]);
});

test('a create confirmed by a pass whose links were never saved is linked by the next pass, never sent again', async () => {
  const todoist = fakeTodoist();
  const tablet = memoryTablet();
  tablet.add('l1', task('Call the bank'));
  const disk = {entries: [] as OutboxEntry[]};
  // The host stops after the pass and before it saves the links: only the outbox reached the disk.
  await runTodoModule({...host(todoist, disk), store: tablet.store}, [], () => NOW, SEND);
  expect(disk.entries).toEqual([expect.objectContaining({localId: 'l1', remoteId: todoist.open()[0].id})]);

  const second = host(todoist, disk);
  const next = await runTodoModule({...second, store: tablet.store}, [], () => NOW, SEND);
  expect(next.links).toEqual([expect.objectContaining({localId: 'l1', remoteId: todoist.open()[0].id})]);
  expect(todoist.open()).toHaveLength(1);
  expect(todoist.log.commands.filter(c => c.type === 'item_add')).toHaveLength(1);
  expect(second.outbox.entries()).toEqual([]);
});

test('a project confirmed by a pass that failed after the answer is reused, never created again (#812)', async () => {
  const todoist = fakeTodoist();
  const disk = {entries: [] as OutboxEntry[]};
  // The pass made the project, then failed before it saved the list link: only the outbox reached the disk.
  const made = await host(todoist, disk).provider.createList!('Trip');
  expect(disk.entries).toEqual([expect.objectContaining({remoteId: made.remoteId, command: expect.objectContaining({type: 'project_add'})})]);

  const second = host(todoist, disk);
  expect(await second.provider.createList!('Trip')).toEqual(made);
  expect(todoist.log.commands.filter(c => c.type === 'project_add')).toHaveLength(1);
  expect([...todoist.projects.values()].filter(p => p.name === 'Trip')).toHaveLength(1);
});

test('pending writes go again in batches of at most 100 commands', async () => {
  const todoist = fakeTodoist();
  const entries = Array.from({length: 250}, (_, i): OutboxEntry => ({uuid: `u${i}`, command: {type: 'item_delete', args: {id: `gone${i}`}}}));
  const {provider, outbox} = host(todoist, {entries});
  expect(await provider.replay!()).toEqual({created: [], refused: []});
  const sizes = todoist.log.requests.filter(r => r === 'POST /sync').map((_, i) => todoist.log.commands.slice(i * 100, (i + 1) * 100).length);
  expect(sizes).toEqual([100, 100, 50]);
  // A delete of an item already gone is done, not an error.
  expect(outbox.entries()).toEqual([]);
});

test('a refused write leaves the outbox and is reported once, so it never blocks later passes', async () => {
  const todoist = fakeTodoist({items: [{id: '7', content: 'Pay rent'}]});
  const {provider, outbox} = host(todoist, {entries: [{uuid: 'u1', command: {type: 'item_move', args: {id: '7', project_id: 'nowhere'}}}]});
  todoist.refuseNext('item_move', {error_tag: 'INVALID_ARGUMENT_VALUE', http_code: 400, error: 'Invalid argument value'});
  expect(await provider.replay!()).toEqual({created: [], refused: ['Todoist refused item_move: Invalid argument value']});
  expect(outbox.entries()).toEqual([]);
});

test('a failed request keeps the writes for the next pass; a whole request refused as malformed drops them', async () => {
  const todoist = fakeTodoist();
  let status = 503;
  const fetch: typeof todoist.fetch = async (url, init) => ({ok: false, status, json: async () => ({}), text: async () => '', headers: {get: () => null}});
  const entries: OutboxEntry[] = [{uuid: 'u1', command: {type: 'item_close', args: {id: '7'}}}];
  const outbox = createOutbox(entries);
  const provider = createTodoistProvider({token: 't', fetch, outbox});
  await expect(provider.replay!()).rejects.toThrow(/HTTP 503/);
  expect(outbox.entries()).toEqual(entries);
  status = 400;
  await expect(provider.replay!()).rejects.toThrow(/HTTP 400/);
  expect(outbox.entries()).toEqual([]);
});

test('a write is on disk before it is sent; a failed save sends nothing', async () => {
  const todoist = fakeTodoist({items: [{id: '7', content: 'Pay rent'}]});
  const seen: number[] = [];
  const outbox = createOutbox([], async entries => {
    seen.push(todoist.log.requests.filter(r => r === 'POST /sync').length);
    if (entries.length && entries[0].command.type === 'item_delete') throw new Error('disk full');
  });
  const provider = createTodoistProvider({token: 't', fetch: todoist.fetch, outbox});
  await provider.move!('7', 'inbox');
  // Saved before the request (0 sent), then saved again once confirmed (1 sent).
  expect(seen).toEqual([0, 1]);
  await expect(provider.remove('7')).rejects.toThrow('disk full');
  expect(todoist.log.commands.map(c => c.type)).toEqual(['item_move']);
  expect(outbox.entries()).toEqual([]);
});

test('a linked pair stays when its write is lost, and the next pass finishes it with no second change', async () => {
  const todoist = fakeTodoist({items: [{id: '7', content: 'Pay rent'}]});
  const tablet = memoryTablet();
  tablet.add('l1', task('Pay rent'));
  const linked: TaskLink[] = [{remoteId: '7', localId: 'l1', fingerprint: JSON.stringify(['Pay rent', '', null, false])}];
  tablet.rows[0].title = 'Pay rent today';
  const disk = {entries: [] as OutboxEntry[]};
  todoist.loseNextAnswer();
  const lost = await runTodoModule({...host(todoist, disk), store: tablet.store}, linked, () => NOW);
  expect(lost.links).toEqual(linked);
  const next = await runTodoModule({...host(todoist, disk), store: tablet.store}, lost.links, () => NOW);
  expect(next.run.errors).toEqual([]);
  expect(todoist.items.get('7')?.content).toBe('Pay rent today');
  expect(todoist.log.applied).toBe(1);
});

test('a uuid is a random version 4 id', () => {
  expect(newUuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(newUuid()).not.toBe(newUuid());
});
