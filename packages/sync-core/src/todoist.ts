import {HttpFetch, requireHttps} from './http';
import {AccessSource} from './oauth';
import {createOutbox, newUuid, Outbox, OutboxCommand, OutboxEntry, OutboxVerdict} from './outbox';
import services from './services.json';
import {fingerprint, ListFull, RemoteList, RemoteTask, Replayed, TaskContent, TaskList, TaskOrigin, TaskProvider} from './tasks';
import {cutsOf, DEFAULT_TITLE_MARKS, listPath, readTabletTitle, restoreLinks, sameName, serviceName, shortenLinks, tabletTitle, type TitleMarks} from './titles';

/**
 * Todoist as a TaskProvider, over API v1 (https://developer.todoist.com/api/v1/): reads through the
 * REST lists or `POST /sync`, and every write as a Sync command with its `uuid`, kept in the outbox
 * before it is sent, so a write sent again after a lost answer is applied once (#765; Todoist skips
 * a `uuid` it already ran and still maps its `temp_id`, API v1 › Sync overview). REST writes have no
 * such id: API v1 ignores `X-Request-Id`.
 * `fetch` is injected so the unit tests run with no network and no token; the token comes from the
 * owner's secure store at runtime and never from the repository.
 */
export interface TodoistOptions {
  /** The personal API token, or the OAuth sign-in's access source, read at each call (#770). */
  token: string | AccessSource;
  fetch: HttpFetch<{json(): Promise<unknown>; text(): Promise<string>}>;
  baseUrl?: string;
  /**
   * Kept by the caller between passes: with it, the tasks and projects are read through the Sync
   * API's `POST /sync`, which after the first pass answers only what changed (#680).
   */
  cache?: TodoistCache;
  /**
   * The marks titles are shown with, and the earlier sets a title may still carry until the next
   * pass rewrites it (#681); #680's set when absent.
   */
  titles?: TitleSettings;
  /** The writes not confirmed yet, kept by the caller on disk (#765); one in memory when absent. */
  outbox?: Outbox;
  /** A new command id; tests fix it. */
  newId?: () => string;
}

/** Where every Todoist request goes (`services.json`). */
export const TODOIST_API: string = services.todoistApi;

/**
 * The requests Todoist allows one user in 15 minutes (API v1 › Limits:
 * https://developer.todoist.com/api/v1/#tag/Limits), which Test Mode's Last Sync measures a pass
 * against (#768).
 */
export const TODOIST_REQUESTS_PER_15_MINUTES: number = services.todoistRequestsPer15Minutes;

/** The title marks now, and the sets titles were written with before a change (#681). */
export interface TitleSettings {
  marks: TitleMarks;
  earlier?: readonly TitleMarks[];
}

const DEFAULT_TITLES: TitleSettings = {marks: DEFAULT_TITLE_MARKS};

/**
 * The account's open tasks and projects as the last `/sync` left them, with the token that asks for
 * the changes since (#680). Account Sync keeps it on disk (#765), so a restart reads only the changes.
 */
export interface TodoistCache {
  /** The `accountKey` of the API token the cache was read with; another token starts over. */
  account?: string;
  syncToken?: string;
  items: Map<string, TodoistTask>;
  projects: Map<string, TodoistProject>;
}

export const todoistCache = (): TodoistCache => ({items: new Map(), projects: new Map()});

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;

/**
 * Which account a cache belongs to, without the token itself, which never goes in a file (#765): the
 * 32-bit FNV-1a digest of the token. Not a secret's hash: it only tells one token from another.
 */
export function accountKey(signIn: string): string {
  let hash = FNV_OFFSET;
  for (let i = 0; i < signIn.length; i++) {
    hash = Math.imul(hash ^ signIn.charCodeAt(i), FNV_PRIME) >>> 0;
  }
  return hash.toString(HEX);
}

const HTTP_UNAUTHORIZED = 401;

/**
 * One Todoist request with the sign-in's Authorization (#770). An OAuth sign-in that gets 401 is
 * refreshed once and the request sent again, as the access token may have been revoked or expired
 * early; a personal token's 401 is the answer.
 */
async function authorized<R extends {status: number}>(token: string | AccessSource, send: (authorization: string) => Promise<R>): Promise<R> {
  if (typeof token === 'string') return send(`Bearer ${token}`);
  const res = await send(`Bearer ${await token.accessToken()}`);
  return res.status === HTTP_UNAUTHORIZED ? send(`Bearer ${await token.accessToken(true)}`) : res;
}

