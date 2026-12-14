/**
 * Bridge Settings model: every module and every provider is opt in, off by default.
 * Pure data and rules; the plugin stores the JSON and draws the switches (#40).
 */
import {DEFAULT_TITLE_MARKS, titleMarksProblems, type TitleMarks} from './titles';
import {parseUrl} from './url';

export type ModuleId = 'todo' | 'calendar' | 'digest';
export type ProviderId = 'todoist' | 'google' | 'icloud' | 'ics' | 'telegram';

/** Which providers belong to which module. The one owner of this map. */
export const MODULE_PROVIDERS: Record<ModuleId, ProviderId[]> = {
  todo: ['todoist'],
  calendar: ['google', 'icloud', 'ics'],
  // Telegram «Saved Messages», both ways (#42, D182 A).
  digest: ['telegram'],
};

/** Providers a sync only reads: an ICS feed is never written, so no tablet item is sent there (#411). */
export const READ_ONLY_PROVIDERS: readonly ProviderId[] = ['ics'];

export const MODULES = Object.keys(MODULE_PROVIDERS) as ModuleId[];

/** The modules that sync both ways, so they can hold tablet-only items. */
export type TwoWayModule = 'todo' | 'calendar';
export const TWO_WAY_MODULES: TwoWayModule[] = ['todo', 'calendar'];

export interface BridgeSettings {
  schema: 1;
  modules: Record<ModuleId, boolean>;
  providers: Record<ProviderId, boolean>;
  /**
   * «Send Tablet-Only Items», Test Mode's own switches (#768): off, items the tablet held before the
   * first link stay local. Outside Test Mode a module always sends them (`sendsTabletOnly`).
   */
  sendTabletOnly: Record<TwoWayModule, boolean>;
  /** Epoch ms of each module's first pass, kept as the record of the first link. */
  firstLinked: Partial<Record<TwoWayModule, number>>;
  /**
   * The ICS feeds the `ics` provider reads, each its `https:` or `webcal:` address as the owner
   * gave it (#30). A private feed's address is a secret of its own, so Settings never shows it whole.
   */
  icsFeeds: string[];
  /**
   * The calendar that receives an event made on the tablet (#29), by its service id, as a pass
   * lists it (`ModuleRun.calendars`); absent, such an event stays on the tablet and is reported.
   */
  defaultCalendarId?: string;
  /**
   * Test Mode (#768), a row of the Developer Tools that the round's `settings` action also sets:
   * To-Do syncs only the test project and Calendar only the test calendars (`scope.ts`), each mode
   * with its own state (#765). Absent is off; the key is written only while it is on.
   */
  testMode?: true;
  /**
   * The account each connected service is signed in to, as its row shows it (#433): read from the
   * service at a sync pass, kept only here, never logged. iCloud's comes from its sign-in instead.
   */
  accounts: Accounts;
  /** The marks To-Do titles show Todoist's fields with (#681); absent is #680's set. */
  titleMarks?: TitleMarks;
  /**
   * The sets titles were written with before the last changes, newest first, which a pass still
   * reads and strips until it has rewritten the titles (#681).
   */
  earlierTitleMarks?: TitleMarks[];
  /** How often a pass reads the services (#764); absent is `DEFAULT_TODO_INTERVALS`. */
  todoIntervals?: TodoIntervals;
}

/** The automatic pass's cadence (#764): in the background, and while the tablet's To-Do app is open. */
export interface TodoIntervals {
  backgroundMinutes: number;
  openSeconds: number;
}

/** The owner's values (2026-12-09, #764), the one owner of these defaults. */
export const DEFAULT_TODO_INTERVALS: TodoIntervals = {backgroundMinutes: 5, openSeconds: 20};

/**
 * The allowed range of each interval (#764's Plan): the floors keep the battery and Todoist's
 * request limit safe (10 s is 90 requests in 15 minutes), the ceilings keep the list current.
 */
export const TODO_INTERVAL_RANGE: Record<keyof TodoIntervals, {min: number; max: number}> = {
  backgroundMinutes: {min: 2, max: 60},
  openSeconds: {min: 10, max: 120},
};

