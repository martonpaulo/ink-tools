/**
 * Module orchestration (#28, #29, #44): one sync pass per module that is on and that the device
 * probe proved, with the record Settings and the log show (#88). The plugin binds the device stores,
 * the providers and a clock; this file holds the order and the bookkeeping, so it is tested with
 * fakes and no device.
 *
 * State between passes (the last sync time, the rows the last pull wrote, the task links, the
 * deleted record and the writes not confirmed yet) is returned to the caller, which keeps it on disk
 * per mode (`state.ts`, #765), so a restart goes on where the last pass ended.
 */
import {CalendarEvent, CalendarProvider, CalendarSyncResult, DeviceCalendarStore, TimeWindow, syncCalendar} from './calendar';
import {CalendarWriter, DeviceEdit, DeviceRelinker, applyCreated, changedSince, conflictWarnings, pushCalendarEdits} from './push';
import {ProgressSink, startStep} from './progress';
import {ActivePlan, ModuleId, ProviderId, TwoWayModule} from './settings';
import {BlockedReason, CalendarChoice, ModuleRun, calendarRun, tasksRun} from './status';
import type {Outbox, OutboxEntry} from './outbox';
import {DeletedRows, noDeletedRows, SyncLink} from './state';
import {DeviceTaskStore, ListLink, PULL_ONLY, TabletOnlyPolicy, TaskLink, TaskProvider, syncTasks} from './tasks';

/** One calendar service: Google, iCloud or the ICS feeds. Without a writer it is read-only. */
export interface CalendarSource {
  id: ProviderId;
  provider: CalendarProvider;
  writer?: CalendarWriter;
  /** The calendars the owner turned on; all when absent. */
  calendarIds?: string[];
}

/** The tablet's Calendar with the two-way parts: our rows as edits, and the relink of a new row. */
export interface DeviceCalendarEditor extends DeviceCalendarStore, DeviceRelinker {
  /** Our rows in the window, as `rowToDeviceEdit` reads them. */
  listEdits(window: TimeWindow): Promise<DeviceEdit[]>;
}

export interface CalendarState {
  /** Epoch ms when the last pass ended; absent before the first. */
  lastSync?: number;
  /**
   * Epoch ms when the last pass that read each source ended (#211). A source that failed keeps its
   * older time, so its tablet edits stay newer than it and go out on the next pass where it reads.
   * A source with no time here uses `lastSync`.
   */
  sourceSync?: Partial<Record<ProviderId, number>>;
  /**
   * Our rows as the last pass left them: the push skips an edit that still equals its row. The rows
   * of a source that did not read keep their older version, so its pending edits still differ (#211).
   */
  baseline: CalendarEvent[];
}

