/**
 * A module's sync status in plain words for Settings, and the same record as log lines for
 * `inkctl logs --plugin Bridge` (#88). The status says «last synced», never a schedule: the sync
 * runs only while the plugin is alive (#39).
 */
import {isBlockedReason} from '@ink-tools/sync-core';
import type {ModuleRun, ModuleStatus, SyncStep, TwoWayModule} from '@ink-tools/sync-core';
import {copy, CopyKey, format, plural} from './copy';
import type {LastError, StepPlace} from './progress';
import type {ModuleId} from '@ink-tools/sync-core/settings';

/** The reasons a blocked status names; the log keeps every one. */
export const SHOWN_MESSAGES = 5;

/** A blocked reason in words: a sync-core code from this copy, any other text as it came (#295). */
export const reasonText = (reason: string): string =>
  isBlockedReason(reason) ? copy[`reason.${reason}`] : reason;

const pad = (n: number) => String(n).padStart(2, '0');

/** Local date and time as `2026-11-14 14:05`, the same on every device locale; the log's form. */
export function localTime(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

/** The time a person reads in a status: `03:49` today, the date before it on another day (#411). */
export function shownTime(at: number, now: number): string {
  const full = localTime(at);
  const [day, time] = full.split(' ');
  return day === localTime(now).split(' ')[0] ? time : full;
}

/** What each module syncs, by the word its counts take. */
const ITEM: Record<ModuleRun['module'], 'item.task' | 'item.event' | 'item.entry'> = {
  todo: 'item.task',
  calendar: 'item.event',
  digest: 'item.entry',
};

/** «No changes», or the counts that are not zero: «2 tasks added, 1 task removed». */
function changes({module, counts, lists = [], errors, warnings}: ModuleRun): string {
  const items = (n: number) => plural(ITEM[module], n);
  const parts = [
    counts.added && format('status.added', {items: items(counts.added)}),
    counts.changed && format('status.changed', {items: items(counts.changed)}),
    counts.removed && format('status.removed', {items: items(counts.removed)}),
    ...listParts(lists),
    errors.length && format('status.failed', {things: copy[`things.${module}`]}),
    warnings.length && format('status.inPart', {things: copy[`things.${module}`]}),
  ].filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(', ') : copy['status.noChanges'];
}

/**
 * The list changes, apart from the task counts (#857): added and renamed lists are counted; a
 * removed or archived one, which changes where tasks are filed, is named.
 */
function listParts(lists: NonNullable<ModuleRun['lists']>): string[] {
  const counted = (['added', 'renamed'] as const).map(change => {
    const n = lists.filter(l => l.change === change).length;
    return n ? format(`status.${change}`, {items: plural('item.list', n)}) : '';
  });
  const named = lists.map(({change, name, tasks}) => {
    if (change === 'archived') {
      return format('status.listArchived', {name});
    }
    if (change !== 'removed') {
      return '';
    }
    const gone = format('status.listRemoved', {name});
    return tasks ? `${gone}; ${plural('status.unfiled', tasks)}` : gone;
  });
  return [...counted, ...named].filter(Boolean);
}

/**
 * A module's status as one short line under its switch (#88, #411), the way native Settings states
 * one: when it synced and what changed, never a zero count; the messages behind a count go to the
 * log (`runLogLines`). A module that is off says what it does instead (`about`).
 */
export function statusLine(
  status: ModuleStatus,
  about: string,
  now: number = Date.now(),
): string {
  switch (status.state) {
    case 'off':
      return about;
    case 'blocked': {
      const {reasons, at} = status;
      const line = format('status.blocked', {
        // The line ends with one period, so a reason's own final period is dropped (#368).
        reasons: reasons.slice(0, SHOWN_MESSAGES).map(reasonText).join('; ').replace(/\.$/, ''),
      });
      return at === undefined ? line : `${line} ${format('status.tried', {time: shownTime(at, now)})}`;
    }
    case 'waiting':
      return copy['status.waiting'];
    case 'ran':
      return format('status.synced', {
        time: shownTime(status.run.at, now),
        // The second sentence starts with a capital, as «Some tasks not synced» (#779).
        changes: capitalized(changes(status.run)),
      });
  }
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const notRunLine = (module: ModuleRun['module'], reasons: string[]) =>
  `[Bridge] sync ${module}: not run: ${reasons.map(reasonText).join('; ')}`;

/**
 * The log lines of one run, every message included, each starting with the plugin's tag. A run
 * that could not start is one «not run» line, the same as a module the probe blocked.
 */
export function runLogLines(run: ModuleRun): string[] {
  if (run.notRun) {
    return [notRunLine(run.module, run.errors)];
  }
  const {added, changed, removed} = run.counts;
  // Counts only: a list's name stays out of the log.
  const listCounts = run.lists
    ? (['added', 'renamed', 'removed', 'archived'] as const).map(change => `, ${run.lists!.filter(l => l.change === change).length} lists ${change}`).join('')
    : '';
  const head = `[Bridge] sync ${run.module}: ${new Date(
    run.at,
  ).toISOString()}, ${added} added, ${changed} changed, ${removed} removed${listCounts}, ${run.errors.length} errors, ${
    run.warnings.length
  } warnings`;
  return [
    head,
    ...run.errors.map(e => `[Bridge] sync ${run.module} error: ${e}`),
    ...run.warnings.map(w => `[Bridge] sync ${run.module} warning: ${w}`),
  ];
}

/** Writes a run to the device log, where `inkctl logs --plugin Bridge` reads it. */
export function logRun(
  run: ModuleRun,
  write: (line: string) => void = console.log,
): void {
  runLogLines(run).forEach(line => write(line));
}

/** Writes why a module that is on did not run. */
export function logBlocked(
  module: ModuleRun['module'],
  reasons: string[],
  write: (line: string) => void = console.log,
): void {
  write(notRunLine(module, reasons));
}

/** The words of a step's place: «Reading Google», «Writing to the tablet Calendar» (#675). */
function placeText(place: StepPlace, kind: 'progress' | 'lastError', count?: string): string {
  const values = {
    app: copy[`app.${place.module}`],
    provider: place.provider ? copy[`provider.${place.provider}`] : '',
  };
  const action = place.action === 'read' && !place.provider ? 'readTablet' : place.action;
  return format(`${kind}.${action}${count === undefined ? '' : '.count'}` as CopyKey, {...values, count: count ?? ''});
}

/** The step in words with no count, such as «Sending to Google»: what the screen reader names (#675). */
export function stepWords(step: StepPlace): string {
  return placeText(step, 'progress');
}

/** The step a pass runs now, as the view shows it: «Sending 12 of 40 events to Google» (#675). */
export function stepLine(step: SyncStep): string {
  const item = ITEM[step.module];
  if (step.total !== undefined) {
    const count = format('progress.of', {done: String(step.done), items: plural(item, step.total)});
    return placeText(step, 'progress', count);
  }
  const text = placeText(step, 'progress');
  return step.done ? format('progress.done', {step: text, items: plural(item, step.done)}) : text;
}

/** What the progress area shows: its words with the count, the words alone for the screen reader, the count. */
export type ProgressShown = {label: string; step: string; done: number; total?: number; module: ModuleId};

/**
 * The progress area's line: the running pass's or removal's step, and a removal that waits behind a
 * sync pass after that pass's step, so the paged form above never moves (#675, #685).
 */
export function progressOf(
  step: SyncStep | undefined,
  removal?: {state: 'waiting' | 'running'; module: TwoWayModule},
): ProgressShown | undefined {
  if (removal?.state === 'waiting') {
    const app = copy[`app.${removal.module}`];
    if (!step) {
      const alone = format('remove.waitingAlone', {app});
      return {label: alone, step: alone, done: 0, module: removal.module};
    }
    return {label: format('remove.waiting', {step: stepLine(step), app}), step: stepWords(step), done: step.done, total: step.total, module: step.module};
  }
  return step && {label: stepLine(step), step: stepWords(step), done: step.done, total: step.total, module: step.module};
}

/** The last pass's failure as one plain sentence with its time; the details stay in the log (#417, #675). */
export function lastErrorLine(error: LastError, now: number = Date.now()): string {
  const what = error.place
    ? placeText(error.place, 'lastError')
    : format('lastError.module', {app: copy[`app.${error.module}`]});
  // A service the person signs in to (not an ICS feed) is the next place to look when the error repeats.
  const provider = error.place?.provider;
  const next =
    error.reason === 'signedOut' && provider
      ? format('lastError.ended', {provider: copy[`provider.${provider}`]})
      : error.reason === 'listFull' && provider
      ? format('lastError.listFull', {provider: copy[`provider.${provider}`]})
      : provider && provider !== 'ics'
        ? format('lastError.signIn', {provider: copy[`provider.${provider}`]})
        : copy['lastError.tryAgain'];
  return format('lastError.line', {time: shownTime(error.at, now), what, next});
}
