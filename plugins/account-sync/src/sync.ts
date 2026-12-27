/**
 * What runs a sync on the tablet (#28, #44): the Settings view's «Sync Now» (#40) and the automatic
 * pass, one at PluginHost start and then at the pace of `autoSync.ts` while the host lives, on the
 * timers `index.js` passes (the native ones, #283). Before
 * this, no code on the tablet called `runBridgeSync`. This file binds sync-core's runner to the
 * device: the saved Settings, the sign-in files (#90), the device probe (#43) and the Calendar and
 * To-Do stores over the content providers. It keeps the state between passes on disk, one state and
 * one Todoist cache per mode (`syncState.ts`, #765), read once per mode while the host lives, so a
 * restart never makes a task again; the runs Settings shows stay in memory: «last synced» is the
 * last run since the plugin host started (#39).
 */
import {
  ACCOUNT_PROVIDERS,
  AccountProvider,
  activePlan,
  basicCredentials,
  BridgeModules,
  BridgeSettings,
  BridgeState,
  CalendarSource,
  createOutbox,
  jsonBytes,
  Outbox,
  SYNC_CACHE_MAX_BYTES,
  syncMode,
  SyncMode,
  todoistCacheCodec,
  createCalDavProvider,
  createCalDavWriter,
  createGoogleCalendarProvider,
  createGoogleCalendarWriter,
  createIcsProvider,
  createTodoistProvider,
  AccessSource,
  credentialText,
  parseTodoistSignIn,
  refusalOf,
  todoistAccess,
  todoistCache,
  TodoistCache,
  discoverCalDavCalendars,
  fetchGoogleAccount,
  googleAccess,
  GoogleSignIn,
  parseGoogleSignIn,
  fetchTodoistAccount,
  HttpFetch,
  httpsUrl,
  ICLOUD_CALDAV_ROOT,
  icsFeedName,
  initialBridgeState,
  ModuleAvailability,
  ModuleId,
  ModuleRun,
  OAuthClient,
  parseICloudSignIn,
  ProbeProblems,
  ProviderId,
  refreshAccessToken,
  removeCalendarRows,
  removeImportedTasks,
  runBridgeSync,
  scopedCalendarProvider,
  scopedProvider,
  scopedStore,
  sendsTabletOnly,
  tabletProvider,
  verifyTasks,
  VerifyCounts,
  clearTestProject,
  fillTestProject,
  TEST_FILL_TASKS,
  TEST_OBJECT_NAME,
  TestProjectResult,
  TODOIST_API,
  SecretStore,
  setAccount,
  setIcsNames,
  SignedOutError,
  forgetEarlierTitleMarks,
  titleMarksOf,
  TimeWindow,
  TitleSettings,
  TwoWayModule,
} from '@ink-tools/sync-core';
import type {CleanupResult, RemovalProgress, SyncStep} from '@ink-tools/sync-core';
import type {Capability, CapabilityStatus} from '@ink-tools/sn-adapter';
import type {DeviceStores} from './deviceStores';
import type {SecretDrop} from './secretStore';
import type {SavedMessagesSync} from './savedMessages';
import {capabilitiesOf, probeDetails, probeProblems} from './probe';
import {createPassTracker, LastError, lastErrorOf, PassTracker, watched} from './progress';
import {logBlocked, logRun} from './statusText';
import {onCacheFreed, type SyncStateFiles} from './syncState';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
/** The calendar window: the days before and after today that Bridge keeps in the native Calendar. */
export const WINDOW_DAYS_BEFORE = 7;
export const WINDOW_DAYS_AFTER = 60;

export function calendarWindow(now: number): TimeWindow {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = today.getTime();
  return {
    from: start - WINDOW_DAYS_BEFORE * DAY,
    to: start + WINDOW_DAYS_AFTER * DAY,
  };
}

type Fetch = HttpFetch<{json(): Promise<unknown>; text(): Promise<string>; headers: {get(name: string): string | null}}>;

export interface SyncDevice {
  loadSettings(): Promise<
    {ok: true; value: BridgeSettings} | {ok: false; message: string}
  >;
  /** Keeps each module's first-link time in Settings (`firstLinked`); absent, it is not kept. */
  saveSettings?(settings: BridgeSettings): Promise<{ok: boolean; message?: string}>;
  secrets: SecretStore;
  /**
   * The Calendar and To-Do over the content providers (`createDeviceStores`); absent until the
   * native writer is in the build. Passed in, so the bundle holds sn-adapter's internals only once
   * that writer binds them.
   */
  stores?: DeviceStores;
  /**
   * The adapt-on/off probe (#43) of the capabilities given, only those of modules that are on;
   * absent until its device reader is in the build.
   */
  probe?: (capabilities: Capability[]) => Promise<CapabilityStatus[]>;
  /**
   * Moves the sign-in drop files `inkctl secret set` left into the private folder (#116,
   * `importSecretDrops`); each pass runs it first, so a start and «Sync Now» both take them.
   */
  importSecrets?: () => Promise<SecretDrop[]>;
  /** The Google OAuth client the refresh needs (#200); null when it is not on the tablet. */
  googleClient?: () => Promise<OAuthClient | null>;
  fetch: Fetch;
  now: () => number;
  log?: (line: string) => void;
  /** A new, unique UID for an event made on the tablet and sent to iCloud (#30); tests fix it. */
  newUid?: () => string;
  /** The state and cache files of each mode (#765); absent, the state lives in memory until the host stops. */
  syncState?: SyncStateFiles;
  /**
   * `SavedMessages`, the Digest's two-way sync with Telegram «Saved Messages» (#42): answers the sync
   * while Telegram is connected, null while it is not; a throw is a connection that did not read.
   * Absent until the TDLib client is in the build (D182 A), so a Digest that is on waits for Telegram.
   */
  savedMessages?: SavedMessages;
}

