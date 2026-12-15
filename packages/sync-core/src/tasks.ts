/** Provider-agnostic two-way task sync. Pure apart from the injected provider and device store. */
import {conflictLine, mergeFields, MergeField, mergeValue, Side} from './merge';
import {ProgressSink, startStep} from './progress';
import {DeletedRows, noDeletedRows, SyncLink} from './state';
import {codePoints, cutText, listPath, readListPath, restoreLinks} from './titles';

/** What the sync compares and copies. Anything else (priority, labels) is left to each side. */
export interface TaskContent {
  title: string;
  detail: string;
  /** Due time in epoch milliseconds, or null. */
  due: number | null;
  completed: boolean;
}

/**
 * The service's list a task belongs to (a Todoist project), so the tablet files it in a To-Do list of
 * the same name (#212). `inbox` marks the service's own unfiled list.
 */
export interface TaskList {
  name: string;
  inbox: boolean;
}

/** The tablet list a service list files into: its name, or null for the Inbox or no list (#212). */
export function listNameOf(list: TaskList | undefined): string | null {
  return !list || list.inbox || !list.name.trim() ? null : list.name.trim();
}

/** A service list as the list sync reads it (#680); `name` is the path the tablet shows. */
export interface RemoteList extends TaskList {
  remoteId: string;
  /** The list's own name on the service, without its parent's. */
  own: string;
  /** The parent list's own name, for a list inside another one; the tablet name shows it first. */
  parent?: string;
}

/** A tablet To-Do list (#680). */
export interface DeviceList {
  localId: string;
  name: string;
  deleted: boolean;
  /** Epoch ms of its last change on the tablet; 0 when the row does not say. */
  modified: number;
}

/** One synced pair of lists; `name` is the tablet name both sides showed after the last pass. */
export interface ListLink {
  remoteId: string;
  localId: string;
  name: string;
}

export interface RemoteTask extends TaskContent {
  remoteId: string;
  /** Absent when the service does not say; the tablet then files it as an Inbox task. */
  list?: TaskList;
  /** Epoch ms of the last change on the service; 0 when the service does not say. */
  modified: number;
}

export interface DeviceTask extends TaskContent {
  localId: string;
  /** Epoch ms of the last change on the tablet. */
  modified: number;
  /** The tablet's soft-delete flag. A deleted task is propagated, never re-created. */
  deleted: boolean;
  /** The name of the tablet list it is in, null for none; absent when the store does not read it. */
  list?: string | null;
}

/** The seam to a task service. Todoist is one implementation; another service replaces it. */
export interface TaskProvider {
  /** Every open task. Completed tasks are fetched one by one with `get`. */
  list(): Promise<RemoteTask[]>;
  /** One task by id, completed or not; null when it no longer exists. */
  get(remoteId: string): Promise<RemoteTask | null>;
  /**
   * The completed tasks among the ids, in a bounded number of requests, for Verify Sync (#813):
   * `unread` holds the ids it read neither way, which are not known to be gone. An id it read as
   * gone is in neither list.
   */
  doneAmong?(remoteIds: string[], now: number): Promise<{tasks: RemoteTask[]; unread: string[]}>;
  /**
   * A new task, in the list `listId` when given, in one request: a task never lands in the Inbox on
   * its way to its list (#676). A list that holds the most tasks the service allows throws `ListFull`.
   */
  create(content: TaskContent, listId?: string, origin?: TaskOrigin): Promise<RemoteTask>;
  /**
   * Writes the content; null when the task no longer exists on the service. A service may still
   * list a task it already answers 404 for: Todoist did for about 20 minutes after its project was
   * deleted (device round 6, #370).
   */
  update(remoteId: string, content: TaskContent): Promise<RemoteTask | null>;
  remove(remoteId: string): Promise<void>;
  /** Every list, the Inbox included (#680). The list operations come as a set: all or none. */
  lists?(): Promise<RemoteList[]>;
  /** A new top-level list. */
  createList?(name: string): Promise<RemoteList>;
  /** Renames the list's own name. */
  renameList?(remoteId: string, name: string): Promise<void>;
  /** Archives the list, never deletes it: a list removed on the tablet keeps its tasks on the service. */
  archiveList?(remoteId: string): Promise<void>;
  /** Moves the task into the list. */
  move?(remoteId: string, listId: string): Promise<void>;
  /**
   * Sends again the writes an earlier pass could not confirm, each with its same id, so the service
   * applies it once (#765), and answers the creates confirmed since whose links were not kept. A
   * write the service cannot take now throws: the pass stops before it sends anything new.
   */
  replay?(): Promise<Replayed>;
}

/** The tablet row a create comes from, kept with the write so a lost answer still links it (#765). */
export interface TaskOrigin {
  localId: string;
}

/** What `replay` answers (#765). */
export interface Replayed {
  /** The confirmed creates whose links a pass must keep. */
  created: SyncLink[];
  /** Each write the service refused for good, which left the queue. */
  refused: string[];
}

