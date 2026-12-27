# Account Sync

`bridge` is this plugin's internal name, kept in its npm package and data folder; the folder is `account-sync` ([#176](https://github.com/martonpaulo/supernote-tools/issues/176)).

A settings-only Supernote plugin with to-do, calendar and digest modules, each opt in. The calendar
module syncs your calendars with the **native** Supernote Calendar, the real one the device already
shows, not a separate calendar inside a plugin.

**Status: Beta.** A settings-only shell with the to-do and calendar modules, each opt in; the modules are tracked in this repository's issues.

## What it will do

- Sign in with its **own** Google account and read every Google calendar. You sign in once on
  the Mac with a `inkctl` command, which hands the token to the tablet; Google's device-code flow
  does not allow the Calendar scopes ([#64](https://github.com/martonpaulo/supernote-tools/issues/64)).
- Connect Todoist and Google Calendar with nothing typed on the tablet: Connect… shows a code, you
  sign in on your phone on the same Wi-Fi, and Account Sync saves the connection at once; Log Out
  ends Ink Tools' access at the service, then deletes it from the tablet
  ([#770](https://github.com/martonpaulo/ink-tools/issues/770), [#788](https://github.com/martonpaulo/ink-tools/issues/788), [#789](https://github.com/martonpaulo/ink-tools/issues/789), [#791](https://github.com/martonpaulo/ink-tools/issues/791)). A pasted Todoist token still works
  ([#714](https://github.com/martonpaulo/ink-tools/issues/714)). An account connected through an older Import & Export stays connected; to
  connect one again, update Account Sync.
- Connect iCloud (CalDAV) and subscribe to ICS feeds.
- Write all of them into the native Calendar through the `com.ratta.supernote.calendar.provider`
  content provider, as `tag=task` rows (which the native Google sync ignores, so no duplication).
- Carry edits made on the tablet back to the source calendar (Google, iCloud), two-way where the
  source allows; ICS subscriptions are read-only.

## Why a plugin, and why its own login

Reuse of the Supernote Calendar app's stored Google session was investigated and **ruled out**: the
device's framework guard blocks a plugin from reading any other app's data, at every file path
including native `Os.open`. A plugin with its own Google login needs none of that and is robust
against firmware changes. The full investigation (privacy-sensitive) lives in the private workbench
research notes.

## Built on

React Native + `sn-plugin-lib`, like every plugin here. Setup is the first issue.
