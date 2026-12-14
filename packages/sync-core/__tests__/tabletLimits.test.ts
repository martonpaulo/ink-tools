/**
 * #676: what makes the tablet's own To-Do sync fail, and the rules that keep Account Sync's rows in
 * the shape it uploads: the text limit, a new id per pull, a removed list's tasks, a purged row.
 */
import type {DeviceList, DeviceTask, DeviceTaskStore, ListLink, RemoteList, RemoteTask, TaskContent, TaskLink, TaskProvider} from '../src';
import {codePoints, cutText, fingerprint, graphemes, noteLine, scopedProvider, scopedStore, syncTasks, tabletDetail, tabletProvider, utf16Units} from '../src';

/** The limit is the store's to give; any number serves the rules, so none here is the device's. */
const MAX = 20;
const LIMITS = {detail: MAX, listName: MAX};
const c = (title: string, detail = ''): TaskContent => ({title, detail, due: null, completed: false});
const INBOX: RemoteList = {remoteId: 'in', name: 'Inbox', own: 'Inbox', inbox: true};
const PULL = {sendTabletOnly: false};

describe('the one cut, on user-perceived characters (#676)', () => {
  test.each([
    ['a surrogate pair', '😀', 1],
    ['a ZWJ family', '👩‍👩‍👧‍👦', 1],
    ['a flag', '🇧🇷', 1],
    ['two flags', '🇧🇷🇵🇹', 2],
    ['a skin-tone modifier', '👍🏽', 1],
    ['a combining accent', 'é', 1],
    ['a keycap', '1️⃣', 1],
    ['a subdivision flag', '🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}', 1],
    ['a CRLF line break', '\r\n', 1],
  ])('%s is one character', (_name, text, count) => {
    expect(graphemes(text)).toHaveLength(count);
    expect(graphemes(text).join('')).toBe(text);
  });

  test('a text within the limit is returned byte for byte, trailing spaces and CRLF too', () => {
    const text = `${'a'.repeat(MAX - 4)}\r\n  `;
    expect(codePoints(text)).toBe(MAX);
    expect(cutText(text, MAX, undefined, codePoints)).toBe(text);
  });

  test.each([
    ['a surrogate pair', '😀'],
    ['a ZWJ family', '👩‍👩‍👧‍👦'],
    ['a flag', '🇧🇷'],
    ['a skin-tone modifier', '👍🏽'],
    ['a combining accent', 'é'],
    ['a CRLF line break', '\r\n'],
  ])('a cut never splits %s, and the cut text with its mark fits', (_name, unit) => {
    for (let at = MAX - 6; at < MAX; at++) {
      const text = 'a'.repeat(at) + unit.repeat(8) + 'b'.repeat(10);
      const cut = cutText(text, MAX, undefined, codePoints);
      expect(codePoints(cut)).toBeLessThanOrEqual(MAX);
      expect(cut.endsWith('…')).toBe(true);
      const kept = cut.slice(0, -1);
      expect(text.startsWith(kept)).toBe(true);
      // What is kept ends on a character boundary: the rest of the text starts a new character.
      expect(graphemes(text).slice(0, graphemes(kept).length).join('')).toBe(kept);
    }
  });

  test('the cut drops the trailing whitespace and line breaks before its mark', () => {
    expect(cutText(`${'a'.repeat(MAX - 5)}   \n\n${'b'.repeat(9)}`, MAX, undefined, codePoints)).toBe(`${'a'.repeat(MAX - 5)}…`);
  });

  test('code points, not UTF-16 units or bytes, count against the detail limit', () => {
    expect(cutText('😀'.repeat(MAX), MAX, undefined, codePoints)).toBe('😀'.repeat(MAX));
    expect(cutText('ç'.repeat(MAX), MAX, undefined, codePoints)).toBe('ç'.repeat(MAX));
    expect(cutText('😀'.repeat(MAX), MAX, undefined, utf16Units)).toBe(`${'😀'.repeat((MAX - 1) / 2 | 0)}…`);
  });
});