/** The values Settings offers for each interval, inside its range and with its default. */
export const TODO_INTERVAL_STEPS: Record<keyof TodoIntervals, readonly number[]> = {
  backgroundMinutes: [2, 5, 10, 15, 30, 60],
  openSeconds: [10, 20, 30, 60, 120],
};

/** Each interval outside its range, with the reason; empty when both are allowed. */
export function todoIntervalProblems(value: TodoIntervals): string[] {
  return (Object.keys(TODO_INTERVAL_RANGE) as (keyof TodoIntervals)[]).flatMap(key => {
    const {min, max} = TODO_INTERVAL_RANGE[key];
    const n = value[key];
    return Number.isInteger(n) && n >= min && n <= max ? [] : [`${key} must be a whole number from ${min} to ${max}`];
  });
}

export const todoIntervalsOf = (s: BridgeSettings): TodoIntervals => s.todoIntervals ?? DEFAULT_TODO_INTERVALS;

/** Sets both intervals; a value outside its range is refused with its reason, never clamped. */
export function setTodoIntervals(s: BridgeSettings, next: TodoIntervals): BridgeSettings {
  const problems = todoIntervalProblems(next);
  if (problems.length) throw new RangeError(`settings: ${problems.join('; ')}`);
  return {...s, todoIntervals: {backgroundMinutes: next.backgroundMinutes, openSeconds: next.openSeconds}};
}

/** Restore Defaults: no stored intervals, so `DEFAULT_TODO_INTERVALS` applies, and a later default change too. */
export function restoreTodoIntervals(s: BridgeSettings): BridgeSettings {
  const {todoIntervals: _dropped, ...rest} = s;
  return rest;
}

/** The most earlier title-mark sets kept; past it a middle one drops out, never the oldest (#779). */
export const MAX_EARLIER_TITLE_MARKS = 5;

/** The services whose account a pass reads, with no secret part (#433). */
export type AccountProvider = 'todoist' | 'google';
export const ACCOUNT_PROVIDERS: AccountProvider[] = ['todoist', 'google'];

export interface Accounts {
  todoist?: string;
  google?: string;
  /** Each ICS feed's calendar name, by its address as `icsFeeds` keeps it. */
  ics?: Record<string, string>;
}

/** The longest account or calendar name kept; a longer one is cut, never refused. */
export const MAX_ACCOUNT_CHARS = 96;

/**
 * A name as Settings keeps it: one trimmed line; empty is no name. A longer name is cut between
 * characters, never inside one, and ends with «…», so a cut address never reads as another one.
 */
export function accountName(raw: string): string | undefined {
  const line = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (!line) {
    return undefined;
  }
  const chars = Array.from(line);
  return chars.length > MAX_ACCOUNT_CHARS ? `${chars.slice(0, MAX_ACCOUNT_CHARS - 1).join('')}…` : line;
}

export function defaultSettings(): BridgeSettings {
  return {
    schema: 1,
    modules: {todo: false, calendar: false, digest: false},
    providers: {todoist: false, google: false, icloud: false, ics: false, telegram: false},
    sendTabletOnly: {todo: false, calendar: false},
    firstLinked: {},
    icsFeeds: [],
    accounts: {},
  };
}

/** The most ICS feeds Settings keeps; the owner has three (#30). */
export const MAX_ICS_FEEDS = 20;

/** A `webcal:` address is the same feed over HTTPS. */
const WEBCAL = /^webcal:\/\//i;

/** An ICS feed address as Settings keeps it, trimmed, or a refusal naming why. */
export function icsFeedAddress(raw: string): string {
  const url = raw.trim();
  const parsed = parseUrl(url.replace(WEBCAL, 'https://'));
  if (!parsed || parsed.protocol !== 'https:') throw new Error('settings: an ICS feed needs an https: or webcal: address');
  return url;
}