export interface CalendarModule {
  sources: CalendarSource[];
  store: DeviceCalendarEditor;
  window: TimeWindow;
  /** Receives events made on the tablet; without it they are reported, never dropped. */
  defaultCalendarId?: string;
  /** The warnings the providers sent to their sink since the last call (#61); emptied by the call. */
  takeWarnings?: () => string[];
  /** Hears each step of the pass and its count, for the progress bar and the timing log (#675). */
  progress?: ProgressSink;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * One calendar pass: push the tablet's edits first, give new rows their service id, then pull, so
 * the pull never overwrites an edit (#29). The first pass after start only pulls: with no last sync
 * time, Bridge's own writes cannot be told from the owner's edits.
 */
export async function runCalendarModule(
  m: CalendarModule,
  state: CalendarState,
  now: () => number,
  policy: TabletOnlyPolicy = PULL_ONLY,
): Promise<{run: ModuleRun; state: CalendarState}> {
  const total: CalendarSyncResult = {created: 0, updated: 0, removed: 0, errors: []};
  const warnings: string[] = [];
  // Tablet-only events the pass left on the tablet: a count for Settings' «Send tablet-only items», never a warning (#411).
  let keptLocal = 0;
  if (m.store.repair) {
    startStep(m.progress, {module: 'calendar', action: 'repair'});
    // A failed repair stops the pass: an old row it could not fix would read as no pulled event, and
    // the pull would add a second row for it (#28).
    try {
      const repaired = await m.store.repair();
      if (repaired) warnings.push(`gave ${repaired} older tablet row(s) the shape the Calendar app shows`);
    } catch (e) {
      total.errors.push(`repair tablet rows: ${message(e)}`);
      return {run: {...calendarRun(now(), total, [...warnings, ...(m.takeWarnings?.() ?? [])]), notRun: true}, state};
    }
  }
  const owner = new Map<string, CalendarSource>();
  const readable: CalendarSource[] = [];
  // The calendars a tablet-made event can go to: those of a source with a writer, that are on (#29).
  const calendars: CalendarChoice[] = [];
  for (const source of m.sources) {
    startStep(m.progress, {module: 'calendar', action: 'read', provider: source.id});
    try {
      const listed = await source.provider.listCalendars();
      for (const c of listed) owner.set(c.calendarId, source);
      if (source.writer) {
        for (const c of listed) {
          if (!source.calendarIds || source.calendarIds.includes(c.calendarId)) calendars.push({calendarId: c.calendarId, name: c.name, provider: source.id});
        }
      }
      readable.push(source);
    } catch (e) {
      total.errors.push(`${source.id}: ${message(e)}`);
    }
  }

  // No source reads: nothing can be sent or pulled. The state stays, so the tablet's edits are still
  // newer than the last sync and go out on the next pass that reads (#88).
  if (!readable.length) {
    return {run: {...calendarRun(now(), total, m.takeWarnings?.() ?? []), notRun: true}, state};
  }

  // Tablet edits that were not sent: the pull leaves their rows alone and their source keeps its
  // mark, so they are still pending on the next pass (#216).
  const held: CalendarEvent[] = [];
  const stalled = new Set<ProviderId>();
  if (state.lastSync !== undefined) {
    let all: DeviceEdit[];
    try {
      all = await m.store.listEdits(m.window);
    } catch (e) {
      // Unread edits cannot be sent, and a pull would write the source's version over them: the pass
      // stops and the state stays, as when no source reads (#88, #216).
      total.errors.push(`reading the tablet's edits: ${message(e)}`);
      return {run: {...calendarRun(now(), total, [...warnings, ...(m.takeWarnings?.() ?? [])]), notRun: true}, state};
    }
    const target = (e: DeviceEdit) => owner.get(e.event.eventId ? e.event.calendarId : (m.defaultCalendarId ?? ''));
    for (const source of readable) {
      const mine = changedSince(all, state.sourceSync?.[source.id] ?? state.lastSync).filter(e => target(e) === source);
      if (!mine.length) continue;
      if (!source.writer) {
        warnings.push(`${source.id} is read-only: ${mine.length} edit(s) on the tablet were replaced by the source's version`);
        continue;
      }
      const sent = startStep(m.progress, {module: 'calendar', action: 'send', provider: source.id}, mine.length);
      const remote: CalendarEvent[] = [];
      for (const calendarId of new Set(mine.filter(e => e.event.eventId).map(e => e.event.calendarId))) {
        try {
          remote.push(...(await source.provider.listEvents(calendarId, m.window)));
        } catch (e) {
          total.errors.push(`${source.id} ${calendarId}: ${message(e)}`);
        }
      }
      const defaultHere = m.defaultCalendarId && owner.get(m.defaultCalendarId) === source ? m.defaultCalendarId : undefined;
      const pushed = await pushCalendarEdits(mine, state.baseline, source.writer, defaultHere, remote, policy, sent);
      keptLocal += pushed.keptLocal;
      total.created += pushed.created.length;
      total.updated += pushed.updated;
      total.removed += pushed.deleted;
      total.errors.push(...pushed.errors, ...(await applyCreated(pushed, m.store)));
      if (pushed.failed.length) {
        held.push(...pushed.failed);
        stalled.add(source.id);
      }
      warnings.push(...conflictWarnings(pushed.conflicts));
    }
    const lost = changedSince(all, state.lastSync).filter(e => !target(e));
    if (lost.length) {
      total.errors.push(readable.length < m.sources.length
        ? `${lost.length} tablet edit(s) were not sent: their source did not read or is not on; an edit for a source that did not read is sent on the next pass where it reads`
        : `${lost.length} tablet edit(s) belong to no source that is on, so they were not sent`);
    }
  }

  const isHeld = (e: CalendarEvent) => held.some(h => h.calendarId === e.calendarId && h.eventId === e.eventId);
  for (const source of readable) {
    try {
      const step = (action: 'read' | 'write', total: number) => startStep(m.progress, {module: 'calendar', action, provider: source.id}, total);
      const pulled = await syncCalendar(source.provider, m.store, m.window, source.calendarIds, isHeld, step);
      total.created += pulled.created;
      total.updated += pulled.updated;
      total.removed += pulled.removed;
      total.errors.push(...pulled.errors.map(e => `${source.id} ${e}`));
    } catch (e) {
      total.errors.push(`${source.id}: ${message(e)}`);
    }
  }
  warnings.push(...(m.takeWarnings?.() ?? []));

  // A row of a calendar no source read this pass, or whose push failed, keeps its last baseline: on
  // the tablet it holds an edit not sent yet, which must not become the version the next push
  // compares with (#211, #216).
  let baseline = state.baseline;
  try {
    const read = (e: CalendarEvent) => owner.has(e.calendarId) && !isHeld(e);
    baseline = [...(await m.store.listOurs(m.window)).filter(read), ...state.baseline.filter(e => !read(e))];
  } catch (e) {
    total.errors.push(`reading the tablet's rows after the sync: ${message(e)}`);
  }
  const at = now();
  const sourceSync = {...state.sourceSync};
  for (const source of readable) sourceSync[source.id] = stalled.has(source.id) ? (state.sourceSync?.[source.id] ?? state.lastSync) : at;
  return {run: {...calendarRun(at, total, warnings), keptLocal, calendars}, state: {lastSync: at, sourceSync, baseline}};
}

export interface TodoModule {
  provider: TaskProvider;
  store: DeviceTaskStore;
  /** Hears each step of the pass and its count, as the calendar's does (#675). */
  progress?: ProgressSink;
  /** The provider's writes not confirmed yet (#765); its confirmed creates leave once their links are kept. */
  outbox?: Outbox;
}

/**
 * One to-do pass (#44): the two-way sync, its task and list links and its deleted record kept for
 * the next pass (#680, #765). The creates the outbox confirmed are in the links now, so they leave it.
 */
export async function runTodoModule(
  m: TodoModule,
  links: TaskLink[],
  now: () => number,
  policy: TabletOnlyPolicy = PULL_ONLY,
  listLinks: ListLink[] = [],
  deleted: DeletedRows = noDeletedRows(),
): Promise<{run: ModuleRun; links: TaskLink[]; listLinks: ListLink[]; deleted: DeletedRows}> {
  // Every entry kept before the pass went to `replay`, which linked each confirmed create, or to
  // `createList`, which reused its project (#812); a create confirmed during the pass leaves once its
  // task or list link is in the result. Any other waits for the next pass.
  const before = new Set(m.outbox?.entries().map(e => e.uuid));
  const result = await syncTasks(m.provider, m.store, links, policy, listLinks, m.progress, deleted);
  const linked = new Set([...result.links, ...result.listLinks].map(l => l.remoteId));
  m.outbox?.clearConfirmed(e => before.has(e.uuid) || (e.remoteId !== undefined && linked.has(e.remoteId)));
  return {run: tasksRun(now(), result), links: result.links, listLinks: result.listLinks, deleted: result.deleted};
}

/**
 * The Digest's two-way sync with Telegram «Saved Messages» (#42), bound by the plugin: sync-core
 * holds no Telegram code, only the run's counts. `receive` writes every message new or edited since
 * the last pass into the Digest and answers what it wrote; each refused entry is in `failed`.
 */
export interface DigestModule {
  receive(): Promise<{inserted: number; updated: number; failed: Array<{sourceId: string; reason: string}>}>;
}

export interface BridgeModules {
  calendar?: CalendarModule;
  todo?: TodoModule;
  digest?: DigestModule;
}

export interface BridgeState {
  calendar: CalendarState;
  links: TaskLink[];
  /** The to-do list pairs (#680). */
  listLinks?: ListLink[];
  /**
   * Epoch ms of each module's first pass in this state's life: only tablet items changed after it
   * are sent. It is kept with the links (#765): a state with no file starts with none, so its first
   * pass only pulls, never sending again what an earlier build sent and lost the link of.
   */
  firstLinked: Partial<Record<TwoWayModule, number>>;
  /** The To-Do rows deleted on either side, never revived (#765). */
  deleted?: DeletedRows;
  /** The To-Do writes not confirmed yet, kept before they are sent (#765). */
  outbox?: OutboxEntry[];
  /** The Digest's links, in the same file as every module's (#765); the Digest has no sync yet (#42). */
  digest?: {links: SyncLink[]};
}

/**
 * One pass over every module `activePlan` allows, each with only the sources that are on. A module
 * that throws gets a run with its error and keeps its state, so one failure never stops the other
 * module and is never shown as a clean run. A module that is allowed but not bound (no sign-in yet)
 * gets a run marked `notRun` whose one error is its `BlockedReason` code, which the plugin words.
 */
export async function runBridgeSync(
  plan: ActivePlan,
  modules: BridgeModules,
  state: BridgeState,
  now: () => number,
): Promise<{runs: Partial<Record<ModuleId, ModuleRun>>; state: BridgeState}> {
  const runs: Partial<Record<ModuleId, ModuleRun>> = {};
  const next: BridgeState = {...state, firstLinked: {...state.firstLinked}};
  const policy = (id: TwoWayModule): TabletOnlyPolicy => ({firstLinked: state.firstLinked[id], sendTabletOnly: plan.sendTabletOnly[id]});
  const failed = (module: ModuleId, error: string): ModuleRun => ({module, at: now(), counts: {added: 0, changed: 0, removed: 0}, errors: [error], warnings: []});
  const notRun = (module: ModuleId, reason: BlockedReason): ModuleRun => ({...failed(module, reason), notRun: true});
  for (const id of plan.modules) {
    try {
      if (id === 'calendar') {
        const cal = modules.calendar;
        if (!cal) { runs.calendar = notRun('calendar', 'calendar-signed-out'); continue; }
        const sources = cal.sources.filter(s => plan.providers.includes(s.id));
        if (!sources.length) { runs.calendar = notRun('calendar', 'calendar-none-on'); continue; }
        const done = await runCalendarModule({...cal, sources}, state.calendar, now, policy('calendar'));
        runs.calendar = done.run;
        next.calendar = done.state;
        if (!done.run.notRun) next.firstLinked.calendar ??= done.run.at;
      } else if (id === 'todo') {
        const todo = modules.todo;
        if (!todo) { runs.todo = notRun('todo', 'todoist-signed-out'); continue; }
        const done = await runTodoModule(todo, state.links, now, policy('todo'), state.listLinks, state.deleted);
        runs.todo = done.run;
        next.links = done.links;
        next.listLinks = done.listLinks;
        next.deleted = done.deleted;
        next.firstLinked.todo ??= done.run.at;
      } else if (id === 'digest') {
        const digest = modules.digest;
        if (!digest) { runs.digest = notRun('digest', 'telegram-signed-out'); continue; }
        const done = await digest.receive();
        runs.digest = {
          module: 'digest',
          at: now(),
          counts: {added: done.inserted, changed: done.updated, removed: 0},
          errors: done.failed.map(f => `${f.sourceId}: ${f.reason}`),
          warnings: [],
        };
      }
    } catch (e) {
      runs[id] = failed(id, message(e));
    }
  }
  return {runs, state: next};
}