describe('the detail the tablet holds (#676)', () => {
  const link = noteLine({note: 'Plano', page: 2});

  test('a detail within the limit is kept as it is', () => {
    const detail = `${'a'.repeat(MAX)}\n${link}`;
    expect(tabletDetail(detail, MAX)).toBe(detail);
  });

  test('a longer detail is cut, and the note line, which lives in the row link, is neither counted nor cut', () => {
    const own = 'b'.repeat(MAX * 3);
    expect(tabletDetail(`${own}\n${link}`, MAX)).toBe(`${'b'.repeat(MAX - 1)}…\n${link}`);
  });
});

/** A service and a tablet in memory: the store files a removed list's tasks as no list's, as its contract says. */
function world(remote: RemoteTask[], device: DeviceTask[], opts: {lists?: RemoteList[]; deviceLists?: DeviceList[]; wholeTable?: boolean} = {}) {
  const log: string[] = [];
  const remoteLists = opts.lists;
  const deviceLists = opts.deviceLists ?? [];
  let n = 1;
  const provider: TaskProvider = {
    list: async () => remote.filter(t => !t.completed),
    get: async id => remote.find(t => t.remoteId === id) ?? null,
    create: async x => {
      const t = {...x, remoteId: `r${n++}`, modified: 1};
      remote.push(t);
      return t;
    },
    update: async (id, x) => {
      log.push(`update remote ${id} ${JSON.stringify(x.detail)}`);
      return Object.assign(remote.find(t => t.remoteId === id)!, x);
    },
    remove: async id => {
      log.push(`remove remote ${id}`);
      remote.splice(remote.findIndex(t => t.remoteId === id), 1);
    },
    ...(remoteLists
      ? {
          lists: async () => [INBOX, ...remoteLists],
          createList: async (name: string) => ({remoteId: `p${n++}`, name, own: name, inbox: false}),
          renameList: async () => {},
          archiveList: async () => {},
          move: async (id: string, listId: string) => {
            remote.find(t => t.remoteId === id)!.list = [INBOX, ...remoteLists].find(l => l.remoteId === listId);
            log.push(`move remote ${id}`);
          },
        }
      : {}),
  };
  const store: DeviceTaskStore = {
    limits: LIMITS,
    readsWholeTable: opts.wholeTable ?? true,
    list: async () => device,
    create: async (x, list) => {
      const t = {...x, localId: `l${n++}`, modified: 1, deleted: false, list: list && !list.inbox ? list.name : null};
      device.push(t);
      log.push(`create local ${JSON.stringify(x.detail)}`);
      return t;
    },
    update: async (id, x) => {
      log.push(`update local ${id} ${JSON.stringify(x.detail)}`);
      return Object.assign(device.find(t => t.localId === id)!, x);
    },
    remove: async id => {
      device.find(t => t.localId === id)!.deleted = true;
      log.push(`remove local ${id}`);
    },
    ...(remoteLists
      ? {
          lists: async () => deviceLists,
          createList: async (name: string) => {
            const l = {localId: `g${n++}`, name, deleted: false, modified: 1};
            deviceLists.push(l);
            log.push(`create list ${name}`);
            return l;
          },
          renameList: async () => {},
          removeList: async (id: string) => {
            const gone = deviceLists.find(l => l.localId === id)!;
            gone.deleted = true;
            // The real store files them with a new lastModified, a tablet change newer than the service's.
            for (const t of device) if (t.list === gone.name && !t.deleted) Object.assign(t, {list: null, modified: 99});
            log.push(`remove list ${gone.name}`);
          },
          move: async (id: string, list: string | null) => {
            device.find(t => t.localId === id)!.list = list;
            log.push(`move local ${id} ${list}`);
          },
        }
      : {}),
  };
  return {provider, store, log};
}

