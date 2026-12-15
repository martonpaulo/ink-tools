/** The tablet's sync runner: Sync now, the automatic pass and the module wiring (#28, #40, #44). */
import {
  BridgeSettings,
  defaultSettings,
  setModule,
  setProvider,
  setTitleMarks,
} from '@ink-tools/sync-core/settings';
import {credentialText, DEFAULT_TITLE_MARKS, exchangeCode, TODOIST_API, TODOIST_CLIENT} from '@ink-tools/sync-core';
import {fakeTodoistOAuth} from '../../../packages/sync-core/testing/todoistOAuth';
import type {CapabilityStatus} from '@ink-tools/sn-adapter';
import type {Row} from '@ink-tools/sn-adapter';
import {ContentRows, createDeviceStores} from '../src/deviceStores';
import {format} from '../src/copy';
import type {DeviceDigest} from '../src/digestStore';
import {
  createSavedMessagesSync,
  savedMessagesCodec,
  type SavedMessage,
  type SavedMessagesClient,
  type SavedMessagesState,
} from '../src/savedMessages';
import type {StoredState} from '../src/syncState';
import {
  calendarWindow,
  buildModules,
  createSyncRunner,
  SyncDevice,
  type SyncSnapshot,
} from '../src/sync';

/** A fake answer's headers: none, as no fake here answers a GET with an ETag. */
const NO_HEADERS = {get: () => null};
const NOW = new Date(2026, 10, 16, 21, 30).getTime();
const ON: CapabilityStatus[] = (['calendar', 'todo', 'digest'] as const).map(
  capability => ({
    capability,
    available: true,
    canWrite: true,
    problems: [],
    kinds: [],
  }),
);

function rows(): ContentRows & {inserted: Row[]} {
  const inserted: Row[] = [];
  return {
    inserted,
    query: async uri =>
      uri.endsWith('task_group_table')
        ? [{taskListId: 'inbox', title: 'Inbox', deleted: 0}]
        : [],
    insert: async (_uri, row) => {
      inserted.push(row);
      return String(inserted.length);
    },
    update: async () => 1,
    updateIn: async (_uri, _column, ids) => ids.length,
    remove: async () => 1,
  };
}

function settings(...providers: ('google' | 'todoist')[]) {
  let s = setModule(
    setModule(defaultSettings(), 'calendar', true),
    'todo',
    true,
  );
  for (const p of providers) {
    s = setProvider(s, p, true);
  }
  return s;
}

/** A fake network for Google and Todoist; each request is recorded by its path. */
function network() {
  const calls: string[] = [];
  const answer = (body: unknown) => ({
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
    headers: NO_HEADERS,
  });
  const fetch: SyncDevice['fetch'] = async url => {
    calls.push(url.replace(/\?.*$/, ''));
    if (url.includes('oauth2')) {
      return answer({access_token: 'access'});
    }
    if (url.includes('calendarList')) {
      return answer({items: [{id: 'work', summary: 'Work'}]});
    }
    if (url.includes('/events')) {
      return answer({
        items: [
          {
            id: 'e1',
            status: 'confirmed',
            summary: 'Standup',
            start: {dateTime: new Date(NOW).toISOString()},
            end: {dateTime: new Date(NOW + 3_600_000).toISOString()},
          },
        ],
      });
    }
    const projects = [{id: 'p1', name: 'Inbox', inbox_project: true}];
    const items = [{id: 'r1', project_id: 'p1', content: 'Buy milk', description: '', checked: false, due: null}];
    // The runner keeps one cache between passes, so it reads through Todoist's `/sync` (#680).
    if (url.endsWith('/sync')) {
      return answer({sync_token: 's1', full_sync: true, items, projects});
    }
    if (url.includes('/projects')) {
      return answer({results: projects, next_cursor: null});
    }
    return answer({results: items, next_cursor: null});
  };
  return {calls, fetch};
}

function device(
  over: Partial<SyncDevice> = {},
): SyncDevice & {lines: string[]} {
  const lines: string[] = [];
  return {
    lines,
    loadSettings: async () => ({
      ok: true,
      value: settings('google', 'todoist'),
    }),
    secrets: {
      read: async p =>
        p === 'google' ? 'refresh' : p === 'todoist' ? 'token' : null,
      remove: async () => {},
      write: async () => {},
    },
    stores: createDeviceStores(rows(), () => NOW),
    probe: async capabilities =>
      ON.filter(status => capabilities.includes(status.capability)),
    googleClient: async () => ({clientId: 'id', clientSecret: 'secret'}),
    fetch: network().fetch,
    now: () => NOW,
    log: line => lines.push(line),
    ...over,
  };
}

test('Sync Now runs Google into the Calendar and Todoist into the To-Do, with one token per pass', async () => {
  const net = network();
  const table = rows();
  const d = device({
    fetch: net.fetch,
    stores: createDeviceStores(table, () => NOW),
  });
  const snap = await createSyncRunner(d).syncNow();
  expect(snap.running).toBe(false);
  expect(snap.runs.calendar).toMatchObject({counts: {added: 1}, errors: []});
  expect(snap.runs.todo).toMatchObject({counts: {added: 1}, errors: []});
  const inserted = table.inserted;
  expect(inserted.find(r => r.tag)).toMatchObject({
    tag: 'task',
    // The link sits in calendarId and eventId stays NULL, the shape the Calendar app shows (#28).
    calendarId: expect.stringMatching(/^inktools:work:.*e1/),
    eventId: null,
    title: 'Standup',
  });
  expect(inserted.find(r => !r.tag)).toMatchObject({
    title: 'Buy milk',
    hasSync: 0,
    // Todoist's Inbox is the tablet's own Inbox: a task with no list (#212).
    taskListId: null,
    deleted: 0,
  });
  expect(net.calls.filter(c => c.includes('oauth2'))).toHaveLength(1);
  expect(d.lines.some(l => l.startsWith('[Bridge] sync calendar:'))).toBe(true);
});

test('a press during a pass joins it instead of starting a second', async () => {
  let release!: () => void;
  const d = device({
    loadSettings: () =>
      new Promise(
        r => (release = () => r({ok: true, value: defaultSettings()})),
      ),
  });
  const runner = createSyncRunner(d);
  const seen: boolean[] = [];
  runner.subscribe(s => seen.push(s.running));
  const a = runner.syncNow();
  const b = runner.syncNow();
  expect(a).toBe(b);
  release();
  await a;
  expect(seen).toEqual([true, false]);
});