/** The account key of a sign-in: the token's, or the OAuth grant's, which a refresh keeps (#770). */
const signInAccount = (token: string | AccessSource) => accountKey(typeof token === 'string' ? token : token.account);

const objectsWithId = (v: unknown, at: string): {id: string}[] => {
  if (!Array.isArray(v) || !v.every(i => i !== null && typeof i === 'object' && (typeof i.id === 'string' || typeof i.id === 'number'))) {
    throw new Error(`cache.${at} is not a list of items with an id`);
  }
  return v as {id: string}[];
};

/**
 * The cache file's codec, the shape plugin-files' durable store takes (#765). The cache is rebuilt
 * by a full read, so the plugin reads a malformed one as no cache, never as an error that stops the sync.
 */
export const todoistCacheCodec = {
  version: 1,
  empty: todoistCache,
  encode: (cache: TodoistCache): unknown => ({
    account: cache.account,
    syncToken: cache.syncToken,
    items: [...cache.items.values()],
    projects: [...cache.projects.values()],
  }),
  decode: (data: unknown): TodoistCache => {
    const raw = (data ?? {}) as {account?: unknown; syncToken?: unknown; items?: unknown; projects?: unknown};
    const optionalText = (v: unknown, at: string) => {
      if (v !== undefined && typeof v !== 'string') throw new Error(`cache.${at} is not a text`);
      return v;
    };
    const items = objectsWithId(raw.items, 'items') as TodoistTask[];
    const projects = objectsWithId(raw.projects, 'projects') as TodoistProject[];
    return {
      account: optionalText(raw.account, 'account'),
      syncToken: optionalText(raw.syncToken, 'syncToken'),
      items: new Map(items.map(t => [String(t.id), t])),
      projects: new Map(projects.map(p => [String(p.id), p])),
    };
  },
};

/** What `POST /sync` answers for `items` and `projects` (https://developer.todoist.com/api/v1/#tag/Sync). */
interface SyncAnswer {
  sync_token?: string;
  full_sync?: boolean;
  items?: (TodoistTask & {is_deleted?: boolean})[];
  projects?: TodoistProject[];
}

/**
 * Brings the cache to the answer: a full sync replaces it, an incremental one changes only the rows
 * it names; a deleted or completed task and a deleted project leave it. An answer with no token is
 * refused before anything changes, so the next pass asks again from the same point (#680).
 */
const HTTP_CLIENT_ERROR = {first: 400, past: 500};
/** The 4xx answers about the sign-in or the request rate, which a full read would meet as well. */
const HTTP_NOT_THE_TOKEN = new Set([401, 403, 429]);

/** An answer that refuses the sync token itself: a 4xx other than sign-in and rate (#764). */
const refusedToken = (status: number | undefined): boolean =>
  status !== undefined && status >= HTTP_CLIENT_ERROR.first && status < HTTP_CLIENT_ERROR.past && !HTTP_NOT_THE_TOKEN.has(status);

export function applySync(cache: TodoistCache, answer: SyncAnswer): void {
  if (typeof answer?.sync_token !== 'string' || !answer.sync_token) throw new Error('Todoist POST /sync answered with no sync_token');
  if (answer.full_sync) {
    cache.items.clear();
    cache.projects.clear();
  }
  for (const t of answer.items ?? []) {
    const id = String(t.id);
    if (t.is_deleted || t.checked) cache.items.delete(id);
    else cache.items.set(id, t);
  }
  for (const p of answer.projects ?? []) {
    if (p.is_deleted) cache.projects.delete(String(p.id));
    else cache.projects.set(String(p.id), p);
  }
  cache.syncToken = answer.sync_token;
}

interface TodoistTask {
  id: string;
  content: string;
  description?: string;
  checked?: boolean;
  due?: {date?: string; datetime?: string; is_recurring?: boolean; timezone?: string | null} | null;
  updated_at?: string | null;
  project_id?: string | null;
  /** 4 is the highest (P1), 1 the default (P4). */
  priority?: number;
  parent_id?: string | null;
  /** How many comments the task has; an attachment is a comment with a file (#680). */
  note_count?: number;
  /** The assignee's user id; null or absent when nobody is assigned. */
  responsible_uid?: string | null;
  /** A deadline apart from the due; the tablet shows its day only when there is no due (#680). */
  deadline?: {date?: string} | null;
  /** The task's label names, shown in the title when its marks show labels (#681). */
  labels?: string[];
}