const r = (remoteId: string, detail: string, extra: Partial<RemoteTask> = {}): RemoteTask => ({...c(remoteId, detail), remoteId, modified: 1, ...extra});
const d = (localId: string, detail: string, extra: Partial<DeviceTask> = {}): DeviceTask => ({...c('', detail), localId, modified: 1, deleted: false, ...extra});
const link = (remoteId: string, localId: string, x: TaskContent, extra: Partial<TaskLink> = {}): TaskLink => ({remoteId, localId, fingerprint: fingerprint(x), origin: 'service', ...extra});

describe('a pass through the tablet limit (#676)', () => {
  const LONG = 'x'.repeat(MAX * 3);
  const CUT = `${'x'.repeat(MAX - 1)}…`;

  test('a pulled task with a long service detail reaches the tablet cut, and the service keeps its whole detail', async () => {
    const w = world([r('a', LONG)], []);
    const out = await syncTasks(w.provider, w.store, [], PULL);
    expect(w.log).toEqual([`create local ${JSON.stringify(CUT)}`]);
    expect(out.links[0].fingerprint).toBe(fingerprint(c('a', CUT)));
    const again = await syncTasks(w.provider, w.store, out.links, PULL);
    expect(again.counts).toMatchObject({updatedLocal: 0, updatedRemote: 0});
  });

  test('a tablet edit of the title sends the service its whole detail, never the cut', async () => {
    const remote = [r('a', LONG)];
    const w = world(remote, [d('l1', CUT, {title: 'renamed', modified: 9})]);
    await syncTasks(w.provider, w.store, [link('a', 'l1', {...c('a', CUT)})], PULL);
    expect(w.log).toEqual([`update remote a ${JSON.stringify(LONG)}`]);
    expect(remote[0]).toMatchObject({title: 'renamed', detail: LONG});
  });

  test('a tablet edit of a cut detail replaces the service detail, as an edited cut title replaces the name', async () => {
    const remote = [r('a', LONG)];
    const w = world(remote, [d('l1', 'short note', {title: 'a', modified: 9})]);
    await syncTasks(w.provider, w.store, [link('a', 'l1', c('a', CUT))], PULL);
    expect(remote[0].detail).toBe('short note');
  });

  test('an edited cut detail still replaces the service detail when the service changed another field (#769)', async () => {
    const remote = [r('a', LONG, {due: 5000, modified: 99})];
    const w = world(remote, [d('l1', 'short note', {title: 'a', modified: 9})]);
    const out = await syncTasks(w.provider, w.store, [link('a', 'l1', c('a', CUT))], PULL);
    expect(remote[0]).toMatchObject({detail: 'short note', due: 5000});
    expect(out.warnings).toEqual([]);
  });

  test('a service edit of a long detail and a tablet edit of the title: the service keeps its whole new detail, the tablet its cut (#769)', async () => {
    const NEW = 'y'.repeat(MAX * 3);
    const remote = [r('a', NEW)];
    const w = world(remote, [d('l1', CUT, {title: 'renamed', modified: 9})]);
    const out = await syncTasks(w.provider, w.store, [link('a', 'l1', c('a', CUT))], PULL);
    expect(remote[0]).toMatchObject({title: 'renamed', detail: NEW});
    expect(w.log).toContain(`update local l1 ${JSON.stringify(`${'y'.repeat(MAX - 1)}…`)}`);
    expect(out.links[0].fingerprint).toBe(fingerprint(c('renamed', `${'y'.repeat(MAX - 1)}…`)));
  });

  test('a detail changed on both sides, the service later: its whole detail stays and the log keeps the tablet one (#769)', async () => {
    const NEW = 'y'.repeat(MAX * 3);
    const remote = [r('a', NEW, {modified: 99})];
    const w = world(remote, [d('l1', 'short note', {title: 'a', modified: 9})]);
    const out = await syncTasks(w.provider, w.store, [link('a', 'l1', c('a', CUT))], PULL);
    expect(remote[0].detail).toBe(NEW);
    expect(w.log).toEqual([`update local l1 ${JSON.stringify(`${'y'.repeat(MAX - 1)}…`)}`]);
    expect(out.warnings).toEqual([`Changed on both sides: kept the service's notes of "a"; the tablet's was "short note"`]);
  });

  test('a row an older build wrote past the limit is cut on the next pass, a tablet write the native sync uploads', async () => {
    const w = world([r('a', LONG)], [d('l1', LONG, {title: 'a'})]);
    const out = await syncTasks(w.provider, w.store, [link('a', 'l1', c('a', LONG))], PULL);
    expect(w.log).toEqual([`update local l1 ${JSON.stringify(CUT)}`]);
    expect(out.links[0].fingerprint).toBe(fingerprint(c('a', CUT)));
  });

  test('the same, after a restart: the row found by its id starts from its long detail and is cut', async () => {
    const w = world([r('a', LONG)], [d('l1', LONG, {title: 'a'})]);
    w.store.repair = async () => ({moved: {}, found: [{remoteId: 'a', localId: 'l1'}]});
    await syncTasks(w.provider, w.store, [], PULL);
    expect(w.log).toEqual([`update local l1 ${JSON.stringify(CUT)}`]);
  });

  test('a list name past the limit is cut on the tablet, and a task files into the cut name', async () => {
    const long = 'L'.repeat(MAX * 2);
    const project: RemoteList = {remoteId: 'p1', name: long, own: long, inbox: false};
    const w = world([r('a', '', {list: {name: long, inbox: false}})], [], {lists: [project]});
    const out = await syncTasks(w.provider, w.store, [], PULL, []);
    const name = `${'L'.repeat(MAX - 1)}…`;
    expect(w.log[0]).toBe(`create list ${name}`);
    expect(out.links[0].list).toBe(name);
  });

  test('a subproject renamed on the tablet keeps its tablet name within the limit, its parent shown first', async () => {
    const kitchen: RemoteList = {remoteId: 'p3', name: 'Home ❯ Kitchen', own: 'Kitchen', parent: 'Home', inbox: false};
    const long = 'K'.repeat(MAX);
    const deviceLists = [{localId: 'g3', name: `Home ❯ ${long}`, deleted: false, modified: 9}];
    const w = world([], [], {lists: [kitchen], deviceLists});
    const out = await syncTasks(w.provider, w.store, [], PULL, [{remoteId: 'p3', localId: 'g3', name: 'Home ❯ Kitchen'}]);
    expect(out.listLinks[0].name).toBe(`Home ❯ ${'K'.repeat(MAX - 'Home ❯ '.length - 1)}…`);
  });

  test('a store with no limit gets the service text as it is', () => {
    const provider = world([r('a', LONG)], []).provider;
    expect(tabletProvider(provider, undefined)).toBe(provider);
  });
});