test('without the device probe nothing runs, and the log says why', async () => {
  const d = device({probe: undefined});
  const snap = await createSyncRunner(d).syncNow();
  expect(snap.runs).toEqual({});
  expect(d.lines).toContain(
    '[Bridge] sync calendar: not run: the device check has not answered',
  );
});

test('the load pass never probes and writes nothing; the next pass probes (#43)', async () => {
  const probe = jest.fn(async (capabilities: string[]) =>
    ON.filter(status => capabilities.includes(status.capability)),
  );
  const table = rows();
  const imported = jest.fn(async () => []);
  const d = device({
    probe,
    importSecrets: imported,
    stores: createDeviceStores(table, () => NOW),
  });
  const runner = createSyncRunner(d);
  const load = await runner.syncNow({load: true});
  expect(probe).not.toHaveBeenCalled();
  expect(imported).toHaveBeenCalledTimes(1);
  expect(load.runs).toEqual({});
  expect(table.inserted).toEqual([]);
  expect(d.lines).toEqual([
    '[Bridge] sync: the load pass checks no device and writes nothing; the first check runs at «Sync Now» or the automatic pass',
  ]);
  const next = await runner.syncNow();
  expect(probe).toHaveBeenCalledTimes(1);
  expect(Object.keys(next.runs).sort()).toEqual(['calendar', 'todo']);
});

test('a module that is off is never probed (#43)', async () => {
  const probe = jest.fn(async (capabilities: string[]) =>
    ON.filter(status => capabilities.includes(status.capability)),
  );
  const todoOnly = setModule(defaultSettings(), 'todo', true);
  await createSyncRunner(
    device({probe, loadSettings: async () => ({ok: true, value: todoOnly})}),
  ).syncNow();
  expect(probe.mock.calls).toEqual([[['todo']]]);
  const allOff = jest.fn(async () => ON);
  await createSyncRunner(
    device({
      probe: allOff,
      loadSettings: async () => ({ok: true, value: defaultSettings()}),
    }),
  ).syncNow();
  expect(allOff).not.toHaveBeenCalled();
});

test('a cleared module is probed once per host; a blocked one again at the next pass (#43)', async () => {
  const probe = jest.fn(async (capabilities: string[]) =>
    ON.filter(status => capabilities.includes(status.capability)).map(status =>
      status.capability === 'todo'
        ? {...status, canWrite: false, problems: ['refused a test write'], kinds: ['refused' as const]}
        : status,
    ),
  );
  const runner = createSyncRunner(device({probe}));
  await runner.syncNow();
  const second = await runner.syncNow();
  expect(probe.mock.calls).toEqual([[['calendar', 'todo']], [['todo']]]);
  expect(second.probe).toEqual({calendar: [], todo: [format('probe.refused', {app: 'To-Do'})]});
});

test('a missing Google client or sign-in is an error of the run, never an empty calendar', async () => {
  const noClient = await createSyncRunner(
    device({googleClient: undefined}),
  ).syncNow();
  expect(noClient.runs.calendar?.errors).toEqual([
    'google: the Google sign-in client is not on the tablet',
  ]);
  expect(noClient.runs.calendar?.notRun).toBe(true);
  const broken = await createSyncRunner(
    device({
      googleClient: async () => {
        throw new Error('secrets: the Google client has no client_secret');
      },
    }),
  ).syncNow();
  expect(broken.runs.calendar?.errors).toEqual([
    'google: the Google sign-in client did not read: secrets: the Google client has no client_secret',
  ]);
  const signedOut = await createSyncRunner(
    device({secrets: {read: async () => null, remove: async () => {}, write: async () => {}}}),
  ).syncNow();
  expect(signedOut.runs.calendar?.errors[0]).toMatch(
    /connect it in Account Sync's Settings/,
  );
  expect(signedOut.runs.todo?.errors).toEqual(['todoist-signed-out']);
  expect(signedOut.runs.todo?.notRun).toBe(true);
});

test('an unreadable Todoist sign-in fails the to-do run with its reason', async () => {
  const d = device({
    secrets: {
      read: async p =>
        p === 'todoist' ? Promise.reject(new Error('EACCES')) : 'refresh',
      remove: async () => {},
      write: async () => {},
    },
  });
  const snap = await createSyncRunner(d).syncNow();
  expect(snap.runs.todo?.errors).toEqual(['the sign-in did not read: EACCES']);
  expect(snap.runs.calendar?.errors).toEqual([]);
});

test('a Todoist sign-in of the earlier URL client asks to connect again, in one line (#789)', async () => {
  const old = credentialText({
    clientId: 'https://inktools.martonpaulo.com/oauth/todoist.json',
    accessToken: 'synthetic-access-1',
    refreshToken: 'synthetic-refresh-1',
    expiresAt: NOW + 3_600_000,
    scope: ['data:read_write'],
    account: 'grant-1',
  });
  const d = device({
    loadSettings: async () => ({ok: true, value: settings('todoist')}),
    secrets: {read: async p => (p === 'todoist' ? old : null), remove: async () => {}, write: async () => {}},
  });
  const snap = await createSyncRunner(d).syncNow();
  expect(snap.runs.todo?.errors).toEqual(["Todoist sign-in has ended: connect Todoist again in Account Sync's Settings"]);
});

test('unreadable Settings start no pass and say why', async () => {
  const snap = await createSyncRunner(
    device({loadSettings: async () => ({ok: false, message: 'disk'})}),
  ).syncNow();
  expect(snap).toMatchObject({running: false, problem: 'disk', runs: {}});
});

test('the calendar window starts days before today at midnight', () => {
  const w = calendarWindow(NOW);
  expect(new Date(w.from).getHours()).toBe(0);
  expect(w.to - w.from).toBe(67 * 24 * 3_600_000);
});