/** The seam to the tablet's To-Do (sn-adapter implements it over the content provider). */
/** What a store's `repair` answers (#212). */
export interface TaskRepair {
  /** The new local id of each given link whose tablet row now reads as another id. */
  moved: Record<string, string>;
  /** Unlinked service tasks whose tablet row the store found by its own marks on the row. */
  found: {remoteId: string; localId: string}[];
}

export interface DeviceTaskStore {
  list(): Promise<DeviceTask[]>;
  /**
   * `list` is the service list the task comes from; the store files it there (#212). `remoteId` is
   * the service task's id, which the store may mark on the row so `repair` finds it again.
   */
  create(content: TaskContent, list?: TaskList, remoteId?: string): Promise<DeviceTask>;
  /**
   * Bring the rows this tool wrote to the shape the tablet app shows, and find the service task
   * behind each of them, before the pass reads the tablet (#212). The links live in memory, so a
   * pass after a restart starts with none: without this, every pulled task would be pulled again.
   */
  repair?(remotes: RemoteTask[], links: TaskLink[]): Promise<TaskRepair>;
  update(localId: string, content: TaskContent): Promise<DeviceTask>;
  /** Soft delete. */
  remove(localId: string): Promise<void>;
  /**
   * Removes every task of `localIds` from one read of the table, never one read per task (#685), and
   * calls `removed` once per task, with its error when it failed.
   */
  removeAll?(localIds: string[], removed: (localId: string, error?: Error) => void): Promise<void>;
  /** Every tablet list (#680). The list operations come as a set: all or none. */
  lists?(): Promise<DeviceList[]>;
  createList?(name: string): Promise<DeviceList>;
  renameList?(localId: string, name: string): Promise<void>;
  /**
   * Removes the list from the tablet, and files every task of it that is not deleted, completed ones
   * too, as no list's, so no task names a removed list (#676).
   */
  removeList?(localId: string): Promise<void>;
  /** Moves the task into the list of that name, or out of every list for null. */
  move?(localId: string, list: string | null): Promise<void>;
  /**
   * True when this tool created the task from the service, read from the row itself, so the proof
   * survives a restart, when the links in memory are gone (#423). Absent, only a link proves it.
   */
  fromService?(task: DeviceTask): boolean;
  /**
   * The service task, among `known` ids, the row was pulled from, read from the row itself; null when
   * it names none (#676). With it a pass relinks the row with no repair, as a device round's store has
   * none, so a restart or an update that loses the links never sends the row again.
   */
  serviceIdOf?(task: DeviceTask, known: ReadonlyMap<string, unknown>): string | null;
  /** The longest text the tablet keeps, as its device facts say (#676); absent, no limit. */
  limits?: TabletLimits;
  /**
   * True when `list` reads every row of the table, so a linked row missing from a read was purged on
   * the tablet, a delete (#676). Absent, as for a read limited to some lists, a missing row is an
   * error and removes nothing.
   */
  readsWholeTable?: boolean;
}

/**
 * The longest text the tablet's To-Do sync uploads, in Unicode code points: a longer one stops the
 * whole native sync (#676). The store reads both from the device facts.
 */
export interface TabletLimits {
  detail: number;
  listName: number;
}

/** One synced pair. `fingerprint` is the content both sides held after the last sync. */
export interface TaskLink extends SyncLink {
  /** `service` when Bridge created the tablet task from the service; only those are removed at cleanup (#89). */
  origin?: 'service';
  /** The tablet list name both sides had at the last pass, null for none; absent in a link made before #680. */
  list?: string | null;
  /** True once a read of the whole table held the row, so its absence later is a purge (#676). */
  seen?: boolean;
}

/**
 * Why a service refused a call, when the person can act on it (#676): a full list, or a sign-in the
 * service no longer accepts, which only connecting again fixes (#933).
 */
export type RefusalReason = 'listFull' | 'signedOut';

/** A service list holds the most tasks the service allows: nothing was written (#676). */
export class ListFull extends Error {
  readonly reason: RefusalReason = 'listFull';
}

/** The reason of a refusal the person can act on, read from a thrown error; undefined for any other. */
export const refusalOf = (error: unknown): RefusalReason | undefined => {
  const reason = (error as {reason?: unknown} | null)?.reason;
  return reason === 'listFull' || reason === 'signedOut' ? reason : undefined;
};

/** The note page a tablet task was made from, by its lasso (#680). */
export interface NoteLink {
  /** The note's file name, without `.note`. */
  note: string;
  /** Counted from 1. */
  page: number;
}

const NOTE_LINE_START = 'Linked to Supernote › ';
const isNoteLine = (line: string) => line.startsWith(NOTE_LINE_START);

/** The last detail line a linked task carries on the service: `Linked to Supernote › <note> › Page <n>` (#680). */
export const noteLine = (link: NoteLink): string => `${NOTE_LINE_START}${link.note} › Page ${link.page}`;