/** A comment as API v1's `GET /comments` lists it; `file_attachment` is its file, when it has one. */
interface TodoistComment {
  content?: string;
  file_attachment?: unknown;
}

/** What a task's comments add to its tablet title (#680). */
export interface CommentCounts {
  comments: number;
  attachments: number;
}

/**
 * The marks of a task's comments: a comment with text counts as a comment, one with a file as an
 * attachment, so a comment with both counts in each (an assumption the owner may override, #680).
 */
export function commentCounts(list: TodoistComment[]): CommentCounts {
  return {
    comments: list.filter(c => typeof c.content === 'string' && c.content.trim() !== '').length,
    attachments: list.filter(c => c.file_attachment != null).length,
  };
}

interface TodoistProject {
  id: string;
  name: string;
  parent_id?: string | null;
  is_archived?: boolean;
  is_deleted?: boolean;
  /** API v1's flag; REST v2 called it `is_inbox_project`. */
  inbox_project?: boolean;
  is_inbox_project?: boolean;
}

/**
 * A project as the tablet files it: by name, the Inbox marked (#212); a subproject's name shows its
 * parent's first, `Casa ❯ Cozinha` (#680).
 */
export function projectList(p: TodoistProject, parent?: string): TaskList {
  return {name: listPath(p.name, parent), inbox: p.inbox_project === true || p.is_inbox_project === true};
}

/** Every open project as a list, each subproject named with its parent (#680). */
export function projectLists(projects: TodoistProject[]): RemoteList[] {
  const open = projects.filter(p => p.is_archived !== true && p.is_deleted !== true);
  const names = new Map(open.map(p => [String(p.id), p.name]));
  return open.map(p => {
    const parent = p.parent_id ? names.get(String(p.parent_id)) : undefined;
    return {...projectList(p, parent), remoteId: String(p.id), own: p.name, ...(parent === undefined ? {} : {parent})};
  });
}

/** `YYYY-MM-DD` of the epoch ms in the device's own zone, the day the tablet shows (#679). */
export function localDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The due's time of day, when it has one: REST v2's `datetime`, or API v1's `date` with a time. */
function dueTime(due: TodoistTask['due']): string | null {
  return due?.datetime ?? (due?.date?.includes('T') ? due.date : null);
}

