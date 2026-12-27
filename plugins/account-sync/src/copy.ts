import {CANCEL_TEXT, CLEAR_LABEL, REMOVE_LABEL, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, STORAGE_CAPTION} from '@ink-tools/ui-kit/controlsCopy';

/** The preview's sample task: a Todoist link, shown on the tablet as its text and domain (#856). */
const SAMPLE_LINKED_TASK = '[Pack](https://www.example.com/list)';

/** Every user-facing string of Bridge. English only; never inline in components (#93). */
export const copy = {
  title: 'Account Sync',
  /** The two-pane Settings' last sections (#705). */
  'settings.storage': STORAGE_CAPTION,
  /** The Error state's title (#256); the reason is the read's own message. */
  'settings.error': 'Unable to Load the Settings',
  'settings.saveError': 'The change was not saved, so it is lost when Account Sync restarts: {reason}',
  /** What each module does, under its switch while it is off (#411). */
  'about.todo': 'Syncs To-Do with {providers}, both ways.',
  'about.calendar': 'Syncs Calendar with {providers}.',
  // Back to «both ways» once the tablet's send has a caller; drop the second sentence once Connect works (#42).
  'about.digest': 'Saves your {providers} Saved Messages to Digest. {providers} cannot connect on the tablet yet.',
  /** Under the To-Do group when Ink Tools Helper's service is not on (#771). */
  'helper.title': 'Ink Tools Helper',
  'helper.about': 'Optional. Syncs more often while To-Do is open.',
  'helper.install': 'Install…',
  'helper.turnOn': 'Turn On…',
  'helper.installed': 'Installed',
  'helper.downloadStep': 'On a Mac connected to the tablet over ADB, download the newest ink-tools-helper APK from the Ink Tools releases.',
  'helper.installStep': 'In the folder that holds it, run this command:',
  'helper.command': 'Command to install Ink Tools Helper',
  'helper.turnOnStep': 'In the tablet Settings, turn on Ink Tools Helper under Accessibility, and allow it to manage all files.',
  /** The automatic sync's two intervals, pages of the To-Do section (#764). */
  'interval.background': 'Background Interval',
  'interval.background.note': 'How often Account Sync syncs every module that is on while To-Do is not open.',
  'interval.open': 'Interval With To-Do Open',
  'interval.open.note': 'How often Account Sync syncs To-Do while the To-Do app is open, after one sync as it opens. Needs the Ink Tools Helper app.',
  'interval.minutes.one': '{count} minute',
  'interval.minutes.other': '{count} minutes',
  'interval.seconds.one': '{count} second',
  'interval.seconds.other': '{count} seconds',
  'interval.restore': 'Restore Default Intervals',
  'interval.restore.about': '{background} in the background, {open} with To-Do open.',
  'interval.restore.button': 'Restore',
  'status.blocked': 'On, but not running: {reasons}.',
  'status.tried': 'Last tried at {time}.',
  /** The places of the Storage group (#645): the private folder, then the shared folder's. */
  'storage.private': 'Settings and Sign-Ins',
  /** The links and unsent writes that keep a restart from making a task twice (#765). */
  'storage.syncState': 'Sync State',
  'storage.todoistCache': 'Todoist Cache',
  /** What Free removes and what it costs, in its row and its question (#765). */
  'storage.removed': 'Removes the Todoist Cache. Account Sync reads your Todoist tasks again at the next sync.',
  'storage.packs': SHARED_PACKS_LABEL,
  'storage.shared': SHARED_FILES_LABEL,
  /**
   * sync-core's `BlockedReason` codes in words (#295); each follows «On, but not running: », so it
   * holds no colon of its own (#368).
   */
  'reason.device-check-pending': 'the device check runs with the next sync',
  'reason.calendar-signed-out': 'no calendar source is signed in',
  'reason.calendar-none-on': 'no calendar source is turned on',
  'reason.todoist-signed-out': 'Todoist is not connected in Settings',
  'reason.telegram-signed-out': 'Telegram is not connected in Settings',
  /**
   * Why the device check blocks a module, one sentence per kind of probe problem (#417); each
   * follows «On, but not running: », and the provider, table and columns go only to the log.
   */
  'probe.changed': "the tablet's {app} app changed, so {app} sync is paused until Account Sync is updated",
  'probe.silent': "the tablet's {app} app did not answer the device check",
  'probe.refused': "the tablet's {app} app refused the safe test write, so nothing is written",
  'probe.unsafe': "the tablet's {app} app did not keep to the safe test write, so nothing is written",
  'probe.unknown': "the tablet's {app} app did not pass the device check",
  'app.todo': 'To-Do',
  'app.calendar': 'Calendar',
  'app.digest': 'Digest',
  'status.waiting': 'Not synced yet.',
  /** One short line per module, as native Settings states a status (#411): when, then what changed. */
  'status.synced': 'Synced at {time}. {changes}.',
  'status.noChanges': 'No changes',
  'status.added': '{items} added',
  'status.changed': '{items} changed',
  'status.removed': '{items} removed',
  'status.renamed': '{items} renamed',
  'status.listRemoved': 'list {name} removed',
  'status.listArchived': 'list {name} archived',
  'status.unfiled.one': '{count} task now has no list',
  'status.unfiled.other': '{count} tasks now have no list',
  /** A failed or inexact item is named in the log; the status says only that there was one (#411). */
  'status.failed': 'some {things} not synced',
  'status.inPart': 'some {things} synced in part',
  'things.todo': 'tasks',
  'things.calendar': 'events',
  'things.digest': 'entries',
  'sync.button': 'Sync Now',
  'sync.running': 'Syncing…',
  'sync.problem': 'The sync did not start: {reason}',
  'sync.done': 'Synced at {time}.',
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
  /** The service no longer accepts the sign-in (#933): Sync Now cannot help, so it is not offered. */
  'lastError.ended': 'Its sign-in has ended: press Connect Again.',
  'lastError.listFull': 'The {provider} project is full: complete or remove some of its tasks, then Sync Now.',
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
  'signIn.in': 'Connected',
  'connect.button': 'Connect…',
  'connect.label': 'Connect {provider}',
  /** The Needs state of a provider that cannot connect on the tablet yet (#256, #487). */
  'connect.what': '{provider} is not connected',
  'connect.telegram.unavailable':
    'Connecting Telegram on the tablet is not ready yet. Until then, Digest does not sync.',
  /** The form «Connect» opens (#487): typed on the tablet, saved only on the tablet. */
  'connect.title': 'Connect {provider}',
  'connect.save': 'Connect',
  'connect.saving': 'Connecting…',
  /**
   * Todoist and Google connect from the phone through the code their Connect page shows (#714, #770,
   * #788, #791): #770's three steps, the same Wi-Fi first (#779).
   */
  'connect.phone.step.wifi': 'On your phone, join the same Wi-Fi as the tablet.',
  'connect.phone.step.scan': 'Scan the code.',
  'connect.phone.step.allow': 'Sign in and allow all it asks for.',
  /** Google's Connect page in a build with no Google client (#788): a local or test build. */
  'connect.google.unavailable': 'This build of Account Sync cannot connect Google. Install a release build to connect it.',
  /** The token route (#714), kept as the fallback for Todoist. */
  'handover.token.step.copy': 'On your phone, open Todoist > Settings > Integrations > Developer and copy the API token.',
  'handover.token.step.scan': 'Scan this code with the phone camera, or type the address under it.',
  'handover.token.step.paste': 'Paste the token on the page and press Send.',
  'handover.useToken': 'Use an API Token Instead',
  'handover.useSignIn': 'Sign In with {service} Instead',
  /** What the sign-in code opens, under it in place of its long address (#770). */
  'handover.signInCaption': '{service} sign-in page',
  'handover.signInOpen': 'The code works once, for 5 minutes.',
  'handover.open': 'The page stays open for 5 minutes and takes one token.',
  /** The page's states; its other ends are the sign-in's result states (`handover/signInStates.json`). */
  'handover.starting': 'Opening the page…',
  'handover.finishing': 'Finishing the connection with {service}…',
  'handover.noWifi': 'The tablet is not on Wi-Fi. Join the same Wi-Fi as your phone, then press Start Again.',
  'handover.sent': '{service} is connected. The next sync uses it.',
  'handover.refused': 'The token was not valid, so nothing was saved. Press Start Again and paste the whole token.',
  'handover.failed': 'The page could not open, so nothing was saved. Press Start Again.',
  'handover.writeFailed': '{service} answered, but the tablet did not save the connection. Press Start Again.',
  'handover.again': 'Start Again',
  /** The page the phone opens: one field, Send, and what happens to the token (#714). */
  'handover.page':
    '<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Send to Ink Tools</title>' +
    '<style>body{font:18px system-ui,sans-serif;margin:24px;max-width:32em}input,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;margin:8px 0}</style>' +
    '<h1>Send your {service} token</h1><p>Paste the token and press Send. It goes only to your tablet, once.</p>' +
    '<form method="post"><label for="token">{service} token</label><input id="token" name="token" type="password" required autocomplete="off"><button type="submit">Send</button></form>',
  /** The answer to the token or the sign-in the page took (#770): the tablet shows the rest. */
  'handover.done':
    '<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sent to Ink Tools</title>' +
    '<style>body{font:18px system-ui,sans-serif;margin:24px;max-width:32em}</style><h1>Sent to your tablet</h1><p>Look at the tablet to see the result. You can close this page.</p>',
  /** Log Out revokes the Google sign-in at Google first (#788). */
  'connect.google.reset':
    "Log Out asks Google to end Ink Tools' access, then deletes the sign-in from this tablet.",
  /** Log Out revokes the Todoist sign-in at Todoist first (#789); a pasted personal token has no revoke call (#714, #770). */
  'connect.todoist.reset': "Log Out asks Todoist to end Ink Tools' access, then deletes the sign-in from this tablet.",
  /** Under a Todoist sign-in that is a pasted personal token, which has no revoke call (#714, #933). */
  'signIn.pasted': 'A pasted token keeps working after Log Out until you reset it in Todoist > Settings > Integrations > Developer.',
  /** A sign-in the service no longer accepts (#933): the row's value, and its one button. */
  'signIn.ended': 'Sign-in ended',
  'connect.again': 'Connect Again',
  'connect.again.label': 'Connect {provider} again',
  'connect.dropProblem': 'The {provider} sign-in sent from the phone did not read, so it was deleted. Connect it again.',
  'connect.icloud.appleId': 'Apple ID',
  'connect.icloud.appSpecific': 'App-Specific Password',
  'connect.icloud.about':
    'Make an app-specific password at account.apple.com, under Sign-In and Security. Your Apple ID password does not work here.',
  'connect.empty': 'Fill in every field.',
  'connect.icloud.colon': 'An Apple ID holds no colon. Check the Apple ID.',
  'connect.problem': 'The {provider} sign-in was not saved: {reason}',
  'connect.next': 'Saved on this tablet only. The next sync uses it.',
  'signIn.unreadable': 'The sign-in did not read: {reason}',
  'signOut.button': 'Log Out',
  'signOut.label': 'Log out of {provider}',
  /** Log Out's question, two short sentences at most (#933): what stops, by what the service syncs. */
  'signOut.confirm.digest': 'Log out of {provider}? Digest stops saving your messages on this tablet.',
  'signOut.confirm.tasks': 'Log out of {provider}? Your tasks stop syncing on this tablet.',
  'signOut.confirm.events': 'Log out of {provider}? Your events stop syncing on this tablet.',
  'signOut.yes': 'Log Out',
  'signOut.problem': 'The {provider} log-out did not finish. Try again.',
  /**
   * A revoke that failed (#770): the tablet is logged out, the service still lists the access. One
   * line, shown after Log Out only when the revoke did not go through: no network, or a sign-in of
   * the earlier client (#789). Its menu
   * path is Todoist's; Google's is `signOut.notRevoked.google` (`REVOKE` in secretStore.ts). The line goes
   * with the next settings write, so the Connect page and the Log Out question say it too.
   */
  'signOut.notRevoked': "Logged out on this tablet. To end Ink Tools' access to {provider}, remove it in {provider} > Settings > Integrations.",
  /** Google's place for it, when its revoke failed (#788). */
  'signOut.notRevoked.google':
    "Logged out on this tablet. To end Ink Tools' access to Google, remove it at myaccount.google.com/connections.",
  'sendTabletOnly.button': 'Send Tablet-Only Items',
  /** The tablet-only notice, said once, at its own setting (#411). */
  'sendTabletOnly.kept.one': '{items} exists only on the tablet. Turn this on to send it to {providers}.',
  'sendTabletOnly.kept.other': '{items} exist only on the tablet. Turn this on to send them to {providers}.',
  'sendTabletOnly.sent.one': '{items} goes to {providers} at the next sync.',
  'sendTabletOnly.sent.other': '{items} go to {providers} at the next sync.',
  /** What the switch does while no pass has counted the items yet, or none is left (#411). */
  'sendTabletOnly.about': 'Turn this on to send {items} that exist only on the tablet to {providers}.',
  'sendTabletOnly.aboutOn': 'Sends {items} that exist only on the tablet to {providers} at each sync.',
  /** Test Mode's rows in the Developer Tools (#768); `{name}` is the test project and calendar name. */
  'test.mode': 'Test Mode',
  /** The Test Mode row's value in the Developer Tools. */
  'test.page.on': 'On',
  'test.page.off': 'Off',
  'test.mode.about': 'Turn this on to sync only «{name}» in Todoist and Calendar. Your own tasks and events are then not read.',
  'test.mode.aboutOn': 'To-Do and Calendar sync only «{name}». Your own tasks and events are not read.',
  'test.banner': 'Test Mode is on. Only «{name}» syncs. Turn it off in Developer Tools.',
  'test.send.todo': 'Send Tablet-Only Tasks',
  'test.send.calendar': 'Send Tablet-Only Events',
  /** A send switch whose module is off; `{switch}` is that module's own switch, «Sync Calendar». */
  'test.send.off': 'Turn on {switch} to use this.',
  /** Under Fill, Clear or Forget while it waits for a sync that runs, then runs. */
  'test.running': 'Starts when the current sync ends, then runs.',
  'test.fill': 'Fill Test Project',
  'test.fill.about': 'Adds {tasks} to «{name}» in Todoist, and makes the project if it is missing.',
  'test.fill.button': 'Fill',
  'test.fill.done': 'Added {tasks}. The next sync brings them to the tablet.',
  'test.fill.partial': 'Added {tasks}; {failed} failed. Logs shows why.',
  'test.clear': 'Clear Test Project',
  'test.clear.about': 'Deletes every task in «{name}» in Todoist. No other task changes.',
  'test.clear.button': CLEAR_LABEL,
  'test.clear.confirm':
    'Delete every task in «{name}» in Todoist? The next sync also removes them from the tablet. This cannot be undone.',
  'test.clear.yes': 'Delete Tasks',
  'test.clear.done': 'Deleted {tasks}. The next sync removes them from the tablet.',
  'test.clear.partial': 'Deleted {tasks}; {failed} failed. Logs shows why.',
  'test.forget': 'Forget Sync State',
  /** `{mode}` is `test.in.test` or `test.in.normal`: which sync state Forget acts on. */
  'test.forget.about': 'Forgets what Account Sync linked {mode}. The next sync reads everything again and makes no duplicates.',
  'test.forget.button': 'Forget',
  'test.forget.confirm': 'Forget what Account Sync linked {mode}? The next sync reads everything again.',
  'test.forget.yes': 'Forget Sync State',
  'test.forget.done': 'Forgotten. The next sync reads everything again.',
  'test.in.test': 'in Test Mode',
  'test.in.normal': 'for your own accounts',
  /** A Fill, Clear or Forget that did not run or did not finish; the log keeps each reason. */
  'test.failed': '{action} did not run: {reason}.',
  'test.last': 'Last Sync',
  'test.last.none': 'No sync since Account Sync started.',
  'test.last.test': 'Test Mode',
  'test.last.normal': 'Your own accounts',
  'test.last.value':
    '{mode}, {time}: {added} added, {changed} changed, {removed} removed, {failed} failed. It took {seconds} s and used {requests} of the {limit} Todoist requests allowed per 15 minutes.',
  /** «Verify Sync» in the Developer Tools (#790): counts only, never a task's text. */
  'verify.title': 'Verify Sync',
  'verify.about': 'Compares Todoist with To-Do, changes nothing on either, and saves the counts to EXPORT.',
  'verify.button': 'Verify',
  'verify.running': 'Verifying…',
  'verify.done':
    '{service} on Todoist, {tablet} in To-Do. {matched} matched, {duplicates} duplicated, {missingOnTablet} missing in To-Do, {missingOnService} missing on Todoist. {differ}',
  'verify.same': 'No field differs.',
  'verify.differ': 'Differ: {kinds}.',
  'verify.saved': 'Saved to EXPORT/{file}.',
  'verify.unsaved': 'The file was not saved: {reason}.',
  'diagnostics.title': 'Copy Diagnostics',
  'diagnostics.about': 'Copies what each module needs and its last run, for a bug report. No account, token or task text.',
  'verify.kind.title': 'title',
  'verify.kind.completed': 'done state',
  'verify.kind.parent': 'parent',
  'verify.kind.list': 'list',
  'verify.kind.dueDate': 'due date',
  'verify.kind.dueTime': 'due time',
  'verify.kind.recurrence': 'repeat',
  /** «Remove What Account Sync Wrote» in Test Mode (#768): To-Do removes only the test project's tasks. */
  'remove.aboutTest': 'In Test Mode, this removes only the tasks in «{name}».',
  'remove.testOff': 'Turn off Test Mode to remove these rows.',
  'items.task': 'tasks',
  'items.event': 'events',
  'item.list.one': '{count} list',
  'item.list.other': '{count} lists',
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
  'provider.telegram': 'Telegram',
  /** The calendar for events made on the tablet (#29). */
  'defaultCalendar.title': 'Calendar for New Tablet Events',
  'defaultCalendar.none': 'None: keep them on the tablet',
  'defaultCalendar.choice': '{name} ({provider})',
  'defaultCalendar.missing': 'The chosen calendar, not seen in the last sync',
  'defaultCalendar.about': 'A new event made on the tablet goes to this calendar at the next sync.',
  'defaultCalendar.waiting': 'Sync once to list the Google and iCloud calendars.',
  'ics.caption': 'ICS Feeds',
  'ics.empty': 'No ICS feed yet.',
  'ics.count.one': '{count} feed',
  'ics.count.other': '{count} feeds',
  'ics.none': 'None yet',
  'ics.offValue': 'ICS is off',
  'ics.field': 'Feed address, https:// or webcal://',
  'ics.add': 'Add Feed',
  'ics.remove': REMOVE_LABEL,
  'ics.removeLabel': 'Remove {name}',
  'ics.invalid': 'This is not a feed address. Use one that starts with https:// or webcal://.',
  'ics.off': 'Turn on Calendar and ICS to add or remove a feed.',
  'ics.full': 'Account Sync keeps at most {max} feeds. Remove one to add another.',
  /** The «Task Titles» page (#681): which Todoist fields a To-Do title shows, and how. */
  'titles.title': 'Task Titles',
  'titles.priority': 'Priority',
  'titles.priority.note': 'Typing !!!, !! or ! and a space at the start of a title always sets High, Medium or Low Priority.',
  'titles.repeat': 'Repeats',
  'titles.comments': 'Comments',
  'titles.attachments': 'Attachments',
  'titles.labels': 'Labels',
  'titles.time': 'Time of Day',
  'titles.timeFormat': 'Time Format',
  'titles.time.24h': '24-hour (14:30)',
  'titles.time.12h': '12-hour (2:30 PM)',
  /** Time of Day's row value, a sample time in its format (#779). */
  'titles.time.value.24h': '14:30',
  'titles.time.value.12h': '2:30 PM',
  'titles.parent': 'Subtasks',
  'titles.parent.note': 'A subtask starts with its parent task, cut to a length between the shortest and the longest.',
  'titles.parent.lengthChoice': '{min} to {max} characters',
  'titles.parent.sample': 'Parent {separator} Subtask',
  'titles.show.p1': 'High Priority',
  'titles.show.p2': 'Medium Priority',
  'titles.show.p3': 'Low Priority',
  'titles.show.repeat': 'Mark Repeating Tasks',
  'titles.show.comments': 'Show Comment Mark',
  'titles.show.attachments': 'Show Attachment Mark',
  'titles.show.labels': 'Show Labels in Titles',
  'titles.show.time': 'Show Time of Day',
  'titles.show.parent': 'Show Parent Task',
  'titles.count.comments': 'Show How Many Comments',
  'titles.count.attachments': 'Show How Many Attachments',
  'titles.field.p1': 'High Priority Mark',
  'titles.field.p2': 'Medium Priority Mark',
  'titles.field.p3': 'Low Priority Mark',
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
  'titles.off': 'Off',
  /** A symbol cell while its mark is off (#779). */
  'titles.offReason': 'Turn on {mark} to choose its mark.',
  'titles.choose.symbol': '{symbol} as {field}',
  'titles.default': 'Default',
  'titles.restoreOne': 'Restore Default',
  'titles.restoreOne.label': 'Restore Default, {value}',
  'titles.problem.empty': '{first} is empty. Choose its characters or turn it off.',
  'titles.problem.same': '{first} and {second} are the same. Change one of them.',
  'titles.problem.reserved': 'Typing {symbol} and a space always sets {level}, so {first} cannot use it.',
  'titles.problem.contains': '{first} and {second} start the same way, so a title cannot tell them apart. Change one of them.',
  'titles.problem.separator': '{first} is the same as {second}. Change one of them.',
  'titles.problem.length': 'Parent Name Length must start at 1 or more and end at least as long. Choose one of the lengths.',
  'titles.restore': 'Restore Defaults',
  'titles.restore.about': 'Brings back every mark Account Sync starts with.',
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
  'titles.sample.all': SAMPLE_LINKED_TASK,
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