/** Parse stored JSON. Unknown keys are dropped; a wrong schema or shape throws, never defaults silently. */
export function parseSettings(raw: string): BridgeSettings {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== 'object' || value === null) throw new Error('settings: not an object');
  const v = value as {schema?: unknown; modules?: unknown; providers?: unknown; sendTabletOnly?: unknown; firstLinked?: unknown; icsFeeds?: unknown; defaultCalendarId?: unknown; accounts?: unknown};
  if (v.schema !== 1) throw new Error(`settings: unsupported schema ${String(v.schema)}`);
  const out = defaultSettings();
  for (const [key, target] of [['modules', out.modules], ['providers', out.providers]] as const) {
    const part = v[key];
    if (typeof part !== 'object' || part === null) throw new Error(`settings: ${key} missing`);
    for (const k of Object.keys(target)) {
      const flag = (part as Record<string, unknown>)[k];
      if (flag === undefined) continue;
      if (typeof flag !== 'boolean') throw new Error(`settings: ${key}.${k} is not a boolean`);
      (target as Record<string, boolean>)[k] = flag;
    }
  }
  // A file from before #779 holds two switches for a module with one provider: it was on only when
  // both were. The provider stays in the file, equal to its module, so an older build reads the same.
  for (const module of MODULES) {
    const only = singleProvider(module);
    // A file from before the provider existed (Telegram, #42) has no key for it: it follows its module.
    if (only && (v.providers as Record<string, unknown>)[only] === undefined) {
      out.providers[only] = out.modules[module];
    } else if (only) {
      out.modules[module] = out.modules[module] && out.providers[only];
      out.providers[only] = out.modules[module];
    }
  }
  // Both keys came after schema 1 shipped: absent is the safe default, a wrong type throws.
  for (const [key, kind] of [['sendTabletOnly', 'boolean'], ['firstLinked', 'number']] as const) {
    const part = v[key];
    if (part === undefined) continue;
    if (typeof part !== 'object' || part === null) throw new Error(`settings: ${key} is not an object`);
    for (const m of TWO_WAY_MODULES) {
      const value = (part as Record<string, unknown>)[m];
      if (value === undefined) continue;
      if (typeof value !== kind) throw new Error(`settings: ${key}.${m} is not a ${kind}`);
      (out[key] as Record<string, unknown>)[m] = value;
    }
  }
  // Came after schema 1 shipped (#30): absent is no feed; a wrong address throws, never dropped.
  if (v.icsFeeds !== undefined) {
    if (!Array.isArray(v.icsFeeds) || v.icsFeeds.length > MAX_ICS_FEEDS) throw new Error('settings: icsFeeds is not a list of addresses');
    out.icsFeeds = v.icsFeeds.map(f => {
      if (typeof f !== 'string') throw new Error('settings: icsFeeds holds a value that is not an address');
      return icsFeedAddress(f);
    });
  }
  // Came after schema 1 shipped (#29): absent is no default calendar; a wrong type throws.
  if (v.defaultCalendarId !== undefined) {
    if (typeof v.defaultCalendarId !== 'string' || v.defaultCalendarId === '') throw new Error('settings: defaultCalendarId is not a calendar id');
    out.defaultCalendarId = v.defaultCalendarId;
  }
  // Test Mode (#768): absent is off; a wrong type throws. A round's `todoistProject` of #423, the
  // test scope before Test Mode, reads as Test Mode on, so a round left open stays scoped.
  const test = value as {testMode?: unknown; todoistProject?: unknown};
  if (test.testMode !== undefined && typeof test.testMode !== 'boolean') throw new Error('settings: testMode is not a boolean');
  if (test.todoistProject !== undefined && (typeof test.todoistProject !== 'string' || !test.todoistProject.trim())) {
    throw new Error('settings: todoistProject is not a project name');
  }
  if (test.testMode === true || (test.testMode === undefined && test.todoistProject !== undefined)) out.testMode = true;
  if (v.accounts !== undefined) out.accounts = parseAccounts(v.accounts, out.icsFeeds);
  // Came after schema 1 shipped (#681): absent is #680's set; a wrong or ambiguous set throws.
  const titles = value as {titleMarks?: unknown; earlierTitleMarks?: unknown};
  if (titles.titleMarks !== undefined) out.titleMarks = parseTitleMarks(titles.titleMarks, 'titleMarks');
  if (titles.earlierTitleMarks !== undefined) {
    if (!Array.isArray(titles.earlierTitleMarks) || titles.earlierTitleMarks.length > MAX_EARLIER_TITLE_MARKS) {
      throw new Error('settings: earlierTitleMarks is not a list of title marks');
    }
    out.earlierTitleMarks = titles.earlierTitleMarks.map(set => parseTitleMarks(set, 'earlierTitleMarks'));
  }
  // Came after schema 1 shipped (#764): absent is the defaults; a wrong type or range throws.
  const intervals = (value as {todoIntervals?: unknown}).todoIntervals;
  if (intervals !== undefined) {
    const i = intervals as Partial<Record<keyof TodoIntervals, unknown>>;
    if (typeof intervals !== 'object' || intervals === null || typeof i.backgroundMinutes !== 'number' || typeof i.openSeconds !== 'number') {
      throw new Error('settings: todoIntervals is not a pair of intervals');
    }
    const read = {backgroundMinutes: i.backgroundMinutes, openSeconds: i.openSeconds};
    const problems = todoIntervalProblems(read);
    if (problems.length) throw new Error(`settings: ${problems.join('; ')}`);
    out.todoIntervals = read;
  }
  return out;
}