/** The due's local time of day, `HH:MM`, when it has one (#681). */
function localTime(due: TodoistTask['due']): string | undefined {
  const time = dueTime(due);
  const ms = time ? Date.parse(time) : NaN;
  if (Number.isNaN(ms)) return undefined;
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * The due as epoch ms: a time as given, a date-only due as local noon of that day (#679). A time in
 * another zone (a `Z` or an offset, with the due's `timezone`) is read as that instant, so the
 * tablet shows the device's own day for it (#680).
 */
function dueMs(due: TodoistTask['due']): number | null {
  const time = dueTime(due);
  if (time) {
    const ms = Date.parse(time);
    return Number.isNaN(ms) ? null : ms;
  }
  return dayMs(due?.date);
}

/** A `YYYY-MM-DD` day as local noon: noon keeps the same local day from UTC-12 to UTC+11. */
function dayMs(date: string | undefined): number | null {
  const day = date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 12).getTime() : null;
}

/** The day the tablet shows: the due's, else the deadline's (#680). */
function shownMs(t: TodoistTask): number | null {
  return dueMs(t.due) ?? dayMs(t.deadline?.date);
}

/**
 * The task as the tablet holds it; `parent` is the parent task's name, for a subtask, and `counts`
 * its comments and attachments (#680).
 */
export function fromTodoist(t: TodoistTask, parent?: string, counts?: CommentCounts, titles: TitleSettings = DEFAULT_TITLES): RemoteTask {
  const modified = t.updated_at ? Date.parse(t.updated_at) : NaN;
  const parts = {name: t.content, priority: t.priority ?? 1, parent, recurring: t.due?.is_recurring === true, time: localTime(t.due), labels: t.labels, ...counts};
  return {
    remoteId: String(t.id),
    title: tabletTitle(parts, titles.marks),
    detail: t.description ?? '',
    due: shownMs(t),
    completed: t.checked === true,
    modified: Number.isNaN(modified) ? 0 : modified,
  };
}

/** A command's `due`: a date or a time, or null for none (API v1 › Due dates). */
type CommandDue = {date: string} | null;

/**
 * The `item_add` args. The tablet keeps a date only, so a due goes as the local date, never with
 * the time of day the tablet's date picker happened to store (#679); a null due is none. The
 * title's priority group is read; a new task is a plain top-level task (#680).
 */
export function toTodoistBody(c: TaskContent, titles: TitleSettings = DEFAULT_TITLES): Record<string, unknown> {
  const title = readTabletTitle(c.title, false, titles.marks, titles.earlier);
  const {name, overflow} = serviceName(title.name, services.todoistNameMax);
  const body: Record<string, unknown> = {content: name, description: withOverflow(overflow, c.detail)};
  if (title.priority > 1) body.priority = title.priority;
  body.due = (c.due === null ? null : {date: localDate(c.due)}) satisfies CommandDue;
  return body;
}

/** A name's part past Todoist's 500 goes to the top of the description (#680). */
function withOverflow(overflow: string, detail: string): string {
  return overflow ? (detail ? `${overflow}\n${detail}` : overflow) : detail;
}

/**
 * The `item_update` args: only what the tablet changed (#679). The title's marks and parent are views and
 * never sent; its name goes unless it is the Todoist name as shown, or its start (the tablet's 199
 * cut), with the Todoist links put back around its words (#856), and
 * its priority group when it differs (#680). The due goes only when its local day changed and never
 * for a recurring task, whose `due.string` a new date would replace and end; a Todoist time of day
 * is kept on the new day. A task with a deadline only shows the deadline's day: a new day there
 * sets the due and keeps the deadline, and clearing it sends nothing, as the deadline stays (#680).
 * An empty body means nothing to write.
 */
export function updateBody(before: TodoistTask, c: TaskContent, titles: TitleSettings = DEFAULT_TITLES): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  const shown = {time: localTime(before.due) !== undefined, labels: Boolean(before.labels?.length)};
  const title = readTabletTitle(c.title, Boolean(before.parent_id), titles.marks, titles.earlier, shown);
  const cuts = cutsOf([titles.marks, ...(titles.earlier ?? [])]);
  const unchanged = [before.content, shortenLinks(before.content)].some(known => sameName(title.name, known, cuts));
  const {name, overflow} = unchanged ? {name: before.content, overflow: ''} : serviceName(restoreLinks(title.name, before.content), services.todoistNameMax);
  if (name !== before.content) body.content = name;
  const detail = withOverflow(overflow, c.detail);
  if (detail !== (before.description ?? '')) body.description = detail;
  if (title.priority !== (before.priority ?? 1)) body.priority = title.priority;
  if (before.due?.is_recurring) return body;
  const was = shownMs(before);
  if (c.due === null) {
    if (dueMs(before.due) !== null) body.due = null satisfies CommandDue;
  } else if (was === null || localDate(c.due) !== localDate(was)) {
    // shortcut: the time of day is kept in the device's zone, which is the task's own zone time
    // unless a daylight-saving change falls between the two zones; send the due's `timezone` too
    // if a device round shows a task one hour off.
    if (was !== null && dueTime(before.due)) {
      const time = new Date(was);
      const day = new Date(c.due);
      day.setHours(time.getHours(), time.getMinutes(), time.getSeconds(), 0);
      body.due = {date: day.toISOString().replace(/\.\d{3}Z$/, 'Z')} satisfies CommandDue;
    } else {
      body.due = {date: localDate(c.due)} satisfies CommandDue;
    }
  }
  return body;
}

/**
 * The account the token is signed in to (#433), from API v1's `GET /user` with the same token: its
 * email, with the name before it when both are there. A failed read throws with the HTTP status only.
 */
export async function fetchTodoistAccount(opts: TodoistOptions): Promise<string> {
  const base = requireHttps(opts.baseUrl ?? services.todoistApi, 'Todoist base URL');
  const res = await authorized(opts.token, Authorization => opts.fetch(`${base}/user`, {method: 'GET', headers: {Authorization}}));
  if (!res.ok) throw new Error(`Todoist GET /user failed with HTTP ${res.status}`);
  const user = (await res.json()) as {email?: unknown; full_name?: unknown} | null;
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  const name = typeof user?.full_name === 'string' ? user.full_name.trim() : '';
  if (!email) throw new Error('Todoist GET /user answered with no email');
  return name && name !== email ? `${name} (${email})` : email;
}

/** What `POST /sync` answers for commands (API v1 › Sync overview). */
interface CommandAnswer {
  sync_status?: Record<string, 'ok' | CommandError>;
  temp_id_mapping?: Record<string, string | number>;
}

/** A command Todoist refused: final, never sent again. */
interface CommandError {
  error_tag?: string;
  error?: string;
  http_code?: number;
}

/** One command's answer: done, with the id a create made, or refused. */
type CommandResult = {ok: true; remoteId?: string} | {ok: false; error: CommandError};

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

/** A refused command as the error the sync reports; a full project is `ListFull` (#676). */
function commandFailure(command: OutboxCommand, error: CommandError): Error {
  const why = `Todoist refused ${command.type}: ${error.error ?? error.error_tag ?? 'no reason given'}`;
  if (error.error_tag === services.todoistListFullTag) return new ListFull(`${why}: the project holds the most tasks Todoist allows`);
  return Object.assign(new Error(why), {status: error.http_code});
}

/** A refused command whose item is gone, which a delete reads as done and an update as gone. */
const gone = (result: CommandResult | undefined) => result?.ok === false && result.error.http_code === HTTP_NOT_FOUND;

/** The `error_tag` of a refused request's JSON body; undefined when the body says none. */
async function errorTag(res: {text(): Promise<string>}): Promise<string | undefined> {
  try {
    const tag = (JSON.parse(await res.text()) as {error_tag?: unknown} | null)?.error_tag;
    return typeof tag === 'string' ? tag : undefined;
  } catch {
    return undefined;
  }
}

export function createTodoistProvider(opts: TodoistOptions): TaskProvider {
  const base = requireHttps(opts.baseUrl ?? services.todoistApi, 'Todoist base URL');
  const enc = encodeURIComponent; // an id is one path segment, never a path (#81)
  const titles = opts.titles ?? DEFAULT_TITLES;
  const outbox = opts.outbox ?? createOutbox();
  const newId = opts.newId ?? (() => newUuid());
  const call = async (method: string, path: string, body?: unknown, allow404 = false) => {
    const res = await authorized(opts.token, Authorization =>
      opts.fetch(`${base}${path}`, {
        method,
        headers: {Authorization, 'Content-Type': 'application/json'},
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    if (allow404 && res.status === HTTP_NOT_FOUND) return null;
    if (!res.ok) {
      // A project at Todoist's task cap refuses a new task with this tag (#676).
      if ((await errorTag(res)) === services.todoistListFullTag) {
        throw new ListFull(`Todoist ${method} ${path} failed with HTTP ${res.status}: the project holds the most tasks Todoist allows`);
      }
      throw Object.assign(new Error(`Todoist ${method} ${path} failed with HTTP ${res.status}`), {status: res.status});
    }
    return res.status === 204 ? null : ((await res.json()) as unknown);
  };

  /**
   * Sends the entries, at most `todoistCommandsMax` per request, and records each answer in the
   * outbox. A request that fails keeps its entries for the next pass and throws, except a whole
   * request Todoist refuses as malformed (400), which is final (API v1 › Sync overview). An entry the
   * answer does not name stays too.
   */
  const send = async (entries: OutboxEntry[]): Promise<Map<string, CommandResult>> => {
    const results = new Map<string, CommandResult>();
    for (let i = 0; i < entries.length; i += services.todoistCommandsMax) {
      const chunk = entries.slice(i, i + services.todoistCommandsMax);
      let answer: CommandAnswer | null;
      try {
        answer = (await call('POST', '/sync', {commands: chunk.map(e => ({...e.command, uuid: e.uuid}))})) as CommandAnswer | null;
      } catch (error) {
        if ((error as {status?: number}).status === HTTP_BAD_REQUEST) {
          await outbox.answered(new Map(chunk.map(e => [e.uuid, {ok: false}])));
        }
        throw error;
      }
      const verdicts = new Map<string, OutboxVerdict>();
      for (const e of chunk) {
        const status = answer?.sync_status?.[e.uuid];
        if (status === undefined) continue;
        if (status !== 'ok') {
          verdicts.set(e.uuid, {ok: false});
          results.set(e.uuid, {ok: false, error: status});
          continue;
        }
        const temp = e.command.temp_id;
        const made = temp === undefined ? undefined : answer?.temp_id_mapping?.[temp];
        // A create confirmed with no new id stays queued: sent again, Todoist maps its temp id.
        if (temp !== undefined && made === undefined) continue;
        const result = made === undefined ? {ok: true as const} : {ok: true as const, remoteId: String(made)};
        verdicts.set(e.uuid, result);
        results.set(e.uuid, result);
      }
      await outbox.answered(verdicts);
    }
    return results;
  };

  /**
   * One write: its commands kept in the outbox, then sent together. `origin` marks a create's row,
   * so a lost answer still links it. Each command's answer, in order; one Todoist did not answer
   * throws, as it is sent again at the next pass.
   */
  const write = async (commands: OutboxCommand[], origin?: {localId: string; fingerprint: string}): Promise<CommandResult[]> => {
    const entries: OutboxEntry[] = commands.map((command, i) => ({uuid: newId(), command, ...(i === 0 && origin ? origin : {})}));
    await outbox.add(entries);
    const results = await send(entries);
    return entries.map(e => {
      const result = results.get(e.uuid);
      if (!result) throw new Error(`Todoist did not answer ${e.command.type}; it is sent again at the next pass`);
      return result;
    });
  };
  /** The command's answer when it was done; else its failure, thrown. */
  const done = (command: OutboxCommand, result: CommandResult): {ok: true; remoteId?: string} => {
    if (!result.ok) throw commandFailure(command, result.error);
    return result;
  };
  /** The new id a create command answered. */
  const created = (command: OutboxCommand, result: CommandResult): string => {
    const id = done(command, result).remoteId;
    if (id === undefined) throw new Error(`Todoist answered ${command.type} with no new id`);
    return id;
  };
  /** One command that answers nothing but done or refused. */
  const one = async (command: OutboxCommand) => {
    done(command, (await write([command]))[0]);
  };
  /** The command that brings the done state to `completed`, when it changed. */
  const checkCommand = (id: string, completed: boolean, wasCompleted: boolean): OutboxCommand[] =>
    completed === wasCompleted ? [] : [{type: completed ? 'item_close' : 'item_uncomplete', args: {id}}];
  const getRaw =async (id: string) => (await call('GET', `/tasks/${enc(id)}`, undefined, true)) as TodoistTask | null;
  /** Its comment marks, read only for a task that has comments (#680). */
  const counts = async (t: TodoistTask): Promise<CommentCounts | undefined> =>
    t.note_count ? commentCounts(await all<TodoistComment>(`/comments?task_id=${enc(String(t.id))}`)) : undefined;
  /** The task with its parent's name, read once for a subtask outside a list (#680). */
  const read = async (t: TodoistTask) => {
    const parent = t.parent_id ? await getRaw(String(t.parent_id)) : null;
    return fromTodoist(t, parent?.content, await counts(t), titles);
  };
  /**
   * Only tasks with no assignee or assigned to the account's own user sync (#680). The user's id is
   * read once, and only when a task has an assignee, so an account with no shared project pays no
   * request for it.
   */
  let ownId: Promise<string> | null = null;
  const mine = async (t: TodoistTask) => {
    if (!t.responsible_uid) return true;
    ownId ??= (call('GET', '/user') as Promise<{id?: unknown} | null>).then(u => {
      if (u?.id === undefined || u.id === null) throw new Error('Todoist GET /user answered with no id');
      return String(u.id);
    });
    return String(t.responsible_uid) === (await ownId);
  };
  /** Every item of a paginated list endpoint. */
  const all = async <T>(path: string): Promise<T[]> => {
    const out: T[] = [];
    let cursor: string | null = null;
    do {
      const join = path.includes('?') ? '&' : '?';
      const page = (await call('GET', `${path}${cursor ? `${join}cursor=${encodeURIComponent(cursor)}` : ''}`)) as {
        results: T[];
        next_cursor?: string | null;
      };
      out.push(...page.results);
      cursor = page.next_cursor ?? null;
    } while (cursor);
    return out;
  };

  /**
   * The open tasks and projects: from `POST /sync` with the cache, else the paginated REST lists. A
   * failed request throws and leaves the cache as it was, so the pass fails closed and the next one
   * asks again from the same token (#680).
   */
  const snapshot = async (): Promise<{tasks: TodoistTask[]; projects: TodoistProject[]}> => {
    const cache = opts.cache;
    if (!cache) {
      const projects = await all<TodoistProject>('/projects');
      return {tasks: await all<TodoistTask>('/tasks'), projects};
    }
    const account = signInAccount(opts.token);
    if (cache.account !== account) {
      cache.items.clear();
      cache.projects.clear();
      cache.syncToken = undefined;
      cache.account = account;
    }
    const ask = async (token: string) => (await call('POST', '/sync', {sync_token: token, resource_types: ['items', 'projects']})) as SyncAnswer;
    let answer: SyncAnswer;
    try {
      answer = await ask(cache.syncToken ?? '*');
    } catch (error) {
      // A token Todoist refuses (#764): drop it and read in full once, in this pass. Only an
      // incremental request, and not a sign-in (401, 403) or rate (429) answer, which a full read
      // would meet as well; a second refusal throws, so a pass never loops.
      if (!cache.syncToken || !refusedToken((error as {status?: number}).status)) throw error;
      answer = await ask('*');
    }
    applySync(cache, answer);
    return {tasks: [...cache.items.values()], projects: [...cache.projects.values()]};
  };

  /** One task by id; a task now assigned to someone else reads as gone, so it leaves the tablet (#680). */
  const getOne = async (remoteId: string): Promise<RemoteTask | null> => {
    const t = await getRaw(remoteId);
    return t && (await mine(t)) ? read(t) : null;
  };

  return {
    async list() {
      const {tasks: listed, projects: rows} = await snapshot();
      const projects = new Map(projectLists(rows).map(p => [p.remoteId, {name: p.name, inbox: p.inbox} as TaskList]));
      const names = new Map(listed.map(t => [String(t.id), t.content]));
      const out: RemoteTask[] = [];
      for (const t of listed) {
        if (!(await mine(t))) continue;
        const list = t.project_id ? projects.get(String(t.project_id)) : undefined;
        const task = fromTodoist(t, t.parent_id ? names.get(String(t.parent_id)) : undefined, await counts(t), titles);
        out.push(list ? {...task, list} : task);
      }
      return out;
    },
    get: getOne,
    /**
     * The done tasks among the ids (#813): from `GET /tasks/completed/by_completion_date` over the
     * last `todoistDoneWindowDays` days, at most `todoistDonePagesMax` pages; then one read each, at
     * most `todoistDoneReadsMax` in all, for an id the pages did not answer and for a found task whose
     * comments or parent name need a read. Doist's own SDK (todoist-api-python 4.0.1,
     * `get_completed_tasks_by_completion_date`) gives the range as up to 3 months and `limit` as 1 to
     * 200, answered as `items` with `next_cursor`; https://developer.todoist.com/api/v1/ was not
     * reachable from the session that wrote this.
     */
    async doneAmong(remoteIds, now) {
      const wanted = new Set(remoteIds);
      const names = new Map([...(opts.cache?.items.values() ?? [])].map(t => [String(t.id), t.content]));
      const found = new Map<string, TodoistTask>();
      const start = new Date(now);
      start.setUTCDate(start.getUTCDate() - services.todoistDoneWindowDays);
      const since = start.toISOString();
      const window = `since=${enc(since)}&until=${enc(new Date(now).toISOString())}&limit=${services.todoistDonePageSize}`;
      let cursor: string | null = null;
      for (let page = 0; page < services.todoistDonePagesMax && found.size < wanted.size; page++) {
        const answer = (await call('GET', `/tasks/completed/by_completion_date?${window}${cursor ? `&cursor=${enc(cursor)}` : ''}`)) as {
          items?: TodoistTask[];
          next_cursor?: string | null;
        } | null;
        for (const t of answer?.items ?? []) {
          names.set(String(t.id), t.content);
          if (wanted.has(String(t.id))) found.set(String(t.id), t);
        }
        cursor = answer?.next_cursor ?? null;
        if (!cursor) break;
      }
      const tasks: RemoteTask[] = [];
      const unread: string[] = [];
      let reads = services.todoistDoneReadsMax;
      for (const id of wanted) {
        const t = found.get(id);
        if (t && !(await mine(t))) continue;
        const parent = t?.parent_id ? names.get(String(t.parent_id)) : undefined;
        if (t && !t.note_count && (!t.parent_id || parent !== undefined)) {
          tasks.push({...fromTodoist(t, parent, undefined, titles), completed: true});
          continue;
        }
        if (reads === 0) {
          unread.push(id);
          continue;
        }
        reads--;
        const done = t ? {...(await read(t)), completed: true} : await getOne(id);
        if (done) tasks.push(done);
      }
      return {tasks, unread};
    },
    async create(c, listId, origin?: TaskOrigin) {
      // Made in its project by the add itself, never moved there after (#676); a done task is
      // closed in the same request, by the temp id.
      const body = toTodoistBody(c, titles);
      const add: OutboxCommand = {type: 'item_add', temp_id: newId(), args: {...body, ...(listId ? {project_id: listId} : {})}};
      const commands = [add, ...checkCommand(add.temp_id!, c.completed, false)];
      const results = await write(commands, origin && {localId: origin.localId, fingerprint: fingerprint(c)});
      const id = created(add, results[0]);
      commands.slice(1).forEach((command, i) => done(command, results[i + 1]));
      const t: TodoistTask = {...(body as Omit<TodoistTask, 'id'>), id};
      return {...fromTodoist(t, undefined, undefined, titles), completed: c.completed};
    },
    async update(remoteId, c) {
      const before = await getRaw(remoteId);
      if (!before || !(await mine(before))) return null;
      const body = updateBody(before, c, titles);
      // Nothing but the done state changed, such as a recurring task ticked: `item_close` alone (#679).
      const commands: OutboxCommand[] = [
        ...(Object.keys(body).length ? [{type: 'item_update', args: {id: remoteId, ...body}}] : []),
        ...checkCommand(remoteId, c.completed, before.checked === true),
      ];
      const results = commands.length ? await write(commands) : [];
      if (results.some(gone)) return null;
      commands.forEach((command, i) => done(command, results[i]));
      // The task as the commands left it: the one read before, with the fields they set.
      const t: TodoistTask = {...before, ...(body as Partial<TodoistTask>)};
      return {...(await read(t)), completed: c.completed};
    },
    async remove(remoteId) {
      const command: OutboxCommand = {type: 'item_delete', args: {id: remoteId}};
      const [result] = await write([command]);
      if (!gone(result)) done(command, result);
    },
    // The lists both ways (#680): projects are created at the top level, renamed by their own name,
    // and archived, never deleted.
    async lists() {
      return projectLists(opts.cache ? (await snapshot()).projects : await all<TodoistProject>('/projects'));
    },
    async createList(name) {
      // A project an earlier pass made whose list link was never saved is that list's (#812).
      const made = outbox.confirmed().find(e => e.command.type === 'project_add' && e.command.args.name === name);
      if (made?.remoteId !== undefined) return projectLists([{id: made.remoteId, name}])[0];
      const add: OutboxCommand = {type: 'project_add', temp_id: newId(), args: {name}};
      const [result] = await write([add]);
      return projectLists([{id: created(add, result), name}])[0];
    },
    async renameList(remoteId, name) {
      await one({type: 'project_update', args: {id: remoteId, name}});
    },
    async archiveList(remoteId) {
      await one({type: 'project_archive', args: {id: remoteId}});
    },
    async move(remoteId, listId) {
      await one({type: 'item_move', args: {id: remoteId, project_id: listId}});
    },
    async replay(): Promise<Replayed> {
      const pending = outbox.pending();
      const results = pending.length ? await send(pending) : new Map<string, CommandResult>();
      const unanswered = new Set(outbox.pending().map(e => e.uuid));
      if (pending.some(e => unanswered.has(e.uuid))) {
        throw new Error('Todoist did not answer every write sent again; they are sent at the next pass');
      }
      // A write whose item is gone has nothing left to do; any other refusal is reported once.
      const refused = pending.flatMap(e => {
        const result = results.get(e.uuid);
        return result && !result.ok && !gone(result) ? [commandFailure(e.command, result.error).message] : [];
      });
      const links = outbox.confirmed().flatMap(e => (e.localId && e.remoteId ? [{localId: e.localId, remoteId: e.remoteId, fingerprint: e.fingerprint ?? ''}] : []));
      return {created: links, refused};
    },
  };
}