test('each pass first moves in the sign-in drop files, before it reads a secret (#116)', async () => {
  const order: string[] = [];
  const d = device({
    importSecrets: async () => {
      order.push('import');
      return [
        {provider: 'todoist', moved: true},
        {
          provider: 'icloud',
          moved: false,
          problem: 'the drop file did not read: refused',
        },
      ];
    },
    loadSettings: async () => {
      order.push('settings');
      return {ok: true, value: settings('google', 'todoist')};
    },
  });
  await createSyncRunner(d).syncNow();
  expect(order.slice(0, 2)).toEqual(['import', 'settings']);
  expect(d.lines).toContain(
    '[Bridge] secrets: todoist moved in from the drop folder',
  );
  expect(d.lines).toContain(
    '[Bridge] secrets: icloud not moved in: the drop file did not read: refused',
  );
});

test('outside Test Mode the first pass keeps no tablet-only task on the tablet, and keeps the first-link time (#768)', async () => {
  const tasks = [
    {
      localId: 'l1',
      title: 'a',
      detail: '',
      due: null,
      completed: false,
      deleted: false,
      modified: 1,
    },
    {
      localId: 'l2',
      title: 'b',
      detail: '',
      due: null,
      completed: false,
      deleted: false,
      modified: 1,
    },
  ];
  const real = createDeviceStores(rows(), () => NOW);
  const saved: BridgeSettings[] = [];
  const d = device({
    stores: {...real, tasks: {...real.tasks, list: async () => tasks}},
    saveSettings: async s => {
      saved.push(s);
      return {ok: true};
    },
  });
  const runner = createSyncRunner(d);
  const done = await runner.syncNow();
  expect(done.runs.todo?.keptLocal).toBe(0);
  expect(saved.at(-1)?.firstLinked).toEqual({calendar: NOW, todo: NOW});
});