/**
 * The detail without its note link lines, wherever they stand (#680): text added below the line on
 * the service must not keep it on the tablet, where the next read would add it a second time.
 */
export function withoutNoteLine(detail: string): string {
  return detail
    .split('\n')
    .filter(line => !isNoteLine(line))
    .join('\n');
}

/**
 * The detail as a tablet that keeps at most `max` code points holds it (#676): a service detail
 * whose own text fits is kept as it is; a longer one is cut with `cutText`, and its note link lines,
 * which the tablet keeps in the row's link and never in its detail, follow uncounted.
 */
export function tabletDetail(detail: string, max: number): string {
  const own = withoutNoteLine(detail);
  if (codePoints(own) <= max) return detail;
  return [cutText(own, max, undefined, codePoints), ...detail.split('\n').filter(isNoteLine)].join('\n');
}

/** A list name as the tablet keeps it (#676). */
const tabletListText = (name: string, limits: TabletLimits | undefined) => (limits ? cutText(name, limits.listName, undefined, codePoints) : name);

/**
 * The provider as the tablet sees it (#676): every detail and list name it answers cut to the
 * tablet's limits, and a detail sent back as its own cut form sent as the service's whole detail, so
 * the cut never reaches the service. Any other detail replaces the service's, as an edited cut title
 * replaces the service's name (`sameName`).
 */
export function tabletProvider(provider: TaskProvider, limits: TabletLimits | undefined): TaskProvider {
  if (!limits) return provider;
  const whole = new Map<string, string>();
  const list = (l: TaskList): TaskList => ({...l, name: tabletListText(l.name, limits)});
  const task = (t: RemoteTask): RemoteTask => {
    whole.set(t.remoteId, t.detail);
    return {...t, detail: tabletDetail(t.detail, limits.detail), ...(t.list ? {list: list(t.list)} : {})};
  };
  const {lists, createList, doneAmong} = provider;
  return {
    ...provider,
    list: async () => (await provider.list()).map(task),
    get: async remoteId => {
      const t = await provider.get(remoteId);
      return t && task(t);
    },
    ...(doneAmong ? {doneAmong: async (ids: string[], now: number) => {
      const {tasks, unread} = await doneAmong.call(provider, ids, now);
      return {tasks: tasks.map(task), unread};
    }} : {}),
    create: async (c, listId, origin) => task(await provider.create(c, listId, origin)),
    update: async (remoteId, c) => {
      const was = whole.get(remoteId);
      const detail = was !== undefined && c.detail === tabletDetail(was, limits.detail) ? was : c.detail;
      const t = await provider.update(remoteId, {...c, detail});
      return t && task(t);
    },
    ...(lists ? {lists: async () => (await lists.call(provider)).map(l => ({...l, name: tabletListText(l.name, limits)}))} : {}),
    ...(createList ? {createList: async (name: string) => {
      const l = await createList.call(provider, name);
      return {...l, name: tabletListText(l.name, limits)};
    }} : {}),
  };
}

/**
 * The detail as the sync compares it (#680): the tablet's own detail, then the link's line when the
 * task links to a note page, so the service gets the line with the link and loses it with the link.
 */
export function withNoteLine(detail: string, link: NoteLink | null): string {
  const own = withoutNoteLine(detail);
  if (!link) return own;
  return own ? `${own}\n${noteLine(link)}` : noteLine(link);
}

/** The fields the sync compares, in the order a link's fingerprint keeps them. */
const TASK_KEYS = ['title', 'detail', 'due', 'completed'] as const;

export function content(t: TaskContent): TaskContent {
  return {title: t.title, detail: t.detail, due: t.due, completed: t.completed};
}

export function fingerprint(t: TaskContent): string {
  return JSON.stringify(TASK_KEYS.map(key => t[key]));
}

/**
 * The content both sides held at the last pass, read from the link's fingerprint, so a link stored
 * before the field merge keeps working (#680). An unreadable one is undefined: no field is known, so
 * every field counts as changed on both sides and the newer change wins, the rule before the merge.
 */
function baseContent(fp: string): TaskContent | undefined {
  try {
    const parsed: unknown = JSON.parse(fp);
    if (Array.isArray(parsed) && parsed.length === TASK_KEYS.length) {
      return Object.fromEntries(TASK_KEYS.map((key, i) => [key, parsed[i]])) as unknown as TaskContent;
    }
  } catch {
    // an older form: no field known
  }
  return undefined;
}

/** The To-Do fields the merge takes one by one (#769), each as the log shows it. */
const TASK_FIELDS: readonly MergeField<TaskContent>[] = [
  {name: 'title', keys: ['title'], show: t => JSON.stringify(t.title)},
  {name: 'notes', keys: ['detail'], show: t => JSON.stringify(t.detail)},
  {name: 'date', keys: ['due'], show: t => (t.due === null ? 'no date' : new Date(t.due).toISOString())},
  {name: 'done state', keys: ['completed'], show: t => (t.completed ? 'done' : 'not done')},
];