test('two copies of one service task in one read make one tablet row (#676)', async () => {
  const w = world([r('a', ''), r('a', '')], []);
  const out = await syncTasks(w.provider, w.store, [], PULL);
  expect(out.counts.createdLocal).toBe(1);
  expect(w.log).toEqual(['create local ""']);
});

describe('a list the service removed (#676)', () => {
  const HOME: RemoteList = {remoteId: 'p1', name: 'Home', own: 'Home', inbox: false};
  const WORK: RemoteList = {remoteId: 'p2', name: 'Work', own: 'Work', inbox: false};
  const KITCHEN: RemoteList = {remoteId: 'p3', name: 'Home ❯ Kitchen', own: 'Kitchen', parent: 'Home', inbox: false};
  const G = (localId: string, name: string): DeviceList => ({localId, name, deleted: false, modified: 1});

  test("a device round's subprojects deleted at once with their tasks: every task and list leaves in one pass, with no error", async () => {
    // The round's store reads only the project's lists, and a removed list's tasks leave them for no list.
    const ROUND: RemoteList = {remoteId: 'p0', name: 'Round', own: 'Round', inbox: false};
    const remote = [r('kept', '', {title: 'kept', list: {name: 'Round', inbox: false}}), r('moved', '', {title: 'moved', list: {name: 'Round', inbox: false}})];
    const subtask = (i: number, list: string) => d(`l${i}`, '', {title: `t${i}`, list});
    const device = [d('l0', '', {title: 'kept', list: 'Round'}), subtask(1, 'Round ❯ A'), subtask(2, 'Round ❯ A'), subtask(3, 'Round ❯ B'), d('l4', '', {title: 'moved', list: 'Round ❯ B'})];
    const w = world(remote, device, {lists: [ROUND], deviceLists: [G('g0', 'Round'), G('gA', 'Round ❯ A'), G('gB', 'Round ❯ B')]});
    const links = [
      link('kept', 'l0', c('kept'), {list: 'Round'}),
      ...[1, 2].map(i => link(`s${i}`, `l${i}`, c(`t${i}`), {list: 'Round ❯ A'})),
      link('s3', 'l3', c('t3'), {list: 'Round ❯ B'}),
      link('moved', 'l4', c('moved'), {list: 'Round ❯ B'}),
    ];
    const lists: ListLink[] = [
      {remoteId: 'p0', localId: 'g0', name: 'Round'},
      {remoteId: 'pA', localId: 'gA', name: 'Round ❯ A'},
      {remoteId: 'pB', localId: 'gB', name: 'Round ❯ B'},
    ];
    const out = await syncTasks(scopedProvider(w.provider, 'Round'), scopedStore(w.store, 'Round'), links, PULL, lists);
    expect(out.errors).toEqual([]);
    expect(device.map(t => [t.localId, t.deleted, t.list])).toEqual([
      ['l0', false, 'Round'],
      ['l1', true, null],
      ['l2', true, null],
      ['l3', true, null],
      ['l4', false, 'Round'],
    ]);
    expect(out.counts).toMatchObject({removedLocal: 3, updatedLocal: 1});
    expect(out.lists.map(l => l.change)).toEqual(['removed', 'removed']);
    expect(out.links.map(l => [l.localId, l.list])).toEqual([
      ['l0', 'Round'],
      ['l4', 'Round'],
    ]);
  });

  test('takes its tasks with it in the same pass: moved, deleted, tablet-only and completed, subprojects too', async () => {
    // The service deleted «Home» and its subproject «Kitchen»: `moved` went to «Work» first, `gone` with them.
    const remote = [r('moved', '', {list: {name: 'Work', inbox: false}})];
    const device = [
      d('l1', '', {title: 'moved', list: 'Home'}),
      d('l2', '', {title: 'gone', list: 'Home ❯ Kitchen'}),
      d('l3', '', {title: 'mine', list: 'Home', modified: 9}),
      d('l4', '', {title: 'done', list: 'Home', completed: true}),
    ];
    const w = world(remote, device, {lists: [WORK], deviceLists: [G('g1', 'Home'), G('g2', 'Work'), G('g3', 'Home ❯ Kitchen')]});
    const lists: ListLink[] = [
      {remoteId: HOME.remoteId, localId: 'g1', name: 'Home'},
      {remoteId: WORK.remoteId, localId: 'g2', name: 'Work'},
      {remoteId: KITCHEN.remoteId, localId: 'g3', name: 'Home ❯ Kitchen'},
    ];
    const links = [link('moved', 'l1', c('moved'), {list: 'Home'}), link('gone', 'l2', c('gone'), {list: 'Home ❯ Kitchen'})];
    const out = await syncTasks(w.provider, w.store, links, PULL, lists);
    expect(out.errors).toEqual([]);
    expect(w.log).toEqual(['remove list Home', 'remove list Home ❯ Kitchen', 'move local l1 Work', 'remove local l2']);
    expect(device.map(t => [t.title, t.list, t.deleted])).toEqual([
      ['moved', 'Work', false],
      ['gone', null, true],
      ['mine', null, false],
      ['done', null, false],
    ]);
    expect(out.links).toEqual([expect.objectContaining({remoteId: 'moved', list: 'Work'})]);
  });

  test('a task the service moved to its Inbox stays unfiled, and nothing moves on the service', async () => {
    const remote = [r('a', '', {list: INBOX})];
    const device = [d('l1', '', {title: 'a', list: 'Home', modified: 9})];
    const w = world(remote, device, {lists: [], deviceLists: [G('g1', 'Home')]});
    await syncTasks(w.provider, w.store, [link('a', 'l1', c('a'), {list: 'Home'})], PULL, [{remoteId: HOME.remoteId, localId: 'g1', name: 'Home'}]);
    expect(w.log).toEqual(['remove list Home']);
    expect(device[0].list).toBeNull();
  });
});