export type SavedMessages = () => Promise<Pick<SavedMessagesSync, 'receive'> | null>;

/** A UID for an iCloud event made on the tablet: the time and a random part, never a person's data. */
const randomUid = (now: number) =>
  `${now.toString(36)}-${Math.random().toString(36).slice(2, 12)}@ink-tools`;

/** A source that is on but cannot read: its pass fails with the reason, never an empty calendar. */
const failing = (id: ProviderId, reason: string, cause?: unknown): CalendarSource => {
  // A sign-in the service no longer accepts keeps its refusal, so Settings says «Sign-in ended» (#933).
  const refusal = refusalOf(cause);
  const error = () => Object.assign(new Error(reason), refusal ? {reason: refusal} : {});
  return {
    id,
    provider: {
      listCalendars: () => Promise.reject(error()),
      listEvents: () => Promise.reject(error()),
    },
  };
};

/** A provider with no sign-in names the tablet screen that connects it, never a command (#487). */
const SIGNED_OUT = "not connected: connect it in Account Sync's Settings";

/**
 * What a pass learns of the accounts it signs in to (#433): a reader per service, run after the
 * sync, and each ICS feed's calendar name by its address as Settings keeps it. Never logged.
 */
export interface AccountReads {
  readers: Partial<Record<AccountProvider, () => Promise<string>>>;
  ics: Record<string, string>;
}

export const noAccountReads = (): AccountReads => ({readers: {}, ics: {}});

/**
 * What the Todoist calls send for the stored sign-in: the personal token (#714), or the OAuth
 * sign-in's access source (#770), whose refresh is saved before use. Every Todoist call of a pass or
 * of Test Mode reads the stored text through here, never as a token: an OAuth sign-in's text is a
 * JSON document, which Todoist answers with 401.
 */
function todoistSignInOf(device: SyncDevice, stored: string): string | AccessSource {
  return todoistAccess(parseTodoistSignIn(stored), {
    fetch: device.fetch,
    now: device.now,
    save: credential => {
      if (!device.secrets.replace) {
        return Promise.reject(new Error('the sign-in store cannot replace a sign-in'));
      }
      return device.secrets.replace('todoist', credentialText(credential));
    },
  });
}

/**
 * Google Calendar (#200, #788): the stored `google` text is the tablet's sign-in from the phone (#791),
 * sync-core's credential document refreshed with the client it carries and written back with
 * `replace` before use, as Todoist's; else the developer route's raw refresh token, refreshed with
 * the `google-client` file. A missing or broken client fails this source with the reason, never an
 * empty calendar.
 */
async function googleSource(device: SyncDevice, accounts: AccountReads): Promise<CalendarSource> {
  const stored = await device.secrets.read('google');
  if (stored === null) {
    return failing('google', SIGNED_OUT);
  }
  let signedIn: GoogleSignIn;
  try {
    signedIn = parseGoogleSignIn(stored);
  } catch (e) {
    return failing('google', (e as Error).message);
  }
  let access: () => Promise<string>;
  if (signedIn.kind === 'oauth') {
    const source = googleAccess(signedIn.credential, {
      fetch: device.fetch,
      now: device.now,
      save: credential => {
        if (!device.secrets.replace) {
          return Promise.reject(new Error('the sign-in store cannot replace a sign-in'));
        }
        return device.secrets.replace('google', credentialText(credential));
      },
    });
    access = () => source.accessToken();
  } else {
    let client: OAuthClient | null;
    try {
      client = (await device.googleClient?.()) ?? null;
    } catch (e) {
      return failing('google', `the Google sign-in client did not read: ${(e as Error).message}`);
    }
    if (!client) {
      // The client comes only from the developer route, `inkctl secret set google-client` (#200).
      return failing('google', 'the Google sign-in client is not on the tablet');
    }
    // One access token per pass: each request asks for it, and it lasts an hour.
    let pending: Promise<string> | undefined;
    const refreshToken = signedIn.refreshToken;
    access = () => (pending ??= refreshAccessToken(device.fetch, client, refreshToken));
  }
  accounts.readers.google = () => fetchGoogleAccount(device.fetch, access);
  return {
    id: 'google',
    provider: createGoogleCalendarProvider(device.fetch, access),
    writer: createGoogleCalendarWriter(device.fetch, access),
  };
}

/** Where a provider's notes go, such as a time zone read as UTC (#61). */
const warnTo = (device: SyncDevice, id: ProviderId) => (warnings: string[]) =>
  warnings.forEach(w => (device.log ?? console.log)(`[Bridge] ${id}: ${w}`));