/** How a To-Do conflict names each side. */
const TASK_SIDES: Record<Side, string> = {local: "the tablet's", remote: "the service's"};

/** The list as the log shows it. */
const showList = (list: string | null) => (list === null ? 'no list' : JSON.stringify(list));

/** True when the tablet changed the task later than the service; a tie is the service's (#680). */
const tabletNewer = (device: DeviceTask, remote: RemoteTask) => device.modified > remote.modified;

/**
 * Which tablet-only items a pass may send to the account (owner assumption, see docs/decisions.md):
 * none on the module's first pass, only those changed after the first link (`firstLinked`), or all
 * when the module's «Send tablet-only items» switch is on. shortcut: the tablet keeps no creation
 * time, so «created after the first link» is read as «changed after it»; switch to a creation time
 * if the provider ever exposes one.
 */
export interface TabletOnlyPolicy {
  /** Epoch ms of the module's first pass; absent before it, so the first pass only pulls. */
  firstLinked?: number;
  sendTabletOnly: boolean;
}

export const PULL_ONLY: TabletOnlyPolicy = {sendTabletOnly: false};

export function maySend(modified: number | undefined, policy: TabletOnlyPolicy): boolean {
  if (policy.sendTabletOnly) return true;
  return policy.firstLinked !== undefined && modified !== undefined && modified > policy.firstLinked;
}

/** One list change of a pass, counted apart from the tasks (#857). */
export interface ListChange {
  change: 'added' | 'renamed' | 'removed' | 'archived';
  /** The tablet name the list had before this pass, or the new one of an added list. */
  name: string;
  /** For a removed list, the tasks it left on the tablet with no list. */
  tasks?: number;
}

export interface SyncResult {
  links: TaskLink[];
  /** Tablet-only tasks the policy kept on the tablet this pass. */
  keptLocal: number;
  counts: {createdLocal: number; createdRemote: number; updatedLocal: number; updatedRemote: number; removedLocal: number; removedRemote: number};
  /** Per-task failures; one bad task never stops the others. */
  errors: string[];
  /** A task changed on both sides: which version was kept and the losing one's title (#87). */
  warnings: string[];
  /** The lists this pass added, renamed, removed or archived, on either side (#857). */
  lists: ListChange[];
  /** The list pairs for the next pass (#680); the given ones when the sides cannot sync lists. */
  listLinks: ListLink[];
  /** The rows deleted on either side that the next pass must not revive (#765). */
  deleted: DeletedRows;
}

/**
 * Run one sync pass. Rules:
 * - a service task missing on the tablet is created there; a tablet task missing on the service is
 *   created there only when `policy` allows it (`maySend`), so a first pass never floods the account;
 * - a linked task is merged field by field (`merge.ts`), its list too: each field from the side that
 *   changed it; the same field changed on both sides takes the later `modified`, a tie the
 *   service's, and the warning keeps the older value (#680, #769);
 * - deleted (soft-delete flag on the tablet, gone on the service) removes it from the other, even
 *   when the other side changed it, with a warning naming the task (#680); a tablet row absent from
 *   the list is a delete only when the store reads the whole table and an earlier read held the row,
 *   as the tablet purges a deleted row after its own sync (#676); otherwise it is an error and
 *   removes nothing;
 * - the tablet sees the service through its limits (`tabletProvider`, #676);
 * - the writes an earlier pass left unconfirmed go first (`replay`), and a row deleted on one side
 *   is never imported or sent again while the other side still lists it (`deleted`, #765).
 */
