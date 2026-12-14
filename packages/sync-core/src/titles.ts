/**
 * The tablet title as a view of a service task (#680). The tablet's To-Do shows a title and a date
 * only, so the fields it cannot show go into the title as marks, in the owner's final set:
 *
 *   `!!! Comprar passagem ❯ Pagar com milhas 🔁 🗨1 📎2`
 *
 * - priority: `!!!`, `!!`, `!` and a space at the start (the API's priority 4, 3 and 2; 1 shows
 *   nothing); editable on the tablet;
 * - the parent task's name and ` ❯ ` before the name; never editable;
 * - ` 🔁` repeats, ` 🗨N` comments, ` 📎N` attachments at the end; never editable.
 *
 * A link in a task's or a list's name shows as its text and domain, `Buy the ticket (example.com)`,
 * a bare address as the domain alone (#856).
 *
 * None of `❯ 🔁 🗨 📎` is on a Supernote keyboard layout, so a person cannot type a mark by mistake.
 * Each mark, the separator, the parent's length and cut, and the display-only time of day and
 * labels are set by `TitleMarks` (#681); `DEFAULT_TITLE_MARKS` is the set above.
 */

/** The tablet's title input stops at 199 UTF-16 units; its database has no cap. */
export const TABLET_TITLE_MAX = 199;
export const PARENT_SEPARATOR = ' ❯ ';
/** The title a task with an empty name gets on the service. */
export const UNTITLED = '(untitled)';
const ELLIPSIS = '…';

/** One mark: whether the title shows it, and its characters, one or more, any Unicode. */
export interface Mark {
  show: boolean;
  text: string;
}

/**
 * The marks a tablet title carries, which Account Sync's «Todoist titles» page sets (#681). Every
 * text is one or more characters; `parent.separator` is written with a space on each side.
 */
export interface TitleMarks {
  /** Todoist's P1, P2 and P3 (the API's priority 4, 3 and 2); P4 shows nothing. */
  priority: {p1: Mark; p2: Mark; p3: Mark};
  repeat: Mark;
  comments: Mark & {count: boolean};
  attachments: Mark & {count: boolean};
  parent: {show: boolean; separator: string; min: number; max: number; cut: string};
  /** The due's time of day at the end, display only. */
  time: {show: boolean; format: '24h' | '12h'};
  /** Each label at the end after these characters, display only. */
  labels: Mark;
}

/** The owner's set of 2026-12-10 (#779), #680's with 🗨 for comments; Restore Defaults brings it back (#681). */
export const DEFAULT_TITLE_MARKS: TitleMarks = {
  priority: {p1: {show: true, text: '!!!'}, p2: {show: true, text: '!!'}, p3: {show: true, text: '!'}},
  repeat: {show: true, text: '🔁'},
  comments: {show: true, text: '🗨', count: true},
  attachments: {show: true, text: '📎', count: true},
  parent: {show: true, separator: '❯', min: 8, max: 16, cut: ELLIPSIS},
  time: {show: false, format: '24h'},
  labels: {show: false, text: '#'},
};

/** A mark a symbol grid sets: the priority levels, the trailing marks, and the parent's separator and cut. */
export type GridField = 'p1' | 'p2' | 'p3' | 'repeat' | 'comments' | 'attachments' | 'labels' | 'separator' | 'cut';

/** P1 to P3 share one order, so a symbol always sits in the same cell; slots 6 and 7 are the level's digit. */
const priorityGrid = (digit: string, filled: string): readonly string[] => ['!!!', '!!', '!', '‼', '❗', digit, filled, '★', '☆', '⚑', '🚩', '🔥'];

/**
 * The default sets earlier builds wrote with no choice saved, so a title still on the tablet from one
 * is read whole: a changed default never reaches `earlierTitleMarks`, as nothing was chosen (#779).
 * #680's set had 💬 for comments.
 */
export const FORMER_DEFAULT_TITLE_MARKS: readonly TitleMarks[] = [{...DEFAULT_TITLE_MARKS, comments: {...DEFAULT_TITLE_MARKS.comments, text: '💬'}}];