describe('a linked row the tablet purged (#676)', () => {
  const task = c('a');

  test('is a delete when a whole read held it before: the service task is removed and the link dropped', async () => {
    const w = world([r('a', '')], [d('l1', '', {title: 'a'})]);
    const first = await syncTasks(w.provider, w.store, [link('a', 'l1', task)], PULL);
    expect(first.links[0].seen).toBe(true);
    const purged = world([r('a', '')], []);
    const out = await syncTasks(purged.provider, purged.store, first.links, PULL);
    expect(purged.log).toEqual(['remove remote a']);
    expect(out).toMatchObject({links: [], errors: [], counts: {removedRemote: 1}});
  });

  test('is an error, nothing removed, when no whole read held it: a row just written and not read back yet', async () => {
    const w = world([r('a', '')], []);
    const out = await syncTasks(w.provider, w.store, [link('a', 'l1', task)], PULL);
    expect(w.log).toEqual([]);
    expect(out.links).toHaveLength(1);
    expect(out.errors).toEqual(['a/l1: device row missing from the list; nothing removed, link kept']);
  });

  test('is an error, nothing removed, when the store reads only part of the table', async () => {
    const w = world([r('a', '')], [], {wholeTable: false});
    const out = await syncTasks(w.provider, w.store, [link('a', 'l1', task, {seen: true})], PULL);
    expect(w.log).toEqual([]);
    expect(out.links).toHaveLength(1);
  });

  test('is an error, nothing removed, for a device round\'s store limited to one project, as a row moved out of it is missing', async () => {
    const w = world([r('a', '', {list: {name: 'Round', inbox: false}})], []);
    const scoped = scopedStore(w.store, 'Round');
    expect(scoped.readsWholeTable).toBeUndefined();
    const out = await syncTasks(w.provider, scoped, [link('a', 'l1', task, {seen: true})], PULL);
    expect(w.log).toEqual([]);
    expect(out.errors).toHaveLength(1);
  });

  /** 20 seen links, their service tasks, and the tablet rows a read returns: all but `missing`. */
  function seenTwenty(missing: number) {
    const ids = Array.from({length: 20}, (_, i) => `t${i}`);
    const links = ids.map(id => link(id, `l${id}`, c(id), {seen: true}));
    const w = world(ids.map(id => r(id, '', {title: id})), ids.slice(missing).map(id => d(`l${id}`, '', {title: id})));
    return {w, links};
  }

  test('an empty whole read of 20 seen links removes nothing, keeps every link and warns (#807)', async () => {
    const {w, links} = seenTwenty(20);
    const out = await syncTasks(w.provider, w.store, links, PULL);
    expect(w.log).toEqual([]);
    expect(out.links).toEqual(links);
    expect(out.counts.removedRemote).toBe(0);
    expect(out.warnings).toEqual([expect.stringContaining('20 of 20')]);
  });

  test('a whole read missing one of 20 seen links still removes that one service task (#807)', async () => {
    const {w, links} = seenTwenty(1);
    const out = await syncTasks(w.provider, w.store, links, PULL);
    expect(w.log).toEqual(['remove remote t0']);
    expect(out.counts.removedRemote).toBe(1);
    expect(out.warnings).toEqual([]);
  });

  test('a failed read stops the pass and removes nothing', async () => {
    const w = world([r('a', '')], []);
    w.store.list = async () => {
      throw new Error('provider unavailable');
    };
    await expect(syncTasks(w.provider, w.store, [link('a', 'l1', task, {seen: true})], PULL)).rejects.toThrow('provider unavailable');
    expect(w.log).toEqual([]);
  });
});