export async function syncTasks(
  service: TaskProvider,
  store: DeviceTaskStore,
  given: TaskLink[],
  policy: TabletOnlyPolicy = PULL_ONLY,
  givenLists: ListLink[] = [],
  progress?: ProgressSink,
  givenDeleted: DeletedRows = noDeletedRows(),
): Promise<SyncResult> {
  // Each step starts with its total, so Account Sync shows «Sending to Todoist, 3 of 40» (#675).
  // A step with nothing to do is not shown.
  const step = (action: 'repair' | 'read' | 'send' | 'write', total?: number, provider: 'todoist' | null = 'todoist') =>
    total === 0 ? () => {} : startStep(progress, {module: 'todo', action, ...(provider ? {provider} : {})}, total);
  const provider = tabletProvider(service, store.limits);
  let previous = given;
  const result: SyncResult = {
    links: [],
    keptLocal: 0,
    counts: {createdLocal: 0, createdRemote: 0, updatedLocal: 0, updatedRemote: 0, removedLocal: 0, removedRemote: 0},
    errors: [],
    warnings: [],
    lists: [],
    listLinks: givenLists,
    deleted: {remote: [...givenDeleted.remote], local: [...givenDeleted.local]},
  };
  // The writes an earlier pass sent without an answer go first, with their same ids: a failure
  // stops the pass before anything new is sent, and a create they confirm is linked (#765).
  if (provider.replay) {
    let replayed: Replayed;
    try {
      replayed = await provider.replay();
    } catch (e) {
      throw new Error(`send the unconfirmed writes again: ${(e as Error).message}`);
    }
    result.errors.push(...replayed.refused);
    const known = new Set(previous.flatMap(l => [l.remoteId, l.localId]));
    for (const c of replayed.created) {
      if (known.has(c.remoteId) || known.has(c.localId)) continue;
      known.add(c.remoteId).add(c.localId);
      previous = [...previous, {remoteId: c.remoteId, localId: c.localId, fingerprint: c.fingerprint}];
    }
  }
  const deletedRemote = new Set(result.deleted.remote);
  const deletedLocal = new Set(result.deleted.local);
  // Lists first, so a renamed list has its new name on both sides before the tasks compare theirs.
  step('read');
  const lists = await syncLists(provider, store, givenLists, policy, result);
  const remoteList = await provider.list();
  const remotes = new Map(remoteList.map(t => [t.remoteId, t]));
  let found: TaskRepair['found'] = [];
  if (store.repair) {
    // A failed repair stops the pass: going on would pull again every task it had to find (#212).
    let repaired: TaskRepair;
    step('repair', undefined, null);
    try {
      repaired = await store.repair(remoteList, previous);
    } catch (e) {
      throw new Error(`repair tablet rows: ${(e as Error).message}`);
    }
    previous = previous.map(l => (repaired.moved[l.localId] ? {...l, localId: repaired.moved[l.localId]} : l));
    found = repaired.found;
  }
  // Two rows may share one id, such as a deleted copy beside the task pulled again after
  // «Remove what Account Sync wrote»: the live one stands for the task, so a deleted copy is never
  // read as the person's delete and sent to the service (#423).
  const devices = new Map<string, DeviceTask>();
  step('read', undefined, null);
  for (const t of await store.list()) {
    const seen = devices.get(t.localId);
    if (!seen || (seen.deleted && !t.deleted)) devices.set(t.localId, t);
  }
  // A found pair starts from the tablet's content: a service change since then is copied to the
  // tablet, and nothing is sent to the service for a task it already holds.
  const taken = new Set([...previous.map(l => l.remoteId), ...previous.map(l => l.localId)]);
  // A row whose own id names its open service task is that task's, with or without a repair (#676).
  if (store.serviceIdOf) {
    for (const d of devices.values()) {
      const remoteId = d.deleted || taken.has(d.localId) ? null : store.serviceIdOf(d, remotes);
      if (remoteId) found = [...found, {remoteId, localId: d.localId}];
    }
  }
  for (const f of found) {
    const d = devices.get(f.localId);
    if (!d || taken.has(f.remoteId) || taken.has(f.localId) || deletedRemote.has(f.remoteId)) continue;
    taken.add(f.remoteId).add(f.localId);
    previous = [...previous, {remoteId: f.remoteId, localId: f.localId, fingerprint: fingerprint(d), origin: 'service'}];
  }
  // A link whose row this whole-table read holds can later read its absence as a purge (#676).
  if (store.readsWholeTable) previous = previous.map(l => (devices.has(l.localId) && !l.seen ? {...l, seen: true} : l));
  const linkedRemote = new Set(previous.map(l => l.remoteId));
  const linkedLocal = new Set(previous.map(l => l.localId));

  const unread = unreadWhole(store, previous, devices);
  if (unread) result.warnings.push(`The tablet's To-Do read missed ${unread} synced tasks, so nothing was removed on the service. Delete them there too if you deleted them on the tablet.`);

  // Each linked pair is compared and its change sent either way; the step counts the pairs.
  const compared = step('send', previous.length);
  for (const link of previous) {
    if (unread && link.seen === true && !devices.has(link.localId)) {
      result.links.push(link); // kept as it is: a failed read is no purge (#807)
      compared();
      continue;
    }
    try {
      const next = await syncLinked(provider, store, link, remotes, devices, result, lists, Boolean(store.readsWholeTable));
      if (next) result.links.push(next);
    } catch (e) {
      result.links.push(link); // keep the pair so the next pass retries it
      result.errors.push(`${link.remoteId}/${link.localId}: ${(e as Error).message}`);
    }
    compared();
  }

  // A finished task is not worth importing, nor one this sync deleted, which the service may list a
  // while after its delete (#370, #765).
  const imports = [...remotes.values()].filter(r => !linkedRemote.has(r.remoteId) && !r.completed && !deletedRemote.has(r.remoteId));
  const wrote = step('write', imports.length);
  for (const r of imports) {
    try {
      const d = await store.create(content(r), r.list, r.remoteId);
      result.counts.createdLocal++;
      result.links.push({remoteId: r.remoteId, localId: d.localId, fingerprint: fingerprint(r), origin: 'service', ...(lists ? {list: listNameOf(r.list)} : {})});
    } catch (e) {
      result.errors.push(`create on device ${r.remoteId}: ${(e as Error).message}`);
    }
    wrote();
  }
  // A row this tool pulled from the service is never a tablet-only task, even unlinked: sending it
  // would make a second copy on the service (#676).
  const fresh = [...devices.values()].filter(
    d => !linkedLocal.has(d.localId) && !d.deleted && !d.completed && !store.fromService?.(d) && !deletedLocal.has(d.localId),
  );
  // A task made in a tablet list goes to that list's project, the Inbox for none (#680); one whose
  // list is not on the service yet waits for it, never in the Inbox (#676).
  const targetOf = (d: DeviceTask) => (lists && d.list ? lists.byName.get(d.list) : undefined);
  const sends = fresh.filter(d => maySend(d.modified, policy) && !(lists && d.list && !targetOf(d)));
  result.keptLocal += fresh.length - sends.length;
  const sent = step('send', sends.length);
  for (const d of sends) {
    try {
      const target = targetOf(d);
      const r = await provider.create(content(d), target, {localId: d.localId});
      result.counts.createdRemote++;
      result.links.push({remoteId: r.remoteId, localId: d.localId, fingerprint: fingerprint(d), ...(lists ? {list: target ? d.list : null} : {})});
    } catch (e) {
      result.errors.push(`create on service ${d.localId}: ${(e as Error).message}`);
    }
    sent();
  }
  countUnfiled(lists, previous, result);
  // An id leaves the record once its side no longer lists it: the delete has taken there.
  result.deleted = {
    remote: [...new Set(result.deleted.remote)].filter(id => remotes.has(id)),
    local: [...new Set(result.deleted.local)].filter(id => devices.has(id)),
  };
  return result;
}