/**
 * The symbols Account Sync offers to tap for each mark (#681; owner, 2026-12-10, #779): each mark has
 * its own grid in a fixed order, its default first except for priority, whose three grids keep one
 * order. A plugin's text field cannot paste and the handwriting keyboard writes no emoji
 * (`docs/supernote.md` › Plugins), so a tap is the one way back to a symbol such as 🔁. Every glyph
 * draws with the tablet's own fonts (Roboto, NotoSansSymbols, NotoColorEmoji). Left out on purpose:
 * ❕ (too faint on e-ink), and `~` and `–` as a cut mark (they read as part of the name). A saved
 * symbol outside its grid still works and is offered as its selected choice.
 */
export const TITLE_MARK_GRIDS: Readonly<Record<GridField, readonly string[]>> = {
  p1: priorityGrid('①', '❶'),
  p2: priorityGrid('②', '❷'),
  p3: priorityGrid('③', '❸'),
  repeat: ['🔁', '↻', '↺', '🔄'],
  comments: ['🗨', '✎', '✍', '❝'],
  attachments: ['📎', '+', '⧉', '📁'],
  labels: ['#', '🏷', '§', '⌗'],
  separator: ['❯', '»', '▶', '➜'],
  cut: [ELLIPSIS, '⋯'],
};

/**
 * The parent name lengths Account Sync offers, the shortest and the longest a subtask's parent is
 * cut to (#779): a tap instead of two typed numbers. The default, 8 to 16, is one of them.
 */
export const PARENT_LENGTH_CHOICES: readonly {min: number; max: number}[] = [
  {min: 6, max: 12},
  {min: DEFAULT_TITLE_MARKS.parent.min, max: DEFAULT_TITLE_MARKS.parent.max},
  {min: 12, max: 24},
];

/** A link in a service name: `[text](url)`, or a bare http address. */
interface Link {
  start: number;
  end: number;
  raw: string;
  url: string;
  /** The Markdown link's words; empty for a bare address or words that are the address itself. */
  text: string;
  domain: string;
  /** What the tablet title shows for it. */
  shown: string;
}

const LINK = /\[((?:[^[\]]|\[[^[\]]*\])*)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)(?:\s+"[^"]*")?\)|https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+/giu;

/** The host as written, without `www.`, a user or a port; a non-Latin name stays as it is. */
function domainOf(url: string): string {
  const host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  return host.replace(/^.*@/, '').replace(/:\d*$/, '').replace(/^www\./i, '');
}