/** One stored set of title marks, every field checked against #680's shape and read back without doubt. */
function parseTitleMarks(raw: unknown, key: string): TitleMarks {
  const fail = (): never => {
    throw new Error(`settings: ${key} is not a set of title marks`);
  };
  const object = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : fail();
  const flag = (value: unknown): boolean => (typeof value === 'boolean' ? value : fail());
  const text = (value: unknown): string => (typeof value === 'string' ? value : fail());
  const count = (value: unknown): number => (typeof value === 'number' ? value : fail());
  const mark = (value: unknown) => {
    const m = object(value);
    return {show: flag(m.show), text: text(m.text)};
  };
  const v = object(raw);
  const priority = object(v.priority);
  const comments = object(v.comments);
  const attachments = object(v.attachments);
  const parent = object(v.parent);
  const time = object(v.time);
  const format = time.format === '24h' || time.format === '12h' ? time.format : fail();
  const marks: TitleMarks = {
    priority: {p1: mark(priority.p1), p2: mark(priority.p2), p3: mark(priority.p3)},
    repeat: mark(v.repeat),
    comments: {...mark(comments), count: flag(comments.count)},
    attachments: {...mark(attachments), count: flag(attachments.count)},
    parent: {show: flag(parent.show), separator: text(parent.separator), min: count(parent.min), max: count(parent.max), cut: text(parent.cut)},
    time: {show: flag(time.show), format},
    labels: mark(v.labels),
  };
  if (titleMarksProblems(marks).length) fail();
  return marks;
}