/**
 * iCloud over CalDAV (#30): the sign-in `inkctl secret set icloud` sent, the owner's calendars found
 * by discovery once per pass, and the CalDAV writer, so the push of tablet edits reaches iCloud.
 */
async function icloudSource(device: SyncDevice): Promise<CalendarSource> {
  const raw = await device.secrets.read('icloud');
  if (raw === null) {
    return failing('icloud', SIGNED_OUT);
  }
  const {appleId, password} = parseICloudSignIn(raw);
  const signIn = {
    username: appleId,
    getPassword: async () => password,
    basicAuth: basicCredentials,
  };
  let calendars;
  try {
    calendars = await discoverCalDavCalendars({
      ...signIn,
      fetch: device.fetch,
      root: ICLOUD_CALDAV_ROOT,
    });
  } catch (e) {
    return failing('icloud', `the iCloud calendars did not read: ${(e as Error).message}`, e);
  }
  return {
    id: 'icloud',
    provider: createCalDavProvider({
      ...signIn,
      fetch: device.fetch,
      calendars,
      onWarnings: warnTo(device, 'icloud'),
    }),
    writer: createCalDavWriter({
      ...signIn,
      fetch: device.fetch,
      calendars,
      newUid: () => (device.newUid ?? (() => randomUid(device.now())))(),
      now: device.now,
    }),
  };
}

/**
 * The ICS feeds in Settings (#30), one read-only calendar each: no writer, so a tablet edit to one
 * is reported, never sent. A feed's id is its HTTPS address, unique across sources; its name holds
 * only the host, as a private feed's path is a secret.
 */
function icsSource(device: SyncDevice, feeds: string[], accounts: AccountReads): CalendarSource {
  if (!feeds.length) {
    return failing('ics', 'no ICS feed address in Settings');
  }
  const named = feeds.map((url, i) => {
    const https = httpsUrl(url);
    return {id: https, url: https, name: icsFeedName(https, i), address: url};
  });
  const onName = (id: string, name: string) => {
    const feed = named.find(f => f.id === id);
    if (feed) {
      accounts.ics[feed.address] = name;
    }
  };
  const fetchText = async (url: string) => {
    const res = await device.fetch(url, {method: 'GET', headers: {Accept: 'text/calendar'}});
    if (!res.ok) {
      throw new Error(`the feed answered HTTP ${res.status}`);
    }
    return res.text();
  };
  return {
    id: 'ics',
    provider: createIcsProvider(fetchText, named, warnTo(device, 'ics'), onName),
  };
}

/**
 * The modules of one pass, with only the providers the plan turned on. A provider whose sign-in
 * read fails, or that is not built for the tablet yet, is a failing source, so its error shows.
 */
export async function buildModules(
  device: SyncDevice,
  providers: ProviderId[],
  icsFeeds: string[] = [],
  defaultCalendarId?: string,
  accounts: AccountReads = noAccountReads(),
  tracker?: PassTracker,
  todoist?: TodoistCache,
  /** The title marks Settings chose and the earlier sets titles may still carry (#681). */
  titles?: TitleSettings,
  /**
   * Test Mode's object (`TEST_OBJECT_NAME`, #768): To-Do sees only that Todoist project and Calendar
   * only the calendars of that name; absent is the whole account.
   */
  testObject?: string,
  /** The mode's Todoist writes not confirmed yet (#765); absent, one in memory. */
  outbox?: Outbox,
): Promise<BridgeModules> {
  const modules: BridgeModules = {};
  if (providers.includes('telegram') && device.savedMessages) {
    try {
      const saved = await device.savedMessages();
      if (saved) {
        modules.digest = {receive: () => saved.receive()};
      }
    } catch (e) {
      // A connection that does not read fails the Digest run with its reason, never «not connected».
      const reason = `the Telegram connection did not read: ${(e as Error).message}`;
      modules.digest = {receive: () => Promise.reject(new Error(reason))};
    }
  }
  // Without the content providers the probe cannot have passed, so no Calendar or To-Do is in the plan.
  const stores = device.stores;
  if (!stores) {
    return modules;
  }
  const sources: CalendarSource[] = [];
  for (const id of providers) {
    try {
      if (id === 'google') {
        sources.push(await googleSource(device, accounts));
      } else if (id === 'icloud') {
        sources.push(await icloudSource(device));
      } else if (id === 'ics') {
        sources.push(icsSource(device, icsFeeds, accounts));
      }
    } catch (e) {
      sources.push(
        failing(id, `the sign-in did not read: ${(e as Error).message}`),
      );
    }
  }
  // A failed call is kept at the step sync-core reports, for the view's last error (#675).
  const watch = <T extends object>(target: T): T => (tracker ? watched(target, tracker) : target);
  if (sources.length) {
    // In Test Mode no repair either: it rewrites rows of every calendar (#768).
    const testCalendar = {...stores.calendar, repair: undefined};
    modules.calendar = {
      sources: sources.map(s => ({
        ...s,
        provider: watch(testObject ? scopedCalendarProvider(s.provider, testObject) : s.provider),
        writer: s.writer && watch(s.writer),
      })),
      store: watch(testObject ? testCalendar : stores.calendar),
      progress: tracker?.sink,
      window: calendarWindow(device.now()),
      // Settings' calendar for new tablet events (#29); absent, such an event is only reported.
      defaultCalendarId,
      // The writer's notes, such as the extra copies of an event it removed (#218).
      takeWarnings: () => stores.calendar.takeWarnings(),
    };
  }
  if (providers.includes('todoist')) {
    let provider;
    try {
      const stored = await device.secrets.read('todoist');
      const token = stored === null ? null : todoistSignInOf(device, stored);
      provider =
        token === null
          ? null
          : createTodoistProvider({token, fetch: device.fetch, cache: todoist, titles, outbox});
      if (token !== null) {
        const options = {token, fetch: device.fetch};
        accounts.readers.todoist = () => fetchTodoistAccount(options);
      }
    } catch (e) {
      // A sign-in that does not read fails the to-do run with its reason, never «not signed in»; one that
      // has ended (an earlier client's, #789) says only to connect again.
      // The ended one is thrown as it is, so its refusal reaches Settings' row (#933).
      const no = () => Promise.reject(e instanceof SignedOutError ? e : new Error(`the sign-in did not read: ${(e as Error).message}`));
      provider = {list: no, get: no, create: no, update: no, remove: no};
    }
    if (provider) {
      const [todoProvider, todoStore] = testObject
        ? [scopedProvider(provider, testObject), scopedStore(stores.tasks, testObject)]
        : [provider, stores.tasks];
      modules.todo = {provider: watch(todoProvider), store: watch(todoStore), progress: tracker?.sink, outbox};
    }
  }
  return modules;
}

