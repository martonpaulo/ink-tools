/**
 * Verify Sync (#790): compares the service's open tasks with the tablet's To-Do through the sync's
 * own pairing, and counts what differs. It reads only: it writes to neither side, and its report
 * holds numbers and kind names, never a title, a note or a list name.
 */
import {listNameOf, maySend, type DeviceTask, type DeviceTaskStore, type RemoteTask, type TabletOnlyPolicy, type TaskLink} from './tasks';
import {localDate} from './todoist';
import {DEFAULT_TITLE_MARKS, type TitleMarks} from './titles';

/** The ways a matched pair can differ, in the order the report lists them. */
export const MISMATCH_KINDS = ['title', 'completed', 'parent', 'list', 'dueDate', 'dueTime', 'recurrence'] as const;
export type MismatchKind = (typeof MISMATCH_KINDS)[number];

export interface VerifyCounts {
  /** Open tasks on the service. */
  service: number;
  /** Live tablet rows: not deleted. */
  tablet: number;
  /** Service tasks with a tablet row. */
  matched: number;
  /** Live tablet rows beyond the first for one service task. */
  duplicates: number;
  /** Open service tasks with no tablet row. */
  missingOnTablet: number;
  /** Open tablet rows with no service task, that the settings would send. */
  missingOnService: number;
  /**
   * Linked service tasks Verify did not read, past its request cap (#813). Their tablet rows count in
   * `tablet` and nowhere else: neither matched nor missing.
   */
  unread: number;
  mismatches: Record<MismatchKind, number>;
}

export interface VerifyOptions {
  marks?: TitleMarks;
  /** The store's own pairing, a row whose id names its service task (#676). */
  serviceIdOf?: DeviceTaskStore['serviceIdOf'];
  /** What the settings send; a tablet-only row they keep on the tablet is not missing. */
  policy: TabletOnlyPolicy;
  /** The store's mark on a row it pulled from the service, which is never tablet-only (#676). */
  fromService?: DeviceTaskStore['fromService'];
  /** The service ids Verify did not read (#813): a row linked to one is neither matched nor missing. */
  unread?: string[];
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A title cut into the parts the marks carry. */
interface TitleSplit {
  parent: string | null;
  recurring: boolean;
  time: string | null;
  rest: string;
}

/**
 * The parts of a title as `tabletTitle` writes them: the trailing run of marks, then the parent up
 * to the first separator. shortcut: reads the current marks only, not `earlier` sets; a title
 * written with older marks counts as a `title` mismatch until the next pass rewrites it.
 */
export function splitTitle(title: string, marks: TitleMarks = DEFAULT_TITLE_MARKS): TitleSplit {
  const time = '\\d{1,2}:\\d{2}(?: [AP]M)?';
  const tokens = [time, `${escaped(marks.labels.text)}\\S+`, escaped(marks.repeat.text)];
  for (const mark of [marks.comments, marks.attachments]) tokens.push(`${escaped(mark.text)}\\d*`);
  const run = new RegExp(`(?: (?:${tokens.join('|')}))+$`, 'u').exec(title);
  const tail = run ? run[0] : '';
  let rest = run ? title.slice(0, run.index) : title;
  // The priority mark leads the title, before the parent: it stays with the title's own text.
  const heads = Object.values(marks.priority).filter(mark => mark.show && mark.text).map(mark => escaped(mark.text));
  const head = new RegExp(`^(?:!{1,3}${heads.map(text => `|${text}`).join('')}) `, 'u').exec(rest)?.[0] ?? '';
  rest = rest.slice(head.length);
  const separator = ` ${marks.parent.separator} `;
  let parent: string | null = null;
  const at = rest.indexOf(separator);
  if (marks.parent.show && at >= 0) {
    parent = rest.slice(0, at);
    rest = rest.slice(at + separator.length);
  }
  rest = head + rest;
  return {
    parent,
    recurring: tail.split(' ').includes(marks.repeat.text),
    time: new RegExp(` (${time})(?= |$)`).exec(tail)?.[1] ?? null,
    rest,
  };
}

/** The kinds in which a matched pair differs. */
function differences(r: RemoteTask, d: DeviceTask, marks: TitleMarks): MismatchKind[] {
  const kinds: MismatchKind[] = [];
  if (r.title !== d.title) {
    const a = splitTitle(r.title, marks);
    const b = splitTitle(d.title, marks);
    if (a.rest !== b.rest) kinds.push('title');
    if (a.parent !== b.parent) kinds.push('parent');
    if (a.time !== b.time) kinds.push('dueTime');
    if (a.recurring !== b.recurring) kinds.push('recurrence');
    // Only a tail of marks other than these differs, such as a comment count: still the title.
    if (!kinds.length) kinds.push('title');
  }
  if (r.completed !== d.completed) kinds.push('completed');
  if (d.list !== undefined && listNameOf(r.list) !== d.list) kinds.push('list');
  const day = (due: number | null) => (due === null ? null : localDate(due));
  if (day(r.due) !== day(d.due)) kinds.push('dueDate');
  return kinds;
}

/**
 * The counts of one comparison. Pairing is the sync's: the stored links first, then a row whose own
 * id names an open service task. A completed service task the tablet does not hold is not missing,
 * as the sync never imports one (#370).
 */
export function verifyTasks(remotes: RemoteTask[], devices: DeviceTask[], links: TaskLink[], options: VerifyOptions): VerifyCounts {
  const marks = options.marks ?? DEFAULT_TITLE_MARKS;
  const byId = new Map(remotes.map(r => [r.remoteId, r]));
  const live = devices.filter(d => !d.deleted);
  const linkOf = new Map(links.map(l => [l.localId, l.remoteId]));
  const rowsOf = new Map<string, DeviceTask[]>();
  const unpaired: DeviceTask[] = [];
  const unread = new Set(options.unread ?? []);
  for (const d of live) {
    const remoteId = linkOf.get(d.localId) ?? options.serviceIdOf?.(d, byId) ?? null;
    if (remoteId !== null && unread.has(remoteId)) continue;
    if (remoteId !== null && byId.has(remoteId)) rowsOf.set(remoteId, [...(rowsOf.get(remoteId) ?? []), d]);
    else unpaired.push(d);
  }
  const mismatches = Object.fromEntries(MISMATCH_KINDS.map(kind => [kind, 0])) as Record<MismatchKind, number>;
  let duplicates = 0;
  for (const [remoteId, rows] of rowsOf) {
    duplicates += rows.length - 1;
    for (const kind of differences(byId.get(remoteId)!, rows[0], marks)) mismatches[kind]++;
  }
  const open = remotes.filter(r => !r.completed);
  return {
    service: open.length,
    tablet: live.length,
    matched: rowsOf.size,
    duplicates,
    missingOnTablet: open.filter(r => !rowsOf.has(r.remoteId)).length,
    missingOnService: unpaired.filter(d => !d.completed && !options.fromService?.(d) && maySend(d.modified, options.policy)).length,
    unread: unread.size,
    mismatches,
  };
}

/** The export file: one `name: number` line per count after the header, nothing else (#790). */
export function verifyReport(counts: VerifyCounts, header: string): string {
  const {mismatches, ...totals} = counts;
  const lines = [header, ...Object.entries(totals).map(([name, n]) => `${name}: ${n}`)];
  for (const kind of MISMATCH_KINDS) lines.push(`mismatch ${kind}: ${mismatches[kind]}`);
  return [...lines, ''].join('\n');
}