const sameMarks = (a: TitleMarks, b: TitleMarks): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The marks To-Do titles show now (#681). */
export const titleMarksOf = (s: BridgeSettings): TitleMarks => s.titleMarks ?? DEFAULT_TITLE_MARKS;

/**
 * Sets the title marks (#681); a set `titleMarksProblems` refuses throws. The set they replace joins
 * the earlier ones, so the next pass still reads titles written with it; Restore Defaults is this
 * call with `DEFAULT_TITLE_MARKS`.
 */
export function setTitleMarks(s: BridgeSettings, marks: TitleMarks): BridgeSettings {
  if (titleMarksProblems(marks).length) throw new Error('settings: the title marks cannot be read back');
  const now = titleMarksOf(s);
  if (sameMarks(now, marks)) return s;
  const kept = [now, ...(s.earlierTitleMarks ?? [])].filter(
    (set, i, all) => !sameMarks(set, marks) && all.findIndex(other => sameMarks(other, set)) === i,
  );
  // Past the limit the oldest set stays, as the titles the last pass wrote carry it; the sets
  // between it and the newest were shown only between passes, if at all (#779).
  const earlier = kept.length > MAX_EARLIER_TITLE_MARKS ? [...kept.slice(0, MAX_EARLIER_TITLE_MARKS - 1), kept[kept.length - 1]] : kept;
  return {...s, titleMarks: marks, earlierTitleMarks: earlier};
}

/** Forgets the earlier sets a pass has rewritten every title from (#681); a set added since stays. */
export function forgetEarlierTitleMarks(s: BridgeSettings, rewritten: readonly TitleMarks[]): BridgeSettings {
  const left = (s.earlierTitleMarks ?? []).filter(set => !rewritten.some(done => sameMarks(done, set)));
  const next: BridgeSettings = {...s, earlierTitleMarks: left};
  if (!left.length) delete next.earlierTitleMarks;
  return next;
}

/** Came after schema 1 shipped (#433): absent is no name; a wrong type throws, never dropped. */
function parseAccounts(raw: unknown, feeds: string[]): Accounts {
  const text = (value: unknown, key: string) => {
    if (typeof value !== 'string') throw new Error(`settings: accounts.${key} is not a name`);
    return accountName(value);
  };
  if (typeof raw !== 'object' || raw === null) throw new Error('settings: accounts is not an object');
  const a = raw as Record<string, unknown>;
  const out: Accounts = {};
  for (const p of ACCOUNT_PROVIDERS) {
    const name = a[p] === undefined ? undefined : text(a[p], p);
    if (name) out[p] = name;
  }
  if (a.ics !== undefined) {
    if (typeof a.ics !== 'object' || a.ics === null) throw new Error('settings: accounts.ics is not an object');
    const ics: Record<string, string> = {};
    // A name of a feed no longer in the list is dropped with it.
    for (const [url, value] of Object.entries(a.ics)) {
      const name = text(value, 'ics');
      if (name && feeds.includes(url)) ics[url] = name;
    }
    if (Object.keys(ics).length) out.ics = ics;
  }
  return out;
}

/** Keep or forget the account a service is signed in to (#433); forgetting is a sign-out's. */
export function setAccount(s: BridgeSettings, id: AccountProvider, name: string | undefined): BridgeSettings {
  const {[id]: _old, ...rest} = s.accounts;
  const kept = name === undefined ? undefined : accountName(name);
  return {...s, accounts: kept ? {...rest, [id]: kept} : rest};
}

/** Keep the calendar names read from the ICS feeds (#433), only of feeds still in the list. */
export function setIcsNames(s: BridgeSettings, names: Record<string, string>): BridgeSettings {
  const ics: Record<string, string> = {};
  for (const url of s.icsFeeds) {
    const name = names[url] === undefined ? s.accounts.ics?.[url] : accountName(names[url]);
    if (name) ics[url] = name;
  }
  const {ics: _old, ...rest} = s.accounts;
  return {...s, accounts: Object.keys(ics).length ? {...rest, ics} : rest};
}

export const serializeSettings = (s: BridgeSettings): string => JSON.stringify(s);

/**
 * Turns a module on or off and keeps each provider switch as it was, so turning the module on again
 * brings them back (#565). An off module's providers never run: `activePlan` takes a provider only
 * from a module that is on, and Settings shows its switches disabled.
 */
/**
 * A module with exactly one provider, To-Do and Todoist, has no switch of its own for it (#779):
 * the provider follows the module.
 */
export const singleProvider = (id: ModuleId): ProviderId | undefined =>
  MODULE_PROVIDERS[id].length === 1 ? MODULE_PROVIDERS[id][0] : undefined;

export function setModule(s: BridgeSettings, id: ModuleId, on: boolean): BridgeSettings {
  const only = singleProvider(id);
  return {...s, modules: {...s.modules, [id]: on}, ...(only ? {providers: {...s.providers, [only]: on}} : {})};
}

/** Turns Test Mode on or off (#768); off leaves no key, as before it existed. */
export function setTestMode(s: BridgeSettings, on: boolean): BridgeSettings {
  const next: BridgeSettings = {...s, testMode: true};
  if (!on) delete next.testMode;
  return next;
}

export function setSendTabletOnly(s: BridgeSettings, id: TwoWayModule, on: boolean): BridgeSettings {
  return {...s, sendTabletOnly: {...s.sendTabletOnly, [id]: on}};
}

/** Choose the calendar for events made on the tablet (#29); `undefined` clears the choice. */
export function setDefaultCalendar(s: BridgeSettings, calendarId: string | undefined): BridgeSettings {
  const next: BridgeSettings = {...s, defaultCalendarId: calendarId};
  if (!calendarId) delete next.defaultCalendarId;
  return next;
}

/** Add one ICS feed; the same address twice is kept once, and past `MAX_ICS_FEEDS` it throws. */
export function addIcsFeed(s: BridgeSettings, raw: string): BridgeSettings {
  const url = icsFeedAddress(raw);
  if (s.icsFeeds.includes(url)) return s;
  if (s.icsFeeds.length >= MAX_ICS_FEEDS) throw new Error(`settings: at most ${MAX_ICS_FEEDS} ICS feeds`);
  return {...s, icsFeeds: [...s.icsFeeds, url]};
}

/**
 * A feed's name, in Settings and on its calendar: its place in the list and its host, never the
 * whole address, which can hold a secret path or query (#30).
 */
export function icsFeedName(url: string, index: number): string {
  return `ICS ${index + 1} (${parseUrl(url.replace(WEBCAL, 'https://'))?.host ?? 'feed'})`;
}

/**
 * A feed's row in Settings (#433): its place and the calendar name the feed gave at the last pass,
 * else its host, as `icsFeedName`. The tablet calendar keeps `icsFeedName`, so a renamed feed never
 * moves its events.
 */
export function icsFeedLabel(s: BridgeSettings, url: string, index: number): string {
  const name = s.accounts.ics?.[url];
  return name ? `ICS ${index + 1} (${name})` : icsFeedName(url, index);
}

export function removeIcsFeed(s: BridgeSettings, url: string): BridgeSettings {
  const next = {...s, icsFeeds: s.icsFeeds.filter(f => f !== url)};
  return setIcsNames(next, {});
}

export function setProvider(s: BridgeSettings, id: ProviderId, on: boolean): BridgeSettings {
  const owner = MODULES.find(m => MODULE_PROVIDERS[m].includes(id));
  // Its module's switch sets it (#779), so the two never disagree.
  if (owner && singleProvider(owner) === id && on !== s.modules[owner]) throw new Error(`settings: ${id} follows the ${owner} module`);
  if (on && owner && !s.modules[owner]) throw new Error(`settings: turn on the ${owner} module before ${id}`);
  return {...s, providers: {...s.providers, [id]: on}};
}

/**
 * What the device adapter's probe says per module: its reads matched (`available`) and a test write
 * passed (`canWrite`). Every module writes, so either false disables it (#67).
 */
export type ModuleAvailability = Partial<Record<ModuleId, {available: boolean; canWrite: boolean}>>;

export interface ActivePlan {
  modules: ModuleId[];
  providers: ProviderId[];
  /** Modules the user turned on that the probe turned off, with no write attempted. */
  blocked: ModuleId[];
  /** Whether each two-way module sends the items only the tablet holds (`sendsTabletOnly`). */
  sendTabletOnly: Record<TwoWayModule, boolean>;
}

/**
 * Whether each two-way module sends tablet-only items (owner, 2026-12-09, #768): always outside
 * Test Mode, and as Test Mode's «Send Tablet-Only Items» switches say inside it.
 */
export function sendsTabletOnly(s: BridgeSettings): Record<TwoWayModule, boolean> {
  return s.testMode ? {...s.sendTabletOnly} : {todo: true, calendar: true};
}

/** The modules and providers that may run: opted in AND the device probe passed. */
export function activePlan(s: BridgeSettings, available: ModuleAvailability): ActivePlan {
  const modules: ModuleId[] = [];
  const blocked: ModuleId[] = [];
  for (const m of MODULES) {
    if (!s.modules[m]) continue;
    // A missing probe answer counts as unavailable: never write without proof.
    const proof = available[m];
    (proof?.available === true && proof.canWrite === true ? modules : blocked).push(m);
  }
  const providers = modules.flatMap(m => MODULE_PROVIDERS[m].filter(p => s.providers[p]));
  return {modules, providers, blocked, sendTabletOnly: sendsTabletOnly(s)};
}