export interface SyncSnapshot {
  running: boolean;
  runs: Partial<Record<ModuleId, ModuleRun>>;
  /** The probe's problems per module; empty until the probe answers. */
  probe: ProbeProblems;
  /** Why the last pass did not start, such as unreadable Settings. */
  problem?: string;
  /** While a pass runs: its step and count, for «Sending to Google, 12 of 40» and the bar (#675). */
  step?: SyncStep;
  /** The last pass's failure, kept until a pass ends with no error (#675). */
  lastError?: LastError;
  /**
   * «Remove What Account Sync Wrote» of `module`: waiting behind a running sync pass, or running, its
   * count in `step` (#685); absent otherwise.
   */
  removal?: {state: 'waiting' | 'running'; module: TwoWayModule};
  /** The last pass that ran a module, for Test Mode's Last Sync (#768). */
  lastPass?: LastPass;
}

/** Test Mode's two actions on the test project (#768). */
export type TestProjectAction = 'fill' | 'clear';

/** What one pass did: each module's run, its time, and the Todoist requests it sent (#768). */
export interface LastPass {
  mode: SyncMode;
  ms: number;
  todoistRequests: number;
  runs: ModuleRun[];
}

/** The test object a pass in these settings is limited to (#768); absent outside Test Mode. */
export const testObjectOf = (settings: BridgeSettings): string | undefined => (settings.testMode ? TEST_OBJECT_NAME : undefined);

/** `fetch` that counts the requests sent to Todoist, every try of each (#768). */
export function countingTodoist(fetch: Fetch): {fetch: Fetch; count: () => number} {
  let count = 0;
  return {
    fetch: (url, init) => {
      if (url.startsWith(TODOIST_API)) {
        count++;
      }
      return fetch(url, init);
    },
    count: () => count,
  };
}

export interface PassOptions {
  /**
   * The pass when PluginHost loads Bridge: it moves the sign-in drops in and runs only modules an
   * earlier probe of this host cleared, which is none, as the host just started. It never probes:
   * every plugin install restarts the host, and the old insert probe left a Calendar row on each
   * start (#43). The probe runs at «Sync Now» and at the automatic pass.
   */
  load?: boolean;
  /** Only this module, when it is on: inkctl's `sync --module` (#283). */
  only?: ModuleId;
}

/** The settings with every module but `only` turned off, for a pass of that module alone (#283). */
export function onlyModule(settings: BridgeSettings, only: ModuleId): BridgeSettings {
  const modules = Object.fromEntries(
    Object.entries(settings.modules).map(([id, on]) => [id, on && id === only]),
  ) as Record<ModuleId, boolean>;
  return {...settings, modules};
}

export interface SyncRunner {
  /** One pass; a press while one runs joins it instead of starting a second. */
  syncNow(options?: PassOptions): Promise<SyncSnapshot>;
  /**
   * «Remove What Account Sync Wrote» for a module that is off (#89, #423): the Calendar rows or the
   * To-Do tasks it wrote, never the person's own. It waits for a pass that runs, and a pass pressed
   * meanwhile waits for it, so no pass reads a half-removed module.
   */
  removeWritten(module: TwoWayModule): Promise<CleanupResult>;
  /**
   * Test Mode's «Fill Test Project» and «Clear Test Project» (#768), run between passes as a removal
   * is: only while Test Mode is on, and only inside the test project. Throws why it did not run.
   */
  testProject(action: TestProjectAction): Promise<TestProjectResult>;
  /**
   * «Forget Sync State» (#768): removes the state and cache files of the mode on now, between
   * passes, so the next pass reads in full and links rows again by the ids they carry.
   */
  forgetState(): Promise<SyncMode>;
  /**
   * «Verify Sync» (#790): reads Todoist and the tablet's To-Do in the mode on now, pairs them as the
   * sync does and counts what differs, between passes. It writes to neither side. Throws why it did not run.
   */
  verify(): Promise<VerifyCounts>;
  snapshot(): SyncSnapshot;
  subscribe(listener: (s: SyncSnapshot) => void): () => void;
}