/**
 * Of the tasks a removed list held, those still on the tablet with no list: a linked one whose link
 * the pass dropped is gone, and one the service moved has its new list (#857).
 */
function countUnfiled(lists: ListSync | null, previous: TaskLink[], result: SyncResult): void {
  const linked = new Set(previous.map(l => l.localId));
  const after = new Map(result.links.map(l => [l.localId, l]));
  for (const [change, ids] of lists?.held ?? []) {
    change.tasks = ids.filter(id => !linked.has(id) || (after.has(id) && !after.get(id)!.list)).length;
  }
}

/**
 * A whole read may miss at most one in `PURGE_SHARE_PARTS` seen links and still be read as the person's
 * purge (#807). A larger miss, of at least `PURGE_SUSPECT_MIN` rows, is a read that came back empty or cut, such
 * as while the native To-Do sync holds the table: it must never remove service tasks (#69).
 */
const PURGE_SHARE_PARTS = 4;
const PURGE_SUSPECT_MIN = 2;

/** `missed of seen` when a whole-table read misses too many seen links to be a purge, else null (#807). */
function unreadWhole(store: DeviceTaskStore, links: TaskLink[], devices: Map<string, DeviceTask>): string | null {
  if (!store.readsWholeTable) return null;
  const seen = links.filter(l => l.seen === true);
  const missed = seen.filter(l => !devices.has(l.localId)).length;
  return missed >= PURGE_SUSPECT_MIN && missed * PURGE_SHARE_PARTS > seen.length ? `${missed} of ${seen.length}` : null;
}