describe('a row pulled from the service, with the links lost to a restart or an update (#676)', () => {
  /** The store's own rule, as the plugin's: a pulled row's id is `pulled` and the service id. */
  const PULLED = 'pulled';
  const ours = (store: DeviceTaskStore) => {
    store.fromService = t => t.localId.startsWith(PULLED);
    store.serviceIdOf = (t, known) => {
      const id = t.localId.slice(PULLED.length);
      return t.localId.startsWith(PULLED) && known.has(id) ? id : null;
    };
    return store;
  };

  test('is relinked by its id with no repair: no second task on the service and no second row on the tablet', async () => {
    const w = world([r('s1', '', {title: 'S1'})], [d(`${PULLED}s1`, '', {title: 'S1', modified: 50})]);
    const out = await syncTasks(w.provider, ours(w.store), [], {firstLinked: 10, sendTabletOnly: false});
    expect(w.log).toEqual([]);
    expect(out.counts).toMatchObject({createdLocal: 0, createdRemote: 0});
    expect(out.links).toEqual([expect.objectContaining({remoteId: 's1', localId: `${PULLED}s1`, origin: 'service'})]);
  });

  test("the same through a device round's store, which has no repair", async () => {
    const w = world([r('s1', '', {title: 'S1', list: {name: 'Round', inbox: false}})], [d(`${PULLED}s1`, '', {title: 'S1', modified: 50, list: 'Round'})]);
    const out = await syncTasks(w.provider, scopedStore(ours(w.store), 'Round'), [], {sendTabletOnly: true});
    expect(w.log).toEqual([]);
    expect(out.links).toHaveLength(1);
  });

  test('is never sent as a tablet-only task when its service task is not open, so it is never made twice', async () => {
    const w = world([], [d(`${PULLED}s9`, '', {title: 'S9', modified: 50})]);
    const out = await syncTasks(w.provider, ours(w.store), [], {sendTabletOnly: true});
    expect(out.counts.createdRemote).toBe(0);
    expect(out.links).toEqual([]);
  });
});