const availability = (statuses: CapabilityStatus[]): ModuleAvailability =>
  Object.fromEntries(
    statuses.map(s => [
      s.capability,
      {available: s.available, canWrite: s.canWrite},
    ]),
  );

/**
 * Keep what a pass learned in Settings, re-read first so no switch is lost: each module's first-link
 * time, once, and the account each service is signed in to (#433). An account read that fails keeps
 * the name an earlier pass read, and the log says why, without the name; a service whose sign-in was
 * just moved in forgets the old name first, so a row never names the account signed out of. A
 * To-Do run with no error has rewritten every title, so the earlier title marks it read go (#681).
 */
async function keepSettings(
  device: SyncDevice,
  state: BridgeState,
  accounts: AccountReads,
  movedIn: string[],
  log: (line: string) => void,
  rewrote: readonly TitleSettings['marks'][] = [],
): Promise<void> {
  if (!device.saveSettings) {
    return;
  }
  const names: Partial<Record<AccountProvider, string>> = {};
  for (const [id, read] of Object.entries(accounts.readers) as [AccountProvider, () => Promise<string>][]) {
    try {
      names[id] = await read();
    } catch (e) {
      log(`[Bridge] account: ${id}: not read, so its row says Connected: ${(e as Error).message}`);
    }
  }
  const fresh = await device.loadSettings();
  if (!fresh.ok) {
    return;
  }
  let next: BridgeSettings = {
    ...fresh.value,
    firstLinked: {...state.firstLinked, ...fresh.value.firstLinked},
  };
  for (const id of ACCOUNT_PROVIDERS) {
    if (names[id] !== undefined) {
      next = setAccount(next, id, names[id]);
    } else if (movedIn.includes(id)) {
      next = setAccount(next, id, undefined);
    }
  }
  next = setIcsNames(next, accounts.ics);
  if (rewrote.length) {
    next = forgetEarlierTitleMarks(next, rewrote);
  }
  if (JSON.stringify(next) === JSON.stringify(fresh.value)) {
    return;
  }
  const saved = await device.saveSettings(next);
  if (!saved.ok) {
    log(`[Bridge] sync: the settings were not saved: ${saved.message}`);
  }
}

/** One mode's state between passes (#765): its links and times, its Todoist cache and its unconfirmed writes. */
interface ModeState {
  state: BridgeState;
  /** Todoist's tasks and sync token between passes, so a pass reads only what changed (#680). */
  cache: TodoistCache;
  outbox: Outbox;
  /** The cache's sync token when it was last read or written, so an unchanged cache is not written again. */
  savedToken?: string;
}