async function syncLinked(
  provider: TaskProvider,
  store: DeviceTaskStore,
  given: TaskLink,
  remotes: Map<string, RemoteTask>,
  devices: Map<string, DeviceTask>,
  result: SyncResult,
  lists: ListSync | null,
  wholeTable: boolean,
): Promise<TaskLink | null> {
  let link = given;
  const device = devices.get(link.localId);
  // A list removed on the tablet is archived on the service with its tasks kept: its tasks leave
  // the sync, and the tablet's delete of them never reaches the service (#680).
  if (lists && typeof link.list === 'string' && lists.archived.has(link.list)) return null;
  // A finished task, unchanged on the tablet since the last pass, needs no request: the link is
  // dropped, so history never costs one `get` per pass (#92). A task reopened on the service
  // later is listed as an open task and imported as a new one.
  if (device && !device.deleted && device.completed && fingerprint(device) === link.fingerprint && !remotes.has(link.remoteId)) {
    return null;
  }
  // An open task absent from the list is either completed or deleted; `get` tells which.
  const remote = remotes.get(link.remoteId) ?? (await provider.get(link.remoteId));

  // A task of a list the service removed this pass was filed under no list, so a read limited to some
  // lists may miss it: it is reached by its own id, removed with its service task or moved where the
  // service holds it now (#676).
  if (!device && lists && typeof link.list === 'string' && lists.removed.has(link.list)) {
    if (!remote) {
      await store.remove(link.localId);
      result.counts.removedLocal++;
      return null;
    }
    const there = listNameOf(remote.list);
    if (there !== null) {
      await store.move!(link.localId, there);
      result.counts.updatedLocal++;
    }
    return {...link, list: there};
  }
  // A row missing from a read of part of the table, or never held by a whole read, is not a delete:
  // an empty or failed read must never remove real service tasks, so fail closed and keep the link
  // (#69). A row a whole read held before and misses now was purged on the tablet: a delete (#676).
  const purged = !device && wholeTable && link.seen === true;
  if (!device && !purged) throw new Error('device row missing from the list; nothing removed, link kept');
  // A delete wins over a change on the other side, and the warning names the task (#680).
  if (!device || device.deleted) {
    if (remote) {
      if (fingerprint(remote) !== link.fingerprint) result.warnings.push(`Deleted on the tablet though changed on the service: "${remote.title}"`);
      await provider.remove(link.remoteId);
      result.deleted.remote.push(link.remoteId);
      result.counts.removedRemote++;
    }
    return null;
  }
  if (!remote) {
    if (fingerprint(device) !== link.fingerprint) result.warnings.push(`Deleted on the service though changed on the tablet: "${device.title}"`);
    await store.remove(link.localId);
    result.deleted.local.push(link.localId);
    result.counts.removedLocal++;
    return null;
  }

  link = await syncMove(provider, store, link, remote, device, result, lists);

  // Field by field (#680, #769): each field comes from the side that changed it; a field changed on
  // both sides to different values takes the later `modified`, a tie the service's, and the log
  // keeps the older value.
  const {merged, conflicts} = mergeFields(TASK_FIELDS, content(device), content(remote), tabletNewer(device, remote), baseContent(link.fingerprint));
  result.warnings.push(...conflicts.map(c => conflictLine(c, merged.title, TASK_SIDES)));

  if (fingerprint(merged) !== fingerprint(remote)) {
    const updated = await provider.update(link.remoteId, merged);
    if (!updated) {
      // Gone on the service, though its list still showed it: the same rule as a task gone from
      // the list, the tablet row is removed (#370).
      await store.remove(link.localId);
      result.deleted.local.push(link.localId);
      result.counts.removedLocal++;
      return null;
    }
    result.counts.updatedRemote++;
    // The service's own view differs from the tablet's, such as a field the service changed or a
    // title whose marks the tablet changed: the tablet takes it on the same pass, as the marks are
    // never the tablet's to edit (#680).
    if (fingerprint(updated) !== fingerprint(device)) {
      await store.update(link.localId, content(updated));
      result.counts.updatedLocal++;
    }
    return {...link, fingerprint: fingerprint(updated)};
  }
  if (fingerprint(remote) !== fingerprint(device)) {
    await store.update(link.localId, content(remote));
    result.counts.updatedLocal++;
    return {...link, fingerprint: fingerprint(remote)};
  }
  return fingerprint(remote) === link.fingerprint ? link : {...link, fingerprint: fingerprint(remote)};
}

/** What the list sync gives the task sync: each service list's id by its tablet name. */
interface ListSync {
  byName: Map<string, string>;
  /** The service's Inbox id, where a task with no tablet list goes. */
  inbox: string | null;
  /** The tablet names of the lists archived this pass. */
  archived: Set<string>;
  /** The tablet names of the lists removed from the tablet this pass, as the service removed them (#676). */
  removed: Set<string>;
  /** Each removed list's change, with the ids of the tasks it held (#857). */
  held: Map<ListChange, string[]>;
}

/**
 * The lists both ways (#680), before the tasks. A pair renamed on one side takes the name on the
 * other; for a nested service list only the part after its parent is the tablet's to rename, and a
 * changed parent part is restored. A service list removed leaves the tablet; a tablet list removed
 * is archived on the service, never deleted. An unpaired service list is paired with the tablet
 * list of its name, else created there; an unpaired tablet list is created on the service as a
 * top-level list when `policy` allows. The service's Inbox stands for no tablet list. Null when
 * either side has no list operations: the tasks then sync with no list moves, as before.
 */