describe('a tablet task sent to the service (#676)', () => {
  const HOME: RemoteList = {remoteId: 'p1', name: 'Home', own: 'Home', inbox: false};
  const G = (localId: string, name: string): DeviceList => ({localId, name, deleted: false, modified: 1});

  test("is made in its list's project in one request", async () => {
    const w = world([], [d('l1', '', {title: 'new', list: 'Home', modified: 50})], {lists: [HOME], deviceLists: [G('g1', 'Home')]});
    const asked: (string | undefined)[] = [];
    const create = w.provider.create;
    w.provider.create = async (x, listId) => {
      asked.push(listId);
      return create(x, listId);
    };
    const out = await syncTasks(w.provider, w.store, [], {sendTabletOnly: true}, [{remoteId: 'p1', localId: 'g1', name: 'Home'}]);
    expect(asked).toEqual(['p1']);
    expect(w.log.filter(l => l.startsWith('move remote'))).toEqual([]);
    expect(out.links).toEqual([expect.objectContaining({localId: 'l1', list: 'Home'})]);
  });

  test('waits while its list is not on the service, and never lands in the Inbox', async () => {
    const w = world([], [d('l1', '', {title: 'new', list: 'Held', modified: 500})], {lists: [], deviceLists: [G('g9', 'Held')]});
    const out = await syncTasks(w.provider, w.store, [], {firstLinked: 100, sendTabletOnly: false}, []);
    expect(out.counts.createdRemote).toBe(0);
    expect(out.keptLocal).toBe(1);
  });
});