export function createSyncRunner(device: SyncDevice): SyncRunner {
  const log = device.log ?? console.log;
  const files = device.syncState;
  /** Each mode's state, read from its files once while the host lives. */
  const modes = new Map<SyncMode, ModeState>();
  const saveState = async (mode: SyncMode, m: ModeState) => {
    await files?.state(mode).save({...m.state, outbox: m.outbox.entries()});
  };
  /**
   * The mode's state, read once. An unreadable state file is the pass's problem, and nothing runs:
   * a pass with no links would make every linked task again (#765). An unreadable cache is only
   * rebuilt: it is deleted and the pass reads Todoist in full.
   */
  const modeState = async (mode: SyncMode): Promise<ModeState | {problem: string}> => {
    const known = modes.get(mode);
    if (known) {
      return known;
    }
    let state = initialBridgeState();
    let cache = todoistCache();
    if (files) {
      const loaded = await files.state(mode).load();
      if (!loaded.ok) {
        return {problem: `the saved sync state did not read, so nothing was synced: ${loaded.message}`};
      }
      state = loaded.value;
      const cached = await files.cache(mode).load();
      if (cached.ok) {
        cache = cached.value;
      } else {
        log(`[Bridge] sync: the Todoist cache did not read, so it is read in full: ${cached.message}`);
        await files.cache(mode).clear().catch(e => log(`[Bridge] sync: the Todoist cache was not removed: ${(e as Error).message}`));
      }
    }
    const m: ModeState = {state, cache, outbox: createOutbox(state.outbox ?? [], () => saveState(mode, m)), savedToken: cache.syncToken};
    modes.set(mode, m);
    return m;
  };
  /**
   * Writes the mode's state, then its cache when its token moved and it fits its bound. A failure is
   * logged; the state stays in memory for the host's life.
   */
  const keep = async (mode: SyncMode, m: ModeState) => {
    if (!files) {
      return;
    }
    try {
      await saveState(mode, m);
    } catch (e) {
      log(`[Bridge] sync: the sync state was not saved: ${(e as Error).message}`);
    }
    if (m.cache.syncToken === m.savedToken) {
      return;
    }
    const bytes = jsonBytes(todoistCacheCodec.encode(m.cache));
    if (bytes > SYNC_CACHE_MAX_BYTES) {
      log(`[Bridge] sync: the Todoist cache holds ${bytes} bytes, past its ${SYNC_CACHE_MAX_BYTES}, so it is not kept; the next start reads Todoist in full`);
      return;
    }
    try {
      await files.cache(mode).save(m.cache);
      m.savedToken = m.cache.syncToken;
    } catch (e) {
      log(`[Bridge] sync: the Todoist cache was not saved: ${(e as Error).message}`);
    }
  };
  // Free removed the cache files: each mode starts its cache again, so the next pass reads in full.
  onCacheFreed(() => {
    for (const m of modes.values()) {
      m.cache = todoistCache();
      m.savedToken = undefined;
    }
  });
  let current: SyncSnapshot = {running: false, runs: {}, probe: {}};
  let pass: Promise<SyncSnapshot> | null = null;
  /** True while `pass` holds a removal, not a sync pass. */
  let removing = false;
  /**
   * The capabilities the probe cleared since the host started; each is probed once, and one that
   * failed is probed again at the next pass that needs it.
   */
  const cleared = new Map<Capability, CapabilityStatus>();
  const listeners = new Set<(s: SyncSnapshot) => void>();
  const publish = (next: SyncSnapshot) => {
    current = next;
    listeners.forEach(l => l(current));
  };

  const run = async ({load = false, only}: PassOptions): Promise<SyncSnapshot> => {
    publish({...current, running: true, step: undefined});
    // Each step's time goes to the log, so a slow pass shows where it waits (#675).
    const tracker = createPassTracker(device.now, step => publish({...current, running: true, step}));
    tracker.phase('prepare');
    const movedIn: string[] = [];
    if (device.importSecrets) {
      try {
        for (const drop of await device.importSecrets()) {
          if (drop.moved) {
            movedIn.push(drop.provider);
          }
          log(
            drop.moved
              ? `[Bridge] secrets: ${drop.provider} moved in from the drop folder`
              : `[Bridge] secrets: ${drop.provider} not moved in: ${drop.problem}`,
          );
        }
      } catch (e) {
        log(
          `[Bridge] secrets: the drop folder check failed: ${
            (e as Error).message
          }`,
        );
      }
    }
    const loaded = await device.loadSettings();
    if (!loaded.ok) {
      log(
        `[Bridge] sync: not run: the settings did not load: ${loaded.message}`,
      );
      return {...current, running: false, step: undefined, problem: loaded.message};
    }
    const settings = only ? {...loaded, value: onlyModule(loaded.value, only)} : loaded;
    // Only the modules that are on are probed, and never in the load pass (#43).
    const wanted = capabilitiesOf(settings.value);
    const statuses: CapabilityStatus[] = wanted.flatMap(c => cleared.get(c) ?? []);
    const unknown = wanted.filter(c => !cleared.has(c));
    let probe: ProbeProblems = probeProblems(statuses);
    if (load && unknown.length) {
      log('[Bridge] sync: the load pass checks no device and writes nothing; the first check runs at «Sync Now» or the automatic pass');
    } else if (device.probe && unknown.length) {
      try {
        for (const status of await device.probe(unknown)) {
          statuses.push(status);
          if (status.available && status.canWrite) {
            cleared.set(status.capability, status);
          }
        }
        probe = probeProblems(statuses);
      } catch (e) {
        log(`[Bridge] sync: the device check failed: ${(e as Error).message}`);
      }
    }
    const mode = syncMode(settings.value);
    const kept = await modeState(mode);
    if ('problem' in kept) {
      log(`[Bridge] sync: not run: ${kept.problem}`);
      return {...current, running: false, step: undefined, problem: kept.problem};
    }
    const plan = activePlan(settings.value, availability(statuses));
    // The log keeps the probe's details; the status shows only its sentences (#417).
    const details = probeDetails(statuses);
    for (const id of load ? [] : plan.blocked) {
      logBlocked(
        id,
        details[id]?.length ? details[id]! : ['the device check has not answered'],
        log,
      );
    }
    const runs = {...current.runs};
    let lastError = current.lastError;
    let lastPass = current.lastPass;
    if (plan.modules.length) {
      const accounts = noAccountReads();
      const titles: TitleSettings = {marks: titleMarksOf(settings.value), earlier: settings.value.earlierTitleMarks};
      // The pass's own count of Todoist requests, for Test Mode's Last Sync (#768).
      const counted = countingTodoist(device.fetch);
      const modules = await buildModules(
        {...device, fetch: counted.fetch},
        plan.providers,
        settings.value.icsFeeds,
        settings.value.defaultCalendarId,
        accounts,
        tracker,
        kept.cache,
        titles,
        testObjectOf(settings.value),
        kept.outbox,
      );
      if (mode === 'test') {
        log(`[Bridge] sync: Test Mode: only the Todoist project and the calendars named «${TEST_OBJECT_NAME}»`);
      }
      const done = await runBridgeSync(plan, modules, kept.state, device.now);
      kept.state = done.state;
      await keep(mode, kept);
      lastError = lastErrorOf(tracker.failures(), Object.values(done.runs) as ModuleRun[]);
      tracker.phase('accounts');
      const todo = done.runs.todo;
      const rewrote = todo && !todo.notRun && !todo.errors.length ? titles.earlier ?? [] : [];
      await keepSettings(device, kept.state, accounts, movedIn, log, rewrote);
      log(tracker.finish());
      lastPass = {mode, ms: tracker.total(), todoistRequests: counted.count(), runs: Object.values(done.runs) as ModuleRun[]};
      for (const [id, r] of Object.entries(done.runs) as [
        ModuleId,
        ModuleRun,
      ][]) {
        runs[id] = r;
        logRun(r, log);
      }
    } else if (movedIn.length) {
      // A sign-in moved in on a pass that runs no module (the load pass, or every module blocked):
      // forget the replaced account's name now, so its row never names the account signed out of.
      await keepSettings(device, kept.state, noAccountReads(), movedIn, log);
    }
    return {running: false, runs, probe, lastError, lastPass};
  };

  /**
   * After a removal the next pass must not read the removed rows as the person's edits: a Calendar
   * row is removed by cancelling it, which the push would send to the service as a delete. So the
   * Calendar's sync time moves past the removal and its baseline empties; the To-Do keeps only the
   * links of the tasks that stay. shortcut: an edit on a row the removal did not take, such as a
   * tablet-made row with no link yet, is older than the new sync time and is not sent; upgrade by
   * keeping each removed row's key out of the push instead, if a device round shows such rows.
   */
  /** The saved settings, read now; a throw names why they did not load. */
  const settingsNow = async (): Promise<BridgeSettings> => {
    const loaded = await device.loadSettings();
    if (!loaded.ok) {
      throw new Error(`the settings did not load: ${loaded.message}`);
    }
    return loaded.value;
  };

  const remove = async (module: TwoWayModule, progress: RemovalProgress): Promise<CleanupResult> => {
    const stores = device.stores;
    if (!stores) {
      return {removed: 0, errors: ['the Calendar and To-Do are not reachable in this build']};
    }
    // Test Mode limits the removal as it limits the sync (#768), in its own mode's state. Settings
    // that do not load throw, which `removeWritten` answers as the removal's error.
    const settings = await settingsNow();
    const mode = syncMode(settings);
    const project = testObjectOf(settings);
    // shortcut: a Calendar row keeps no mark of the test calendar it came from once that calendar is
    // gone, so Test Mode removes no Calendar row; upgrade by keeping each test row's key in the state.
    if (module === 'calendar' && project) {
      return {removed: 0, errors: ['Test Mode is on: turn it off to remove the Calendar rows']};
    }
    const kept = await modeState(mode);
    if ('problem' in kept) {
      return {removed: 0, errors: [kept.problem]};
    }
    if (module === 'calendar') {
      const result = await removeCalendarRows(stores.calendar, progress);
      kept.state = {...kept.state, calendar: {lastSync: device.now(), baseline: []}};
      await keep(mode, kept);
      return result;
    }
    if (project) {
      log(`[Bridge] remove todo: Test Mode: only the project «${project}» and its lists`);
    }
    const tasks = project ? scopedStore(stores.tasks, project) : stores.tasks;
    const {links, ...result} = await removeImportedTasks(tasks, kept.state.links, progress);
    kept.state = {...kept.state, links};
    await keep(mode, kept);
    return result;
  };

  /**
   * Runs `work` between passes (#768): after the pass or removal that runs, and a pass asked for
   * meanwhile waits for it, as a removal does, so no pass reads the mode's state while it changes.
   */
  const between = <T>(work: () => Promise<T>): Promise<T> => {
    const done = (pass ?? Promise.resolve(current)).then(() => {
      removing = true;
      return work();
    });
    const mine: Promise<SyncSnapshot> = done.then(
      () => current,
      () => current,
    ).then(next => {
      removing = false;
      if (pass === mine) {
        pass = null;
      }
      return next;
    });
    pass = mine;
    return done;
  };

  /** Fill or Clear the test project through the test mode's own cache and outbox (#768). */
  const testProject = async (action: TestProjectAction): Promise<TestProjectResult> => {
    const settings = await settingsNow();
    if (!settings.testMode) {
      throw new Error('Test Mode is off');
    }
    const stored = await device.secrets.read('todoist');
    if (stored === null) {
      throw new Error(SIGNED_OUT);
    }
    const token = todoistSignInOf(device, stored);
    const kept = await modeState('test');
    if ('problem' in kept) {
      throw new Error(kept.problem);
    }
    const titles: TitleSettings = {marks: titleMarksOf(settings), earlier: settings.earlierTitleMarks};
    const provider = createTodoistProvider({token, fetch: device.fetch, cache: kept.cache, titles, outbox: kept.outbox});
    try {
      return action === 'fill'
        ? await fillTestProject(provider, TEST_OBJECT_NAME, TEST_FILL_TASKS)
        : await clearTestProject(provider, TEST_OBJECT_NAME);
    } finally {
      await keep('test', kept);
    }
  };

  /** Verify Sync's reads (#790): no create, update or remove of either side, and the state is not written. */
  const verify = async (): Promise<VerifyCounts> => {
    const stores = device.stores;
    if (!stores) {
      throw new Error('the To-Do is not reachable in this build');
    }
    const settings = await settingsNow();
    const stored = await device.secrets.read('todoist');
    if (stored === null) {
      throw new Error(SIGNED_OUT);
    }
    const token = todoistSignInOf(device, stored);
    const kept = await modeState(syncMode(settings));
    if ('problem' in kept) {
      throw new Error(kept.problem);
    }
    const titles: TitleSettings = {marks: titleMarksOf(settings), earlier: settings.earlierTitleMarks};
    // Its own copy of the cache (#813): Verify moves no sync token and leaves the pass's state as it was.
    const cache = {...kept.cache, items: new Map(kept.cache.items), projects: new Map(kept.cache.projects)};
    const todoist = createTodoistProvider({token, fetch: device.fetch, cache, titles, outbox: kept.outbox});
    const project = testObjectOf(settings);
    const [scoped, store] = project ? [scopedProvider(todoist, project), scopedStore(stores.tasks, project)] : [todoist, stores.tasks];
    // The tablet sees Todoist through its limits, as the pass does, so a cut title is no mismatch (#676).
    const provider = tabletProvider(scoped, store.limits);
    const remotes = await provider.list();
    const open = new Set(remotes.map(r => r.remoteId));
    // A linked task done on Todoist is not in its open list: read it, so its row is matched, not
    // missing, in a bounded number of requests (#813).
    const closed = [...new Set(kept.state.links.map(link => link.remoteId).filter(id => !open.has(id)))];
    if (!provider.doneAmong) {
      throw new Error('the Todoist provider cannot read done tasks');
    }
    const done = await provider.doneAmong(closed, device.now());
    remotes.push(...done.tasks);
    return verifyTasks(remotes, await store.list(), kept.state.links, {
      unread: done.unread,
      marks: titles.marks,
      serviceIdOf: store.serviceIdOf?.bind(store),
      fromService: store.fromService?.bind(store),
      policy: {firstLinked: kept.state.firstLinked.todo, sendTabletOnly: sendsTabletOnly(settings).todo},
    });
  };

  /** Removes the mode's two files and forgets it in memory, so the next pass reads it in full (#768). */
  const forget = async (): Promise<SyncMode> => {
    const mode = syncMode(await settingsNow());
    if (files) {
      await files.state(mode).clear();
      await files.cache(mode).clear();
    }
    modes.delete(mode);
    return mode;
  };

  const runner: SyncRunner = {
    testProject(action) {
      return between(() => testProject(action)).then(
        result => {
          log(`[Bridge] test project: ${action}: ${result.done} done${result.errors.map(e => `; ${e}`).join('')}`);
          return result;
        },
        e => {
          log(`[Bridge] test project: ${action}: not run: ${(e as Error).message}`);
          throw e;
        },
      );
    },
    verify() {
      return between(verify).then(
        counts => {
          const {mismatches, ...totals} = counts;
          const shown = (entries: [string, number][]) => entries.map(([name, n]) => `${name} ${n}`).join(', ');
          log(`[Bridge] verify: ${shown(Object.entries(totals))}; mismatches: ${shown(Object.entries(mismatches))}`);
          return counts;
        },
        e => {
          log(`[Bridge] verify: not run: ${(e as Error).message}`);
          throw e;
        },
      );
    },
    forgetState() {
      return between(forget).then(mode => {
        log(`[Bridge] sync: the ${mode} sync state was forgotten; the next pass reads in full`);
        return mode;
      });
    },
    removeWritten(module) {
      // A removal pressed during a sync pass waits for it, and the view says so (#685); one pressed
      // during another removal waits too, and that removal's count stays on screen.
      if (pass && !removing) {
        publish({...current, removal: {state: 'waiting', module}});
      }
      const removal = (pass ?? Promise.resolve(current)).then(() => {
        removing = true;
        const running = {state: 'running' as const, module};
        publish({...current, running: true, step: undefined, removal: running});
        // The pass's tracker redraws the count at most once a second, as a pass's step (#675).
        const tracker = createPassTracker(device.now, step => publish({...current, running: true, removal: running, step}));
        const progress: RemovalProgress = (done, total) => tracker.sink({module, action: 'remove', done, total});
        return remove(module, progress).catch(
          (e): CleanupResult => ({removed: 0, errors: [(e as Error).message]}),
        );
      });
      const done = removal.then(result => {
        log(`[Bridge] remove ${module}: ${result.removed} removed${result.errors.map(e => `; ${e}`).join('')}`);
        return result;
      });
      // A pass pressed during the removal joins this promise, then sees the state it left.
      const mine: Promise<SyncSnapshot> = done.then(() => {
        removing = false;
        if (pass === mine) {
          pass = null;
        }
        const next = {...current, running: false, step: undefined, removal: undefined};
        publish(next);
        return next;
      });
      pass = mine;
      return done;
    },
    syncNow(options = {}) {
      // A pass asked for during a removal runs after it, never in its place (#423).
      if (pass && removing) {
        return pass.then(() => runner.syncNow(options));
      }
      if (pass) {
        return pass;
      }
      const mine: Promise<SyncSnapshot> = run(options)
        .catch(e => ({
          ...current,
          running: false,
          step: undefined,
          problem: (e as Error).message,
        }))
        .then(next => {
          // A removal queued behind this pass holds the slot now; only this pass's own is cleared.
          if (pass === mine) {
            pass = null;
          }
          publish(next);
          return next;
        });
      pass = mine;
      return pass;
    },
    snapshot: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return runner;
}