async function syncLists(
  provider: TaskProvider,
  store: DeviceTaskStore,
  given: ListLink[],
  policy: TabletOnlyPolicy,
  result: SyncResult,
): Promise<ListSync | null> {
  const {lists, createList, renameList, archiveList, move} = provider;
  if (!lists || !createList || !renameList || !archiveList || !move) return null;
  if (!store.lists || !store.createList || !store.renameList || !store.removeList || !store.move) return null;
  // A failed read stops the pass, as a failed task read does: nothing is removed on a guess.
  const remote = await lists.call(provider);
  const device = await store.lists();
  const remotes = new Map(remote.map(r => [r.remoteId, r]));
  const devices = new Map(device.map(d => [d.localId, d]));
  const out: ListLink[] = [];
  const archived = new Set<string>();
  const removed = new Set<string>();
  const held = new Map<ListChange, string[]>();

  for (const link of given) {
    const r = remotes.get(link.remoteId);
    const d = devices.get(link.localId);
    try {
      if (!d) {
        // A tablet list missing from the read is not a delete: keep the pair (#69).
        if (r) out.push(link);
        continue;
      }
      if (d.deleted) {
        if (r) {
          await archiveList.call(provider, r.remoteId);
          result.lists.push({change: 'archived', name: link.name});
        }
        archived.add(link.name);
        continue;
      }
      if (!r) {
        // The store files the list's tasks unfiled; the task pass then moves or removes each one as
        // the service did (#676).
        // Read before the removal, which leaves the tasks under no list.
        const ids = (await store.list()).filter(t => !t.deleted && t.list === d.name).map(t => t.localId);
        await store.removeList(d.localId);
        removed.add(link.name);
        const change: ListChange = {change: 'removed', name: d.name};
        result.lists.push(change);
        held.set(change, ids);
        continue;
      }
      let name = r.name;
      if (d.name !== link.name && r.name === link.name) {
        const own = restoreLinks(readListPath(d.name, Boolean(r.parent)), r.own ?? '');
        if (own && own !== r.own) {
          await renameList.call(provider, r.remoteId, own);
          name = tabletListText(listPath(own, r.parent), store.limits);
        }
      }
      if (d.name !== name) await store.renameList(d.localId, name);
      // One rename, whichever side it is copied to.
      if (name !== link.name || d.name !== name) result.lists.push({change: 'renamed', name: link.name});
      out.push({...link, name});
    } catch (e) {
      out.push(link);
      result.errors.push(`list ${link.remoteId}/${link.localId}: ${(e as Error).message}`);
    }
  }

  const pairedRemote = new Set(out.map(l => l.remoteId));
  const pairedLocal = new Set(given.map(l => l.localId));
  const open = device.filter(d => !d.deleted && !pairedLocal.has(d.localId));
  for (const r of remote) {
    if (r.inbox || pairedRemote.has(r.remoteId) || given.some(l => l.remoteId === r.remoteId)) continue;
    try {
      const same = open.find(d => d.name === r.name && !pairedLocal.has(d.localId));
      const d = same ?? (await store.createList(r.name));
      if (!same) result.lists.push({change: 'added', name: r.name});
      pairedLocal.add(d.localId);
      out.push({remoteId: r.remoteId, localId: d.localId, name: r.name});
    } catch (e) {
      result.errors.push(`create list on device ${r.remoteId}: ${(e as Error).message}`);
    }
  }
  for (const d of open) {
    if (pairedLocal.has(d.localId)) continue;
    if (!maySend(d.modified, policy)) continue;
    try {
      const r = await createList.call(provider, d.name);
      result.lists.push({change: 'added', name: d.name});
      remote.push(r);
      out.push({remoteId: r.remoteId, localId: d.localId, name: d.name});
    } catch (e) {
      result.errors.push(`create list on service ${d.localId}: ${(e as Error).message}`);
    }
  }
  result.listLinks = out;
  const byName = new Map(out.map(l => [l.name, l.remoteId]));
  return {byName, inbox: remote.find(r => r.inbox)?.remoteId ?? null, archived, removed, held};
}

/**
 * A task's list both ways (#680): moved on one side since the last pass, it moves on the other;
 * moved on both, the later change wins, a tie the service's, and the log keeps the older list (#769).
 * A link made before #680 has no list
 * yet: it takes the service's, and moves from the next pass on.
 */
async function syncMove(
  provider: TaskProvider,
  store: DeviceTaskStore,
  link: TaskLink,
  remote: RemoteTask,
  device: DeviceTask,
  result: SyncResult,
  lists: ListSync | null,
): Promise<TaskLink> {
  if (!lists) return link;
  const there = listNameOf(remote.list);
  // shortcut: a task read alone (`get`) carries no list, so a finished task's list is not compared.
  if (remote.list === undefined) return link;
  if (device.list === undefined || link.list === undefined) return {...link, list: there};
  const here = device.list;
  const base = link.list;
  if (here === there) return {...link, list: here};
  // Its list was removed this pass, as the service removed it, and the store filed the task unfiled:
  // the task goes where the service holds it now, never back to the service's Inbox (#676).
  if (typeof base === 'string' && lists.removed.has(base)) {
    await store.move!(link.localId, there);
    result.counts.updatedLocal++;
    return {...link, list: there};
  }
  // The list is one more field of the merge (#769), moved by its own calls.
  const choice = mergeValue(here, there, tabletNewer(device, remote), {value: base});
  const logConflict = () => {
    if (!choice.conflict) return;
    const lost = showList(choice.from === 'local' ? there : here);
    result.warnings.push(conflictLine({field: 'list', kept: choice.from, lost}, remote.title, TASK_SIDES));
  };
  if (choice.from === 'local') {
    const target = here === null ? lists.inbox : lists.byName.get(here);
    // A list not on the service yet, held back by the tablet-only policy: retried on a later pass.
    if (!target) return link;
    await provider.move!(link.remoteId, target);
    result.counts.updatedRemote++;
    logConflict();
    return {...link, list: here};
  }
  await store.move!(link.localId, there);
  logConflict();
  result.counts.updatedLocal++;
  return {...link, list: there};
}