describe('iCloud and ICS on the tablet (#30)', () => {
  const ROOT = 'https://caldav.icloud.com/';
  const HOME = 'https://p01-caldav.icloud.com/123/calendars/';
  const CAL = `${HOME}home/`;
  const FEED = 'webcal://feeds.example.com/private-token/holidays.ics';
  const vcal = (uid: string, title: string) =>
    [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTART:${new Date(NOW).toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
      `DTEND:${new Date(NOW + 3_600_000).toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
      `SUMMARY:${title}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
  const ms = (inner: string) =>
    `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${inner}</d:multistatus>`;
  const resp = (href: string, props: string) =>
    `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;

  function apple() {
    const calls: Array<{url: string; method: string; auth?: string}> = [];
    const text = (code: number, body: string) => ({
      ok: code < 300,
      status: code,
      json: async () => ({}),
      text: async () => body,
      headers: NO_HEADERS,
    });
    const fetch: SyncDevice['fetch'] = async (url, init) => {
      calls.push({url, method: init.method, auth: init.headers.Authorization});
      if (init.method === 'PROPFIND' && url === ROOT) {
        return text(207, ms(resp('/', '<d:current-user-principal><d:href>/123/principal/</d:href></d:current-user-principal>')));
      }
      if (init.method === 'PROPFIND' && url.endsWith('/principal/')) {
        return text(207, ms(resp('/123/principal/', `<c:calendar-home-set><d:href>${HOME}</d:href></c:calendar-home-set>`)));
      }
      if (init.method === 'PROPFIND' && url === HOME) {
        return text(207, ms(resp('/123/calendars/home/', '<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Home</d:displayname>')));
      }
      if (init.method === 'REPORT' && url === CAL) {
        return text(207, ms(resp('/123/calendars/home/a.ics', `<c:calendar-data>${vcal('a', 'Dentist').replace(/</g, '&lt;')}</c:calendar-data>`)));
      }
      if (init.method === 'GET' && url === 'https://feeds.example.com/private-token/holidays.ics') {
        return text(200, vcal('h', 'Holiday'));
      }
      return text(404, '');
    };
    return {calls, fetch};
  }

  const on = (feeds: string[] = [FEED]): BridgeSettings => ({
    ...setProvider(setProvider(setModule(defaultSettings(), 'calendar', true), 'icloud', true), 'ics', true),
    icsFeeds: feeds,
  });

  test('Sync Now reads iCloud by discovery and the ICS feed over HTTPS into the native Calendar', async () => {
    const net = apple();
    const table = rows();
    const d = device({
      fetch: net.fetch,
      loadSettings: async () => ({ok: true, value: on()}),
      secrets: {
        read: async p => (p === 'icloud' ? 'tester@example.com:abcd-efgh-ijkl-mnop' : null),
        remove: async () => {},
        write: async () => {},
      },
      stores: createDeviceStores(table, () => NOW),
    });
    const snap = await createSyncRunner(d).syncNow();
    expect(snap.runs.calendar).toMatchObject({counts: {added: 2}, errors: []});
    expect(table.inserted.map(r => r.title).sort()).toEqual(['Dentist', 'Holiday']);
    // The Basic credentials of tester@example.com:abcd-efgh-ijkl-mnop, never the plain pair.
    const auth = 'Basic dGVzdGVyQGV4YW1wbGUuY29tOmFiY2QtZWZnaC1pamtsLW1ub3A=';
    expect(net.calls.filter(c => c.url.includes('icloud')).every(c => c.auth === auth)).toBe(true);
    expect(net.calls.find(c => c.method === 'GET')?.auth).toBeUndefined();
  });

  test('the pass gives the calendar module the chosen calendar for new tablet events (#29)', async () => {
    const d = device({
      fetch: apple().fetch,
      secrets: {read: async () => 'tester@example.com:pw', remove: async () => {}, write: async () => {}},
    });
    expect((await buildModules(d, ['icloud'], [], CAL)).calendar?.defaultCalendarId).toBe(CAL);
    expect((await buildModules(d, ['icloud'], [])).calendar?.defaultCalendarId).toBeUndefined();
  });

  test('Sync Now lists the iCloud calendars as choices for new tablet events, never an ICS feed (#29)', async () => {
    const d = device({
      fetch: apple().fetch,
      loadSettings: async () => ({ok: true, value: on()}),
      secrets: {
        read: async p => (p === 'icloud' ? 'tester@example.com:abcd-efgh-ijkl-mnop' : null),
        remove: async () => {},
        write: async () => {},
      },
      stores: createDeviceStores(rows(), () => NOW),
    });
    const snap = await createSyncRunner(d).syncNow();
    expect(snap.runs.calendar?.calendars).toEqual([{calendarId: CAL, name: 'Home', provider: 'icloud'}]);
  });

  test('the calendar name of a feed is kept by the address Settings holds, never the address in a row (#433)', async () => {
    const net = apple();
    const named: SyncDevice['fetch'] = async (url, init) => {
      const res = await net.fetch(url, init);
      return url.endsWith('holidays.ics')
        ? {...res, text: async () => (await res.text()).replace('BEGIN:VEVENT', 'X-WR-CALNAME:Holidays\r\nBEGIN:VEVENT')}
        : res;
    };
    let stored = on();
    const d = device({
      fetch: named,
      loadSettings: async () => ({ok: true, value: stored}),
      saveSettings: async s => {
        stored = s;
        return {ok: true};
      },
      secrets: {read: async p => (p === 'icloud' ? 'tester@example.com:abcd-efgh-ijkl-mnop' : null), remove: async () => {}, write: async () => {}},
    });
    await createSyncRunner(d).syncNow();
    expect(stored.accounts).toEqual({ics: {[FEED]: 'Holidays'}});
  });

  test('iCloud gets the CalDAV writer and ICS none, so only iCloud takes tablet edits', async () => {
    const d = device({
      fetch: apple().fetch,
      secrets: {read: async () => 'tester@example.com:pw', remove: async () => {}, write: async () => {}},
    });
    const modules = await buildModules(d, ['icloud', 'ics'], [FEED]);
    const [icloud, ics] = modules.calendar!.sources;
    expect(icloud).toMatchObject({id: 'icloud', writer: expect.any(Object)});
    expect(ics.id).toBe('ics');
    expect(ics.writer).toBeUndefined();
    // The feed's name shows only its host: a private feed's path is a secret.
    expect(await ics.provider.listCalendars()).toEqual([
      {calendarId: 'https://feeds.example.com/private-token/holidays.ics', name: 'ICS 1 (feeds.example.com)'},
    ]);
  });

  test('signed out, a broken sign-in, a refused discovery and no feed each fail with the reason', async () => {
    const reasons = async (over: Partial<SyncDevice>, feeds: string[] = []) => {
      const modules = await buildModules(device(over), ['icloud', 'ics'], feeds);
      return Promise.all(
        modules.calendar!.sources.map(s =>
          s.provider.listCalendars().then(
            () => 'read',
            (e: Error) => e.message,
          ),
        ),
      );
    };
    expect(await reasons({secrets: {read: async () => null, remove: async () => {}, write: async () => {}}})).toEqual([
      "not connected: connect it in Account Sync's Settings",
      'no ICS feed address in Settings',
    ]);
    expect((await reasons({secrets: {read: async () => 'no-colon', remove: async () => {}, write: async () => {}}}))[0]).toMatch(
      /^the sign-in did not read: .*<Apple ID>:<app-specific password>/,
    );
    const refused: SyncDevice['fetch'] = async () => ({ok: false, status: 401, json: async () => ({}), text: async () => '', headers: NO_HEADERS});
    expect(
      (await reasons({fetch: refused, secrets: {read: async () => 'a@example.com:pw', remove: async () => {}, write: async () => {}}}))[0],
    ).toMatch(/^the iCloud calendars did not read: CalDAV refused the sign-in/);
  });
});

test('a pass with only one module probes and runs that module alone (#283)', async () => {
  const probe = jest.fn(async (capabilities: string[]) =>
    ON.filter(status => capabilities.includes(status.capability)),
  );
  const done = await createSyncRunner(device({probe})).syncNow({only: 'todo'});
  expect(probe.mock.calls).toEqual([[['todo']]]);
  expect(Object.keys(done.runs)).toEqual(['todo']);
});

describe('Remove What Account Sync Wrote (#423)', () => {
  test('a removed Calendar row is never sent to the service as a delete at the next pass', async () => {
    let clock = NOW;
    const methods: string[] = [];
    const net = network();
    const real = createDeviceStores(rows(), () => clock);
    // The removal cancels the row on the tablet, which the next pass reads as an edit after it.
    let edits: Awaited<ReturnType<typeof real.calendar.listEdits>> = [];
    const stores = {...real, calendar: {...real.calendar, listEdits: async () => edits}};
    const d = device({
      stores,
      now: () => clock,
      fetch: async (url, init) => {
        methods.push(`${init?.method ?? 'GET'} ${url.replace(/\?.*$/, '')}`);
        return net.fetch(url, init);
      },
    });
    const runner = createSyncRunner(d);
    await runner.syncNow();
    clock = NOW + 10;
    expect(await runner.removeWritten('calendar')).toEqual({removed: 0, errors: []});
    edits = [
      {
        event: {calendarId: 'work', eventId: 'e1', title: 'Standup', content: '', start: NOW, end: NOW + 1, allDay: false, modified: NOW + 5},
        cancelled: true,
      },
    ];
    clock = NOW + 20;
    await runner.syncNow();
    expect(methods.filter(m => m.startsWith('DELETE'))).toEqual([]);
  });

  test('the To-Do removal keeps only the links of the tasks that stay, and a pass waits for it', async () => {
    const real = createDeviceStores(rows(), () => NOW);
    const removed: string[] = [];
    const tasks = {
      ...real.tasks,
      list: async () => [
        {localId: 'inktoolsrt1', title: 'Buy milk', detail: '', due: null, completed: false, modified: 1, deleted: false},
        {localId: 'mine', title: 'Call home', detail: '', due: null, completed: false, modified: 1, deleted: false},
      ],
      remove: async (id: string) => {
        removed.push(id);
      },
      // This fake lists its own tasks, so the real one-read removal (#685) is not used.
      removeAll: undefined,
    };
    const runner = createSyncRunner(device({stores: {...real, tasks}}));
    expect(await runner.removeWritten('todo')).toEqual({removed: 1, errors: []});
    expect(removed).toEqual(['inktoolsrt1']);
    expect(runner.snapshot().running).toBe(false);
  });

  test('a removal shows that it is removing, with its count up to the total, never a sync step (#685)', async () => {
    const real = createDeviceStores(rows(), () => NOW);
    const ours = ['inktoolsrt1', 'inktoolsrt2', 'inktoolsrt3'].map(localId => (
      {localId, title: localId, detail: '', due: null, completed: false, modified: 1, deleted: false}
    ));
    const tasks = {...real.tasks, list: async () => ours, remove: async () => {}, removeAll: undefined};
    const runner = createSyncRunner(device({stores: {...real, tasks}}));
    const seen: SyncSnapshot[] = [];
    runner.subscribe(s => seen.push(s));
    expect(await runner.removeWritten('todo')).toEqual({removed: 3, errors: []});
    const during = seen.filter(s => s.running);
    expect(during.length).toBeGreaterThan(0);
    expect(during.every(s => s.removal?.state === 'running' && s.removal.module === 'todo')).toBe(true);
    const steps = during.flatMap(s => (s.step ? [s.step] : []));
    expect(steps.every(step => step.action === 'remove' && step.module === 'todo')).toBe(true);
    expect(steps[steps.length - 1]).toMatchObject({done: 3, total: 3});
    expect(runner.snapshot()).toMatchObject({running: false, removal: undefined, step: undefined});
  });

  test('without the tablet stores the removal says so, never «0 removed»', async () => {
    const runner = createSyncRunner(device({stores: undefined}));
    const out = await runner.removeWritten('calendar');
    expect(out.errors).toHaveLength(1);
  });
});

test('a removal pressed during a pass says it waits for that pass (#685)', async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => (release = resolve));
  const probe = jest.fn(async (capabilities: Parameters<NonNullable<SyncDevice['probe']>>[0]) => {
    await held;
    return ON.filter(status => capabilities.includes(status.capability));
  });
  const runner = createSyncRunner(device({probe}));
  const pass = runner.syncNow();
  await new Promise(resolve => setImmediate(resolve));
  const removal = runner.removeWritten('calendar');
  expect(runner.snapshot()).toMatchObject({running: true, removal: {state: 'waiting', module: 'calendar'}});
  release();
  await pass;
  await removal;
  expect(runner.snapshot().removal).toBeUndefined();
});

test('a removal pressed during another removal never says it waits for a sync (#685)', async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => (release = resolve));
  const real = createDeviceStores(rows(), () => NOW);
  const calendar = {...real.calendar, listOurs: async () => { await held; return []; }};
  const runner = createSyncRunner(device({stores: {...real, calendar}}));
  const first = runner.removeWritten('calendar');
  await new Promise(resolve => setImmediate(resolve));
  const second = runner.removeWritten('todo');
  expect(runner.snapshot().removal).toEqual({state: 'running', module: 'calendar'});
  release();
  await first;
  await second;
});

test('a pass asked for during a removal runs after it, never in its place (#423)', async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => (release = resolve));
  const real = createDeviceStores(rows(), () => NOW);
  const order: string[] = [];
  const calendar = {
    ...real.calendar,
    listOurs: async (w: Parameters<typeof real.calendar.listOurs>[0]) => {
      if (w.to === Number.MAX_SAFE_INTEGER) {
        order.push('removal');
        await held;
        return [];
      }
      return real.calendar.listOurs(w);
    },
  };
  const probe = jest.fn(async (capabilities: Parameters<NonNullable<SyncDevice['probe']>>[0]) => {
    order.push('pass');
    return ON.filter(status => capabilities.includes(status.capability));
  });
  const runner = createSyncRunner(device({stores: {...real, calendar}, probe}));
  const removal = runner.removeWritten('calendar');
  await Promise.resolve();
  const pass = runner.syncNow();
  await new Promise(resolve => setImmediate(resolve));
  expect(order).toEqual(['removal']);
  release();
  await removal;
  await pass;
  expect(order).toEqual(['removal', 'pass']);
});

describe('the account each service is signed in to (#433)', () => {
  const EMAIL = 'tester@example.com';
  /** The fake network, with Todoist's user and Google's primary calendar answered or refused. */
  function accounts(answer: boolean) {
    const net = network();
    const fetch: SyncDevice['fetch'] = async (url, init) => {
      const asked = url.endsWith('/user') || url.endsWith('/calendars/primary');
      if (!asked) {
        return net.fetch(url, init);
      }
      net.calls.push(url);
      const body = url.endsWith('/user') ? {email: EMAIL, full_name: 'Test User'} : {id: EMAIL};
      return {ok: answer, status: answer ? 200 : 503, json: async () => body, text: async () => '', headers: NO_HEADERS};
    };
    return {calls: net.calls, fetch};
  }
  const keeping = (start: BridgeSettings) => {
    let stored = start;
    return {
      get: () => stored,
      over: {
        loadSettings: async () => ({ok: true as const, value: stored}),
        saveSettings: async (s: BridgeSettings) => {
          stored = s;
          return {ok: true};
        },
      },
    };
  };

  test('a pass reads each account with the existing sign-in and keeps it in Settings, never in the log', async () => {
    const net = accounts(true);
    const kept = keeping(settings('google', 'todoist'));
    const d = device({fetch: net.fetch, ...kept.over});
    await createSyncRunner(d).syncNow();
    expect(kept.get().accounts).toEqual({todoist: `Test User (${EMAIL})`, google: EMAIL});
    // Google's read reuses the pass's one access token.
    expect(net.calls.filter(c => c.includes('oauth2'))).toHaveLength(1);
    expect(d.lines.join('\n')).not.toContain(EMAIL);
  });

  test('a To-Do pass with no error forgets the earlier title marks it rewrote, and keeps the new ones (#681)', async () => {
    const marks = {...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '↻'}};
    const kept = keeping(setTitleMarks(settings('google', 'todoist'), marks));
    expect(kept.get().earlierTitleMarks).toEqual([DEFAULT_TITLE_MARKS]);
    const runner = createSyncRunner(device({fetch: accounts(true).fetch, ...kept.over}));
    const done = await runner.syncNow();
    expect(done.runs.todo?.errors).toEqual([]);
    expect(kept.get().earlierTitleMarks).toBeUndefined();
    expect(kept.get().titleMarks).toEqual(marks);
  });

  test('a To-Do pass that failed keeps the earlier title marks for the next one (#681)', async () => {
    const kept = keeping(setTitleMarks(settings('google', 'todoist'), {...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '↻'}}));
    const net = accounts(true);
    const fetch: SyncDevice['fetch'] = async (url, init) =>
      url.includes('todoist.com') && !url.endsWith('/user') ? {ok: false, status: 503, json: async () => ({}), text: async () => '', headers: NO_HEADERS} : net.fetch(url, init);
    const done = await createSyncRunner(device({fetch, ...kept.over})).syncNow();
    expect(done.runs.todo?.errors.length).toBeGreaterThan(0);
    expect(kept.get().earlierTitleMarks).toEqual([DEFAULT_TITLE_MARKS]);
  });

  test('an account that cannot be read keeps the earlier name, and the log says why without it', async () => {
    const start = {...settings('google', 'todoist'), accounts: {google: EMAIL}};
    const kept = keeping(start);
    const d = device({fetch: accounts(false).fetch, ...kept.over});
    await createSyncRunner(d).syncNow();
    expect(kept.get().accounts).toEqual({google: EMAIL});
    expect(d.lines).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^\[Bridge\] account: todoist: not read, so its row says Connected: .*HTTP 503/),
        expect.stringMatching(/^\[Bridge\] account: google: not read, so its row says Connected: .*HTTP 503/),
      ]),
    );
    expect(d.lines.join('\n')).not.toContain(EMAIL);
  });

  test('a sign-in just moved in forgets the old account when the new one does not read', async () => {
    const kept = keeping({...settings('google', 'todoist'), accounts: {google: EMAIL, todoist: EMAIL}});
    const d = device({
      fetch: accounts(false).fetch,
      importSecrets: async () => [{provider: 'google', moved: true}],
      ...kept.over,
    });
    await createSyncRunner(d).syncNow();
    expect(kept.get().accounts).toEqual({todoist: EMAIL});
  });

  test('a sign-in moved in on the load pass, which runs no module, forgets the old account at once', async () => {
    const kept = keeping({...settings('google', 'todoist'), accounts: {google: EMAIL, todoist: EMAIL}});
    const d = device({
      fetch: accounts(true).fetch,
      importSecrets: async () => [{provider: 'google', moved: true}],
      ...kept.over,
    });
    await createSyncRunner(d).syncNow({load: true});
    expect(kept.get().accounts).toEqual({todoist: EMAIL});
  });
});

describe('the progress and the last error of a pass (#675)', () => {
  /** Each step the view was shown, as `module provider action done/total`. */
  const shown = (s: {module: string; provider?: string; action: string; done: number; total?: number}) =>
    `${[s.module, s.provider, s.action].filter(Boolean).join(' ')} ${s.done}/${s.total ?? '?'}`;

  test('the shown step moves through the steps and counts of a pass of a known size, and ends cleared', async () => {
    // A clock a second apart on each read, so every count is shown, as on a slow tablet.
    let clock = NOW;
    const d = device({now: () => (clock += 1000)});
    const runner = createSyncRunner(d);
    const steps: string[] = [];
    runner.subscribe(s => s.step && steps.push(shown(s.step)));
    const snap = await runner.syncNow();
    // One Todoist task, then one Google calendar holding one event: each step ends at its count.
    expect(steps).toEqual([
      'todo todoist read 0/?',
      'todo repair 0/?',
      'todo read 0/?',
      'todo todoist write 0/1',
      'todo todoist write 1/1',
      'calendar repair 0/?',
      'calendar google read 0/?',
      'calendar google read 0/1',
      'calendar google read 1/1',
      'calendar google write 0/1',
      'calendar google write 1/1',
    ]);
    expect(snap.step).toBeUndefined();
    expect(runner.snapshot().step).toBeUndefined();
    // Each step's time, in the order the steps ran, then the whole pass: the log a device round reads.
    expect(d.lines.filter(l => l.startsWith('[Bridge] timing:'))).toEqual([
      '[Bridge] timing: prepare 2000 ms; todo todoist read 2000 ms; todo repair 2000 ms; ' +
        'todo read 2000 ms; todo todoist write 4000 ms, 1 item; calendar repair 2000 ms; ' +
        'calendar google read 4000 ms, 1 item; calendar google write 4000 ms, 1 item; accounts 1000 ms; total 25000 ms',
    ]);
  });

  test('a failed step leaves its error as the last error, and a later clean pass clears it', async () => {
    let down = true;
    const net = network();
    const fetch: SyncDevice['fetch'] = async (url, init) =>
      down && url.includes('calendarList')
        ? {ok: false, status: 503, json: async () => ({}), text: async () => '', headers: NO_HEADERS}
        : net.fetch(url, init);
    // The Calendar alone: this fake tablet loses the To-Do's rows, so a second To-Do pass fails.
    const calendarOnly = setModule(settings('google'), 'todo', false);
    const runner = createSyncRunner(device({fetch, loadSettings: async () => ({ok: true, value: calendarOnly})}));
    const failed = await runner.syncNow();
    expect(failed.lastError).toEqual({at: NOW, module: 'calendar', place: {module: 'calendar', action: 'read', provider: 'google'}});
    down = false;
    const clean = await runner.syncNow();
    expect(clean.runs.calendar?.errors).toEqual([]);
    expect(clean.lastError).toBeUndefined();
  });

  test('a pass that runs no module keeps the last error', async () => {
    const net = network();
    const runner = createSyncRunner(device({
      fetch: async (url, init) =>
        url.includes('calendarList')
          ? {ok: false, status: 503, json: async () => ({}), text: async () => '', headers: NO_HEADERS}
          : net.fetch(url, init),
    }));
    const failed = await runner.syncNow();
    expect(failed.lastError?.module).toBe('calendar');
    // The load pass checks no device, so it runs nothing and cannot clear it.
    const load = await runner.syncNow({load: true});
    expect(load.lastError).toEqual(failed.lastError);
  });
});

test('an OAuth Todoist sign-in syncs, is refreshed after one hour and saved before use, with no token in the log (#770)', async () => {
  let now = NOW;
  const server = fakeTodoistOAuth({now: () => now});
  const verifier = 'synthetic-verifier-0123456789-0123456789-0123456789';
  const code = server.consent(verifier);
  const first = await exchangeCode(server.fetch, TODOIST_CLIENT, {code, verifier, account: 'grant-1'}, now);
  const kept: {todoist: string} = {todoist: credentialText(first)};
  const order: string[] = [];
  const net = network();
  const fetch = server.api(async (url: string, init: Parameters<SyncDevice['fetch']>[1]) => {
    order.push(`api ${init.headers.Authorization}`);
    return net.fetch(url, init);
  }) as SyncDevice['fetch'];
  const d = device({
    fetch,
    now: () => now,
    loadSettings: async () => ({ok: true, value: settings('todoist')}),
    secrets: {
      read: async p => (p === 'todoist' ? kept.todoist : null),
      remove: async () => {},
      write: async () => {},
      replace: async (_p, value) => {
        order.push(`replace ${JSON.parse(value).data.accessToken}`);
        kept.todoist = value;
      },
    },
  });
  const runner = createSyncRunner(d);
  expect((await runner.syncNow()).runs.todo).toMatchObject({errors: []});
  now += 3_600_000;
  // The fake To-Do lists no row back, so the second pass reports its link's row missing; no sign-in error.
  const second = (await runner.syncNow()).runs.todo;
  expect(second?.errors.filter(error => !error.includes('device row missing'))).toEqual([]);
  expect(order.indexOf('replace synthetic-access-2')).toBeGreaterThan(-1);
  expect(order.indexOf('replace synthetic-access-2')).toBeLessThan(order.indexOf('api Bearer synthetic-access-2'));
  expect(JSON.parse(kept.todoist).data.refreshToken).toBe('synthetic-refresh-2');
  const log = d.lines.join('\n');
  for (const secret of ['synthetic-access', 'synthetic-refresh', code, verifier]) {
    expect(log).not.toContain(secret);
  }
});

describe('Verify Sync (#790)', () => {
  const row = (localId: string, title: string) => ({localId, title, detail: '', due: null, completed: false, modified: 1, deleted: false});

  test('it counts Todoist against the tablet and writes to neither side', async () => {
    const real = createDeviceStores(rows(), () => NOW);
    const wrote: string[] = [];
    const refuse = (name: string) => async () => {
      wrote.push(name);
      throw new Error(`${name} is a write`);
    };
    const tasks = {
      ...real.tasks,
      list: async () => [row('l1', 'Buy milk'), row('l2', 'Buy milk')],
      serviceIdOf: () => 'r1',
      create: refuse('create'),
      update: refuse('update'),
      remove: refuse('remove'),
      removeAll: undefined,
    };
    const net = network();
    const bodies: string[] = [];
    const fetch: SyncDevice['fetch'] = (url, init) => {
      bodies.push(String(init?.body ?? ''));
      return net.fetch(url, init);
    };
    const dev = device({stores: {...real, tasks}, fetch});
    const counts = await createSyncRunner(dev).verify();
    expect(counts).toMatchObject({service: 1, tablet: 2, matched: 1, duplicates: 1, missingOnTablet: 0, missingOnService: 0});
    expect(wrote).toEqual([]);
    expect(bodies.some(body => body.includes('commands'))).toBe(false);
    // The log holds counts only, never a title.
    expect(dev.lines.join('\n')).not.toContain('Buy milk');
    expect(dev.lines.some(line => line.startsWith('[Bridge] verify: service 1'))).toBe(true);
  });

  test('with 50 completed linked tasks it sends two Todoist requests and leaves the shared sync token (#813)', async () => {
    const net = network();
    const open = Array.from({length: 50}, (_, i) => ({id: `r${i}`, project_id: 'p1', content: `Task ${i}`, description: '', checked: false, due: null}));
    const projects = [{id: 'p1', name: 'Inbox', inbox_project: true}];
    const todoist: string[] = [];
    const tokens: unknown[] = [];
    let done = false;
    const answer = (body: unknown) => ({ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), headers: NO_HEADERS});
    const fetch: SyncDevice['fetch'] = async (url, init) => {
      if (!url.startsWith(TODOIST_API)) {
        return net.fetch(url, init);
      }
      todoist.push(`${init?.method} ${url.replace(/\?.*$/, '')}`);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.endsWith('/sync') && body.sync_token !== undefined) {
        tokens.push(body.sync_token);
        // The first read lists the 50 open; once they are done, a read answers them so, with a newer token.
        if (body.sync_token === '*') {
          return answer({sync_token: 's1', full_sync: true, items: open, projects});
        }
        return answer({sync_token: done ? 's2' : 's1', full_sync: false, items: done ? open.map(t => ({...t, checked: true})) : [], projects: []});
      }
      if (url.includes('/tasks/completed/by_completion_date')) {
        return answer({items: open.map(t => ({...t, checked: true})), next_cursor: null});
      }
      return answer({results: [], next_cursor: null});
    };
    const dev = device({fetch});
    const runner = createSyncRunner(dev);
    expect((await runner.syncNow()).runs.todo?.counts.added).toBe(50);
    done = true;
    todoist.length = 0;
    const counts = await runner.verify();
    expect(todoist).toEqual([`POST ${TODOIST_API}/sync`, `GET ${TODOIST_API}/tasks/completed/by_completion_date`]);
    expect(counts.unread).toBe(0);
    // The next pass still asks from the token its own last read kept, not the one Verify read.
    tokens.length = 0;
    await runner.syncNow();
    expect(tokens[0]).toBe('s1');
  });

  test('signed out of Todoist, it says why and does not run', async () => {
    const dev = device({secrets: {read: async () => null, remove: async () => {}, write: async () => {}}});
    await expect(createSyncRunner(dev).verify()).rejects.toThrow();
    expect(dev.lines.some(line => line.startsWith('[Bridge] verify: not run'))).toBe(true);
  });
});

describe('the Digest and Telegram «Saved Messages» (#42)', () => {
  /** «Saved Messages» from the phone; the cursor is the count of changes read. */
  function savedMessages() {
    const changes: SavedMessage[] = [];
    const client: SavedMessagesClient = {
      send: async () => {
        throw new Error('no send in these tests');
      },
      changes: async cursor => ({
        messages: changes.slice(cursor === null ? 0 : Number(cursor)),
        cursor: String(changes.length),
      }),
    };
    const kept = new Map<string, string>();
    const digest: DeviceDigest = {
      write: async entries => {
        const result = {inserted: 0, updated: 0, failed: [] as Array<{sourceId: string; reason: string}>};
        for (const e of entries) {
          result[kept.has(e.sourceId) ? 'updated' : 'inserted'] += 1;
          kept.set(e.sourceId, e.text);
        }
        return result;
      },
    };
    let text: string | null = null;
    const state: StoredState<SavedMessagesState> = {
      load: async () => ({
        ok: true,
        value: text === null ? savedMessagesCodec.empty() : savedMessagesCodec.decode(JSON.parse(text), 1),
        from: text === null ? 'none' : 'file',
      }),
      save: async value => {
        text = JSON.stringify(savedMessagesCodec.encode(value));
      },
      clear: async () => {
        text = null;
      },
    };
    const sync = createSavedMessagesSync(client, digest, state);
    return {changes, kept, open: async () => sync};
  }

  const digestOn = () => setModule(defaultSettings(), 'digest', true);

  test('each pass writes the new and edited messages into the Digest, never one twice', async () => {
    const tg = savedMessages();
    const runner = createSyncRunner(
      device({loadSettings: async () => ({ok: true, value: digestOn()}), savedMessages: tg.open}),
    );
    tg.changes.push({id: '1', text: 'Frist', url: '', sentAt: 1});
    expect((await runner.syncNow()).runs.digest).toMatchObject({counts: {added: 1, changed: 0}, errors: []});
    expect((await runner.syncNow()).runs.digest).toMatchObject({counts: {added: 0, changed: 0}, errors: []});
    tg.changes.push({id: '1', text: 'First', url: '', sentAt: 1});
    expect((await runner.syncNow()).runs.digest).toMatchObject({counts: {added: 0, changed: 1}, errors: []});
    expect([...tg.kept.values()]).toEqual(['First']);
  });

  test('a Digest with Telegram not connected is not run, and the other modules still run', async () => {
    const both = setModule(settings('todoist'), 'digest', true);
    const snap = await createSyncRunner(
      device({loadSettings: async () => ({ok: true, value: both}), savedMessages: async () => null}),
    ).syncNow();
    expect(snap.runs.digest).toMatchObject({notRun: true, errors: ['telegram-signed-out']});
    expect(snap.runs.todo).toMatchObject({errors: []});
  });

  test('a Telegram connection that does not read fails the Digest run with its reason', async () => {
    const snap = await createSyncRunner(
      device({
        loadSettings: async () => ({ok: true, value: digestOn()}),
        savedMessages: async () => {
          throw new Error('the session key is unreadable');
        },
      }),
    ).syncNow();
    expect(snap.runs.digest?.errors).toEqual([
      'the Telegram connection did not read: the session key is unreadable',
    ]);
  });
});

test("the tablet's Google sign-in syncs with the client it carries, refreshed and saved before use, with no secret in the log (#788)", async () => {
  const credential = {
    clientId: 'synthetic-web.apps.example',
    clientSecret: 'synthetic-web-secret',
    accessToken: 'synthetic-google-access-1',
    refreshToken: 'synthetic-google-refresh-1',
    expiresAt: NOW - 1,
    scope: ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.readonly'],
    account: 'grant-g',
  };
  const kept = {google: credentialText(credential)};
  const order: string[] = [];
  const net = network();
  const fetch: SyncDevice['fetch'] = async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      order.push(`token ${init.body}`);
      return {
        ok: true,
        status: 200,
        json: async () => ({access_token: 'synthetic-google-access-2', expires_in: 3599}),
        text: async () => '',
        headers: NO_HEADERS,
      };
    }
    order.push(`api ${init.headers.Authorization}`);
    return net.fetch(url, init);
  };
  const d = device({
    fetch,
    googleClient: undefined,
    loadSettings: async () => ({ok: true, value: settings('google')}),
    secrets: {
      read: async p => (p === 'google' ? kept.google : null),
      remove: async () => {},
      write: async () => {},
      replace: async (_p, value) => {
        order.push(`replace ${JSON.parse(value).data.accessToken}`);
        kept.google = value;
      },
    },
  });
  const run = await createSyncRunner(d).syncNow();
  expect(run.runs.calendar).toMatchObject({errors: []});
  expect(order[0]).toContain('client_secret=synthetic-web-secret');
  expect(order[0]).toContain('refresh_token=synthetic-google-refresh-1');
  expect(order[1]).toBe('replace synthetic-google-access-2');
  expect(order.slice(2).every(line => line === 'api Bearer synthetic-google-access-2')).toBe(true);
  const saved = JSON.parse(kept.google).data;
  expect([saved.refreshToken, saved.clientSecret]).toEqual(['synthetic-google-refresh-1', 'synthetic-web-secret']);
  const log = d.lines.join('\n');
  for (const secret of ['synthetic-google-access', 'synthetic-google-refresh', 'synthetic-web-secret']) {
    expect(log).not.toContain(secret);
  }
});

test('a stored Google sign-in with no client secret fails the calendar run with the reason (#788)', async () => {
  const text = credentialText({clientId: 'c', accessToken: 'a', refreshToken: 'r', expiresAt: NOW + 3_600_000, scope: [], account: 'g'});
  const run = await createSyncRunner(
    device({
      loadSettings: async () => ({ok: true, value: settings('google')}),
      secrets: {read: async p => (p === 'google' ? text : null), remove: async () => {}, write: async () => {}},
    }),
  ).syncNow();
  expect(run.runs.calendar?.errors).toEqual(['google: the stored Google sign-in has no client secret']);
});

test('an ended sign-in leaves a last error that says so, for Todoist and Google (#933)', async () => {
  const old = credentialText({
    clientId: 'https://inktools.martonpaulo.com/oauth/todoist.json',
    accessToken: 'synthetic-access-1',
    refreshToken: 'synthetic-refresh-1',
    expiresAt: NOW + 3_600_000,
    scope: ['data:read_write'],
    account: 'grant-1',
  });
  const d = device({
    loadSettings: async () => ({ok: true, value: settings('todoist')}),
    secrets: {read: async p => (p === 'todoist' ? old : null), remove: async () => {}, write: async () => {}},
  });
  const snap = await createSyncRunner(d).syncNow();
  expect(snap.lastError?.reason).toBe('signedOut');
  expect(snap.lastError?.place?.provider).toBe('todoist');
});
