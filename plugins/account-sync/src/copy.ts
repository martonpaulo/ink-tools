import {ABOUT_TEXT, CANCEL_TEXT, REMOVE_LABEL, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, STORAGE_CAPTION} from '@ink-tools/ui-kit/controlsCopy';

/** Every user-facing string of Bridge. English only; never inline in components (#93). */
export const copy = {
  title: 'Account Sync',
  /** The two-pane Settings' last sections (#705). */
  'settings.storage': STORAGE_CAPTION,
  'settings.about': ABOUT_TEXT,
  /** The Error state's title (#256); the reason is the read's own message. */
  'settings.error': 'Unable to Load the Settings',
  'settings.saveError': 'The change was not saved, so it is lost when Account Sync restarts: {reason}',
  /** What each module does, under its switch while it is off (#411). */
  'about.todo': 'Syncs To-Do with {providers}, both ways.',
  'about.calendar': 'Syncs Calendar with {providers}.',
  'about.digest': 'Saves messages from a connected account to Digest. No account connects yet.',
  'status.blocked': 'On, but not running: {reasons}.',
  'status.tried': 'Last tried at {time}.',
  /** The places of the Storage group (#645): the private folder, then the shared folder's. */
  'storage.private': 'Settings and Sign-Ins',
  'storage.packs': SHARED_PACKS_LABEL,
  'storage.shared': SHARED_FILES_LABEL,
  /**
   * sync-core's `BlockedReason` codes in words (#295); each follows «On, but not running: », so it
   * holds no colon of its own (#368).
   */
  'reason.device-check-pending': 'the device check runs with the next sync',
  'reason.calendar-signed-out': 'no calendar source is signed in',
  'reason.calendar-none-on': 'no calendar source is turned on',
  'reason.todoist-off': 'Todoist is not turned on',
  'reason.todoist-signed-out': 'Todoist is not connected in Settings',
  /**
   * Why the device check blocks a module, one sentence per kind of probe problem (#417); each
   * follows «On, but not running: », and the provider, table and columns go only to the log.
   */
  'probe.changed': "the tablet's {app} app changed, so {app} sync is paused until Account Sync is updated",
  'probe.silent': "the tablet's {app} app did not answer the device check",
  'probe.refused': "the tablet's {app} app refused the safe test write, so nothing is written",
  'probe.unsafe': "the tablet's {app} app did not keep to the safe test write, so nothing is written",
  'probe.unknown': "the tablet's {app} app did not pass the device check",
  'probe.noTestWrite': "the tablet's {app} app has no safe test write yet, so nothing is written",
  'app.todo': 'To-Do',
  'app.calendar': 'Calendar',
  'app.digest': 'Digest',
  'status.waiting': 'Not synced yet.',
  /** One short line per module, as native Settings states a status (#411): when, then what changed. */
  'status.synced': 'Synced at {time} · {changes}',
  'status.noChanges': 'no changes',
  'status.added': '{items} added',
  'status.changed': '{items} changed',
  'status.removed': '{items} removed',
  /** A failed or inexact item is named in the log; the status says only that there was one (#411). */
  'status.failed': 'some {things} not synced',
  'status.inPart': 'some {things} synced in part',
  'things.todo': 'tasks',
  'things.calendar': 'events',
  'things.digest': 'entries',
  'sync.button': 'Sync Now',
  'sync.running': 'Syncing…',
  'sync.problem': 'The sync did not start: {reason}',
  /** The step a pass runs now, with its count when it knows one (#675). */
  'progress.repair': 'Checking the tablet {app}',
  'progress.read': 'Reading {provider}',
  'progress.readTablet': 'Reading the tablet {app}',
  'progress.send': 'Sending to {provider}',
  'progress.write': 'Writing to the tablet {app}',
  'progress.remove': 'Removing from the tablet {app}',
  /** The same steps with their count and its unit, such as «Sending 12 of 40 events to Google» (#675). */
  'progress.repair.count': 'Checking {count} in the tablet {app}',
  'progress.read.count': 'Reading {count} from {provider}',
  'progress.readTablet.count': 'Reading {count} from the tablet {app}',
  'progress.send.count': 'Sending {count} to {provider}',
  'progress.write.count': 'Writing {count} to the tablet {app}',
  'progress.remove.count': 'Removing {count} from the tablet {app}',
  'progress.of': '{done} of {items}',
  'progress.done': '{step}, {items} done',
  /** The last pass's failure in one plain sentence, until a pass ends with no error; the details stay in the log (#417, #675). */
  'lastError.line': 'Last error, at {time}: {what}. {next}',
  /** The next step: try again; a failure that repeats at a service points at its sign-in (#675). */
  'lastError.tryAgain': 'Try Sync Now.',
  'lastError.signIn': 'Try Sync Now; if it fails again, sign in to {provider} again.',
  'lastError.repair': 'could not check the tablet {app}',
  'lastError.read': 'could not read {provider}',
  'lastError.readTablet': 'could not read the tablet {app}',
  'lastError.send': 'could not send changes to {provider}',
  'lastError.write': 'could not write to the tablet {app}',
  'lastError.remove': 'could not remove from the tablet {app}',
  'lastError.module': '{app} did not sync everything',
  'remove.title': 'Remove What Account Sync Wrote',
  'remove.about': 'Your own events and tasks stay.',
  /** Asked in the host's confirm dialog, so it names what it removes and stands alone (#296). */
  'remove.confirm': 'Remove what Account Sync wrote for {module}? Your own events and tasks stay.',
  'remove.yes': REMOVE_LABEL,
  /** What a removal did, as the screen's notice (#423). */
  'remove.done': '{module}: removed {count} {things} Account Sync wrote.',
  'remove.problem': '{module}: {count} of what Account Sync wrote did not go. Try again.',
  /** While a removal runs, the title bar says it, never «Syncing…»; one pressed during a pass waits for it (#685). */
  'remove.running': 'Removing…',
  /** In the progress area, after the running pass's step, so the form never moves (#685). */
  'remove.waiting': '{step}; then removing from the tablet {app}',
  'remove.waitingAlone': 'Removing from the tablet {app} starts when this sync ends.',
  cancel: CANCEL_TEXT,
  'account.title': '{provider} Account',
  /** A connected service names its account, never any part of its secret (#433). */
  'signIn.as': 'Connected as {account}',
  'signIn.in': 'Connected',
  'signIn.out': 'Not connected',
  'connect.button': 'Connect',
  'connect.label': 'Connect {provider}',
  /** The Needs state of a provider that cannot connect on the tablet yet (#256, #487). */
  'connect.what': '{provider} is not connected',
  'connect.google.unavailable':
    'Connecting Google on the tablet is not ready yet. Todoist and iCloud connect here.',
  /** The form «Connect» opens (#487): typed on the tablet, saved only on the tablet. */
  'connect.title': 'Connect {provider}',
  'connect.save': 'Connect',
  'connect.saving': 'Connecting…',
  /** Todoist's token comes from the phone through Import & Export's one-time page (#714, D173 B). */
  'connect.todoist.step.open':
    'On the tablet, open Import & Export > Settings > Connect an Account > Todoist for Account Sync.',
  'connect.todoist.step.send':
    'Scan its code with your phone, paste your Todoist API token on the page and press Send.',
  'connect.todoist.step.back': 'Come back to these Settings. Account Sync takes the token when they open.',
  /** A personal Todoist token has no revoke call, so Sign Out cannot end it at Todoist (#714). */
  'connect.todoist.reset':
    'Sign Out deletes the token from this tablet only. To stop it working, reset it in Todoist > Settings > Integrations > Developer.',
  'connect.dropProblem': 'The {provider} sign-in sent from the phone did not read, so it was deleted. Send it again from Import & Export.',
  'connect.icloud.appleId': 'Apple ID',
  'connect.icloud.appSpecific': 'App-Specific Password',
  'connect.icloud.about':
    'Make an app-specific password at account.apple.com, under Sign-In and Security. Your Apple ID password does not work here.',
  'connect.empty': 'Fill in every field.',
  'connect.icloud.colon': 'An Apple ID holds no colon. Check the Apple ID.',
  'connect.problem': 'The {provider} sign-in was not saved: {reason}',
  'connect.next': 'Saved on this tablet only. The next sync uses it.',
  'signIn.unreadable': 'The sign-in did not read: {reason}',
  'signOut.button': 'Sign Out',
  'signOut.label': 'Sign out of {provider}',
  'signOut.confirm': 'Sign out of {provider}? Account Sync deletes its sign-in from the tablet.',
  'signOut.confirm.todoist':
    'Sign out of Todoist? Account Sync deletes its token from the tablet. To stop the token working, reset it in Todoist > Settings > Integrations > Developer.',
  'signOut.yes': 'Sign Out',
  'signOut.problem': 'The {provider} sign-out did not finish. Try again.',
  'sendTabletOnly.button': 'Send Tablet-Only Items',
  /** The tablet-only notice, said once, at its own setting (#411). */
  'sendTabletOnly.kept.one': '{items} exists only on the tablet. Turn this on to send it to {providers}.',
  'sendTabletOnly.kept.other': '{items} exist only on the tablet. Turn this on to send them to {providers}.',
  'sendTabletOnly.sent.one': '{items} goes to {providers} at the next sync.',
  'sendTabletOnly.sent.other': '{items} go to {providers} at the next sync.',
  /** What the switch does while no pass has counted the items yet, or none is left (#411). */
  'sendTabletOnly.about': 'Turn this on to send {items} that exist only on the tablet to {providers}.',
  'sendTabletOnly.aboutOn': 'Sends {items} that exist only on the tablet to {providers} at each sync.',
  'items.task': 'tasks',
  'items.event': 'events',
  'item.task.one': '{count} task',
  'item.task.other': '{count} tasks',
  'item.event.one': '{count} event',
  'item.event.other': '{count} events',
  'item.entry.one': '{count} entry',
  'item.entry.other': '{count} entries',
  'list.and': '{first} and {last}',
  'module.todo': 'To-Do',
  'module.calendar': 'Calendar',
  'module.digest': 'Digest',
  /** A module's switch, under the group caption that names the module, so the two never repeat (#411). */
  'module.switch': 'Sync {module}',
  'provider.todoist': 'Todoist',
  'provider.google': 'Google',
  'provider.icloud': 'iCloud',
  'provider.ics': 'ICS',
  /** The calendar for events made on the tablet (#29). */
  'defaultCalendar.title': 'Calendar for New Tablet Events',
  'defaultCalendar.none': 'None: keep them on the tablet',
  'defaultCalendar.choice': '{name} ({provider})',
  'defaultCalendar.missing': 'The chosen calendar, not seen in the last sync',
  'defaultCalendar.about': 'A new event made on the tablet goes to this calendar at the next sync, while Send Tablet-Only Items is on.',
  'defaultCalendar.waiting': 'Sync once to list the Google and iCloud calendars.',
  'ics.caption': 'ICS Feeds',
  'ics.empty': 'No ICS feed yet.',
  'ics.field': 'Feed address, https:// or webcal://',
  'ics.add': 'Add Feed',
  'ics.remove': REMOVE_LABEL,
  'ics.removeLabel': 'Remove {name}',
  'ics.invalid': 'This is not a feed address. Use one that starts with https:// or webcal://.',
  'ics.off': 'Turn on Calendar and ICS to add or remove a feed.',
  'ics.full': 'Account Sync keeps at most {max} feeds. Remove one to add another.',
  /** The «Todoist Titles» page (#681): which Todoist fields a To-Do title shows, and how. */
  'titles.title': 'Todoist Titles',
  'titles.marks': 'Todoist Titles: Marks',
  'titles.discard': 'Discard changes that were not saved?',
  'titles.discard.yes': 'Discard',
  'titles.preview': 'Preview',
  'titles.marks.preview': 'Marks Preview',
  'titles.preview.note': 'Titles change on the tablet with the next sync.',
  'titles.priority': 'Priority',
  'titles.priority.note': 'Typing !!!, !! or ! and a space at the start of a title always sets P1, P2 or P3.',
  'titles.repeat': 'Repeats',
  'titles.comments': 'Comments',
  'titles.attachments': 'Attachments',
  'titles.labels': 'Labels',
  'titles.time': 'Time of Day',
  'titles.timeFormat': 'Time Format',
  'titles.time.24h': '24-hour (14:30)',
  'titles.time.12h': '12-hour (2:30 PM)',
  'titles.parent': 'Subtasks',
  'titles.parent.note': 'A subtask starts with its parent task, cut to a length between the shortest and the longest.',
  'titles.parent.min': 'Shortest Parent Name',
  'titles.parent.max': 'Longest Parent Name',
  'titles.show.p1': 'Show P1',
  'titles.show.p2': 'Show P2',
  'titles.show.p3': 'Show P3',
  'titles.show.repeat': 'Mark Repeating Tasks',
  'titles.show.comments': 'Show Comment Mark',
  'titles.show.attachments': 'Show Attachment Mark',
  'titles.show.labels': 'Show Labels in Titles',
  'titles.show.time': 'Show Time of Day',
  'titles.show.parent': 'Show Parent Task',
  'titles.count.comments': 'Show How Many Comments',
  'titles.count.attachments': 'Show How Many Attachments',
  'titles.field.p1': 'P1 mark',
  'titles.field.p2': 'P2 mark',
  'titles.field.p3': 'P3 mark',
  'titles.field.repeat': 'Repeat Mark',
  'titles.field.comments': 'Comment Mark',
  'titles.field.attachments': 'Attachment Mark',
  'titles.field.labels': 'Label Mark',
  'titles.field.separator': 'Separator',
  'titles.field.cut': 'Cut Mark',
  'titles.field.parentLength': 'Parent Name Length',
  'titles.typed': 'These characters are on the keyboard, so typing them at the end of a title reads as this mark.',
  'titles.typed.separator': 'These characters are on the keyboard, so typing them in a title reads as the parent separator.',
  'titles.saved': 'Saved. Titles change on the tablet with the next sync.',
  'titles.refused': 'Not saved: {reason}{more} Titles keep the last saved marks until this is fixed.',
  'titles.refused.more': ' {count} more after this one.',
  'titles.problem.empty': '{first} is empty. Type its characters or turn it off.',
  'titles.problem.same': '{first} and {second} are the same. Change one of them.',
  'titles.problem.contains': '{first} and {second} start the same way, so a title cannot tell them apart. Change one of them.',
  'titles.problem.separator': '{first} is the same as {second}. Change one of them.',
  'titles.problem.length': 'Shortest Parent Name must be 1 or more, and Longest Parent Name at least as long.',
  'titles.restore': 'Restore Defaults',
  'titles.restore.about': 'Brings back every mark Account Sync starts with, the ones in Marks too.',
  'titles.restore.button': 'Restore',
  'titles.restore.confirm': 'Restore the default Todoist title marks? Your own marks are replaced.',
  /** The preview's sample tasks: synthetic, never a real task. */
  'titles.sample.plain': 'Buy milk',
  'titles.sample.p1': 'Book flights',
  'titles.sample.p2': 'Renew passport',
  'titles.sample.p3': 'Sort photos',
  'titles.sample.repeat': 'Water the plants',
  'titles.sample.comments': 'Call the bank',
  'titles.sample.attachments': 'Sign the lease',
  'titles.sample.subtask': 'Pay with miles',
  'titles.sample.longParent': 'Internationalization workshop plan',
  'titles.sample.all': 'Pack the bags',
  'titles.sample.label': 'travel',
} as const;

export type CopyKey = keyof typeof copy;

/** The keys that come in a `.one` and an `.other` form, by their shared stem. */
type PluralStem = CopyKey extends infer K
  ? K extends `${infer Stem}.one`
    ? Stem
    : never
  : never;

/** A copy string with its `{name}` parts filled in. */
export function format(
  key: CopyKey,
  values: Record<string, string> = {},
): string {
  return copy[key].replace(
    /\{(\w+)\}/g,
    (part, name: string) => values[name] ?? part,
  );
}

/**
 * The form of `stem` for `count`, English singular or plural (#411), with `{count}` and `values`
 * filled in: never «task(s)».
 */
export function plural(
  stem: PluralStem,
  count: number,
  values: Record<string, string> = {},
): string {
  const key = `${stem}.${count === 1 ? 'one' : 'other'}` as CopyKey;
  return format(key, {...values, count: String(count)});
}

/** Names joined as a person writes them: «A», «A and B», «A, B and C». */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) {
    return names.join('');
  }
  return format('list.and', {
    first: names.slice(0, -1).join(', '),
    last: names[names.length - 1],
  });
}