function linksIn(value: string): Link[] {
  const links: Link[] = [];
  for (const match of value.matchAll(LINK)) {
    // A sentence's own punctuation ends no bare address.
    const raw = match[2] ? match[0] : match[0].replace(/[.,;:!?'"»\]}]+$/u, '');
    const url = match[2] ?? raw;
    const domain = domainOf(url);
    if (!domain) continue;
    const words = (match[1] ?? '').trim();
    const text = /^https?:\/\//i.test(words) ? '' : words;
    const start = match.index!;
    links.push({start, end: start + raw.length, raw, url, text, domain, shown: text ? `${text} (${domain})` : domain});
  }
  return links;
}

/** A service name as the tablet shows it: each link as its text and domain (#856). */
export function shortenLinks(value: string): string {
  let out = '';
  let from = 0;
  for (const link of linksIn(value)) {
    out += value.slice(from, link.start) + link.shown;
    from = link.end;
  }
  return out + value.slice(from);
}

/**
 * The way back of `shortenLinks`: the name as edited on the tablet, with the links `original` holds
 * put around their words again, in their order. No link is lost: one whose shown form was edited away
 * wraps its old words when they are still after the links before it, else it goes at the end.
 */
export function restoreLinks(edited: string, original: string): string {
  let out = '';
  let rest = edited;
  let from = 0;
  const lost: Link[] = [];
  const links = linksIn(original);
  links.forEach((link, index) => {
    const before = original.slice(from, link.start);
    from = link.end;
    const at = rest.indexOf(link.shown);
    if (at >= 0) {
      out += rest.slice(0, at) + link.raw;
      rest = rest.slice(at + link.shown.length);
      return;
    }
    // New words before the same domain: they start where the unchanged text before the link ends.
    const mark = `(${link.domain})`;
    const end = link.text ? rest.indexOf(mark) : -1;
    const start = rest.startsWith(before) ? before.length : 0;
    const words = end < 0 ? '' : rest.slice(start, end).trim();
    if (!words) {
      // Its shown form was edited away: wrap its old words where they are still, after the links
      // already put back and before the next link's shown form, so a link never lands inside
      // another link's words or address (#864).
      const own = link.text ? rest.slice(0, nextShown(rest, links[index + 1])).indexOf(link.text) : -1;
      if (own < 0) {
        lost.push(link);
        return;
      }
      out += rest.slice(0, own) + link.raw;
      rest = rest.slice(own + link.text.length);
      return;
    }
    out += `${rest.slice(0, start)}[${words}](${link.url})`;
    rest = rest.slice(end + mark.length);
  });
  out += rest;
  for (const link of lost) out = `${out} ${link.raw}`.trim();
  return out;
}

/** Where the next link's shown form, else its domain mark, starts in `rest`; its end when neither is there. */
function nextShown(rest: string, next: Link | undefined): number {
  if (!next) return rest.length;
  const shown = rest.indexOf(next.shown);
  if (shown >= 0) return shown;
  const mark = rest.indexOf(`(${next.domain})`);
  return mark >= 0 ? mark : rest.length;
}

export interface TitleParts {
  name: string;
  /** The service's priority, 4 the highest (Todoist's P1) and 1 the lowest. */
  priority: number;
  /** The parent task's name, for a subtask. */
  parent?: string;
  recurring?: boolean;
  comments?: number;
  attachments?: number;
  /** The due's local time of day, `HH:MM` in 24 hours, when it has one (#681). */
  time?: string;
  /** The task's labels (#681). */
  labels?: readonly string[];
}

/** The mark a cut text ends with, unless the title marks name another (#681). */
export const CUT_MARK = ELLIPSIS;

/** How a limit counts a text: the tablet's title input counts UTF-16 units, its cloud sync code points (#676). */
export type TextLength = (text: string) => number;
export const utf16Units: TextLength = text => text.length;
export const codePoints: TextLength = text => Array.from(text).length;

/** Marks, ZWJ, skin-tone modifiers and tag characters: each joins the character before it. */
const EXTENDS = /^[\p{M}\u200D\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]$/u;
const REGIONAL = /^[\u{1F1E6}-\u{1F1FF}]$/u;

/**
 * The text's user-perceived characters, so a cut never splits a surrogate pair, a ZWJ emoji, a flag,
 * a skin-tone modifier, a letter from its combining accent or a CRLF line break (#676).
 * shortcut: the plugins' Hermes runtime has no `Intl.Segmenter`, and `Intl.` is the adapters' alone
 * (`platform-language`), so this keeps the Unicode rules above and not Hangul jamo or Indic conjunct
 * sequences; take the segmenter from sn-adapter once the runtime has one.
 */
export function graphemes(text: string): string[] {
  const out: string[] = [];
  let regional = 0;
  for (const char of text) {
    const last = out[out.length - 1];
    const joins =
      last !== undefined &&
      (EXTENDS.test(char) || last.endsWith('\u200D') || (char === '\n' && last === '\r') || (REGIONAL.test(char) && regional === 1));
    if (joins) {
      out[out.length - 1] = last + char;
      if (REGIONAL.test(char)) regional++;
    } else {
      out.push(char);
      regional = REGIONAL.test(char) ? 1 : 0;
    }
  }
  return out;
}

/**
 * The text cut to at most `max` as `length` counts it, the cut marked with `cut`, never inside a
 * character (`graphemes`); a text within `max` is returned as it is. The one cut of the tablet's
 * titles, details and list names (#680, #676).
 */
export function cutText(text: string, max: number, cut = CUT_MARK, length: TextLength = utf16Units): string {
  if (length(text) <= max) return text;
  const room = max - length(cut);
  let out = '';
  let used = 0;
  for (const char of graphemes(text)) {
    used += length(char);
    if (used > room) break;
    out += char;
  }
  return out.trimEnd() + cut;
}

const chars = codePoints;

/**
 * The parent's name as the title shows it: whole words until at least `min` characters (8), never
 * more than `max` (16); a word that would pass `max` is cut with the cut characters at `max`.
 */
export function parentLabel(name: string, marks: TitleMarks['parent'] = DEFAULT_TITLE_MARKS.parent): string {
  const {min, max, cut} = marks;
  let out = '';
  for (const word of name.trim().split(/\s+/).filter(Boolean)) {
    const next = out ? `${out} ${word}` : word;
    if (chars(next) > max) {
      if (chars(out) >= min) break;
      return Array.from(next).slice(0, Math.max(0, max - chars(cut))).join('').trimEnd() + cut;
    }
    out = next;
    if (chars(out) >= min) break;
  }
  return out;
}

const separatorOf = (marks: TitleMarks): string => ` ${marks.parent.separator} `;

/** Todoist's P1, P2 and P3 and the API's priority each one is: 4, 3 and 2. */
export const PRIORITY_LEVELS = {p1: 4, p2: 3, p3: 2} as const;
const PRIORITY_KEYS = Object.keys(PRIORITY_LEVELS) as (keyof typeof PRIORITY_LEVELS)[];

/** The priority mark of the API's priority, when the title shows it. */
function priorityMark(marks: TitleMarks, priority: number): string {
  const key = PRIORITY_KEYS.find(k => PRIORITY_LEVELS[k] === priority);
  const mark = key ? marks.priority[key] : undefined;
  return mark?.show ? mark.text : '';
}

/** `15:00` as the title shows it: as it is in 24 hours, `3:00 PM` in 12. */
export function timeText(time: string, format: TitleMarks['time']['format']): string {
  if (format === '24h') return time;
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function tailOf(parts: TitleParts, marks: TitleMarks): string {
  const counted = (mark: Mark & {count: boolean}, n?: number) => (mark.show && n ? ` ${mark.text}${mark.count ? n : ''}` : '');
  return (
    (marks.repeat.show && parts.recurring ? ` ${marks.repeat.text}` : '') +
    counted(marks.comments, parts.comments) +
    counted(marks.attachments, parts.attachments) +
    (marks.time.show && parts.time ? ` ${timeText(parts.time, marks.time.format)}` : '') +
    (marks.labels.show ? (parts.labels ?? []).map(label => ` ${marks.labels.text}${label}`).join('') : '')
  );
}

/** The title the tablet shows, within `TABLET_TITLE_MAX`: the name is cut, the marks kept. */
export function tabletTitle(parts: TitleParts, marks: TitleMarks = DEFAULT_TITLE_MARKS): string {
  const mark = priorityMark(marks, parts.priority);
  const parent = marks.parent.show && parts.parent?.trim() ? parentLabel(shortenLinks(parts.parent), marks.parent) : '';
  const head = (mark ? `${mark} ` : '') + (parent ? parent + separatorOf(marks) : '');
  const tail = tailOf(parts, marks);
  return head + cutText(shortenLinks(parts.name), TABLET_TITLE_MAX - head.length - tail.length, marks.parent.cut) + tail;
}

/** What the tablet title says that the service may take: the priority and the name. */
export interface TabletTitle {
  priority: number;
  name: string;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether the service task has a time of day or labels, the display-only marks: only then is a
 * trailing `9:30` or `#12` a mark, else it is the person's own text (#681). A new tablet task has
 * neither.
 */
export interface TailShown {
  time?: boolean;
  labels?: boolean;
}

/** The pattern of one trailing mark any of `sets` writes, or null when none writes one. */
function tailPattern(sets: readonly TitleMarks[], shown: TailShown): RegExp | null {
  const tokens = new Set<string>();
  for (const marks of sets) {
    if (marks.repeat.show) tokens.add(escaped(marks.repeat.text));
    for (const mark of [marks.comments, marks.attachments]) if (mark.show) tokens.add(`${escaped(mark.text)}${mark.count ? '\\d+' : ''}`);
    if (marks.time.show && shown.time) tokens.add('\\d{1,2}:\\d{2}(?: [AP]M)?');
    if (marks.labels.show && shown.labels) tokens.add(`${escaped(marks.labels.text)}\\S+`);
  }
  return tokens.size ? new RegExp(`(?: (?:${[...tokens].join('|')}))+$`, 'u') : null;
}

/**
 * Read a tablet title back with the marks it is shown with now, `earlier` sets a title written
 * before a change may still carry, and the former defaults (`FORMER_DEFAULT_TITLE_MARKS`), so the
 * next pass rewrites it and no mark the plugin wrote reaches the service as text (#681, #779). A group of 1-3 `!` and a space at the very start is always a priority, whatever the
 * marks (`!Atenção` is text); a configured priority mark and a space sets it too. Only the trailing
 * run of marks is marks; for a subtask, the text up to the first separator is its parent. A changed
 * or removed mark or parent is ignored: the caller restores it.
 */
export function readTabletTitle(
  title: string,
  subtask: boolean,
  marks: TitleMarks = DEFAULT_TITLE_MARKS,
  earlier: readonly TitleMarks[] = [],
  shown: TailShown = {},
): TabletTitle {
  const sets = [marks, ...earlier, ...FORMER_DEFAULT_TITLE_MARKS];
  let priority = 1;
  let rest = title;
  const group = /^(!{1,3}) /.exec(title);
  if (group) {
    priority = 1 + group[1].length;
    rest = title.slice(group[0].length);
  } else {
    const heads = sets
      .flatMap(set => PRIORITY_KEYS.map(key => [PRIORITY_LEVELS[key], set.priority[key]] as const).filter(([, mark]) => mark.show && mark.text))
      .sort((a, b) => b[1].text.length - a[1].text.length);
    const head = heads.find(([, mark]) => title.startsWith(`${mark.text} `));
    if (head) {
      priority = head[0];
      rest = title.slice(head[1].text.length + 1);
    }
  }
  const tail = tailPattern(sets, shown);
  if (tail) rest = rest.replace(tail, '');
  if (subtask) {
    const ats = sets.filter(set => set.parent.show).map(set => [rest.indexOf(separatorOf(set)), separatorOf(set).length]).filter(([at]) => at >= 0);
    if (ats.length) {
      const [at, length] = ats.sort((a, b) => a[0] - b[0])[0];
      rest = rest.slice(at + length);
    }
  }
  return {priority, name: rest.trim()};
}

/** A field of the «Todoist titles» page, as `TitleMarksProblem` names it. */
export type TitleField = GridField | 'parentLength';

/** Why a set of marks is refused, naming the field or the two fields (#681). */
export interface TitleMarksProblem {
  /** `reserved`: a priority mark that is another level's always-read `!` group, that level second. */
  problem: 'empty' | 'same' | 'reserved' | 'contains' | 'separator' | 'length';
  fields: [TitleField] | [TitleField, TitleField];
}

/**
 * Every reason the marks cannot be read back without doubt: an empty field whose switch is on,
 * two identical marks, a trailing mark that starts with another (which of the two ended the title
 * is ambiguous), a separator equal to a mark, and a parent length out of order. Empty when valid.
 */
export function titleMarksProblems(marks: TitleMarks): TitleMarksProblem[] {
  const problems: TitleMarksProblem[] = [];
  const shown: [TitleField, Mark][] = [
    ['p1', marks.priority.p1],
    ['p2', marks.priority.p2],
    ['p3', marks.priority.p3],
    ['repeat', marks.repeat],
    ['comments', marks.comments],
    ['attachments', marks.attachments],
    ['labels', marks.labels],
  ];
  const on = shown.filter(([, mark]) => mark.show);
  for (const [field, mark] of on) if (!mark.text.trim()) problems.push({problem: 'empty', fields: [field]});
  if (marks.parent.show && !marks.parent.separator.trim()) problems.push({problem: 'empty', fields: ['separator']});
  if (marks.parent.show && !marks.parent.cut) problems.push({problem: 'empty', fields: ['cut']});
  // `!`, `!!` and `!!!` and a space always read as P3, P2 and P1, so another level may not use them.
  for (const key of PRIORITY_KEYS) {
    const mark = marks.priority[key];
    const bang = /^(!{1,3})(?: |$)/.exec(mark.text);
    if (mark.show && bang && bang[1] !== DEFAULT_TITLE_MARKS.priority[key].text) {
      const other = PRIORITY_KEYS.find(k => DEFAULT_TITLE_MARKS.priority[k].text === bang[1]) as TitleField;
      problems.push({problem: 'reserved', fields: [key, other]});
    }
  }
  const filled = on.filter(([, mark]) => mark.text.trim());
  const trailing = new Set<TitleField>(['repeat', 'comments', 'attachments', 'labels']);
  for (let i = 0; i < filled.length; i++) {
    for (let j = i + 1; j < filled.length; j++) {
      const [a, markA] = filled[i];
      const [b, markB] = filled[j];
      if (markA.text === markB.text) problems.push({problem: 'same', fields: [a, b]});
      else if (trailing.has(a) && trailing.has(b) && (markA.text.startsWith(markB.text) || markB.text.startsWith(markA.text))) {
        problems.push({problem: 'contains', fields: [a, b]});
      }
    }
  }
  if (marks.parent.show && marks.parent.separator.trim()) {
    for (const [field, mark] of filled) if (mark.text === marks.parent.separator.trim()) problems.push({problem: 'separator', fields: ['separator', field]});
  }
  const {min, max} = marks.parent;
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) problems.push({problem: 'length', fields: ['parentLength']});
  return problems;
}

/**
 * Whether a name read from the tablet leaves the service's name as it is: the same text, or its
 * start, as the 199-unit cut leaves it (#680).
 */
export function sameName(tablet: string, service: string, cuts: readonly string[] = [ELLIPSIS]): boolean {
  if (!tablet) return !service;
  const cut = cuts.find(text => text && tablet.endsWith(text));
  const start = cut ? tablet.slice(0, -cut.length).trimEnd() : tablet;
  return service.startsWith(start);
}

/** The cut characters a title of these sets may end with, for `sameName` (#681). */
export const cutsOf = (sets: readonly TitleMarks[]): string[] => [...new Set([...sets, ...FORMER_DEFAULT_TITLE_MARKS].map(set => set.parent.cut))];

/** The service's name for a tablet name, and the rest past its `max` units for the description. */
export function serviceName(name: string, max: number): {name: string; overflow: string} {
  if (!name) return {name: UNTITLED, overflow: ''};
  if (name.length <= max) return {name, overflow: ''};
  let head = '';
  for (const char of name) {
    if (head.length + char.length > max) break;
    head += char;
  }
  return {name: head, overflow: name.slice(head.length)};
}

/**
 * A tablet list's name for a service list: a subproject shows its parent's name as a task does,
 * `Casa ❯ Cozinha`, the parent cut by the same rule; only the parent, never the levels above (#680).
 */
export function listPath(name: string, parent?: string): string {
  const head = parent?.trim() ? parentLabel(shortenLinks(parent)) + PARENT_SEPARATOR : '';
  return head + shortenLinks(name.trim());
}

/**
 * The service name a tablet list name says: for a subproject only the text past the first ` ❯ `,
 * since the parent part is a view; a changed parent part is ignored and restored (#680).
 */
export function readListPath(path: string, subproject: boolean): string {
  const at = subproject ? path.indexOf(PARENT_SEPARATOR) : -1;
  return (at >= 0 ? path.slice(at + PARENT_SEPARATOR.length) : path).trim();
}
