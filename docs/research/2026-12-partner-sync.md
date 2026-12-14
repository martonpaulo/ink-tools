# Supernote Partner 2.6.2: how the desktop app syncs To-Do, Calendar and Digest

Status: research for [#760](https://github.com/martonpaulo/ink-tools/issues/760), 2026-12-09.
Read-only study of the app bundle. The app was never run, never signed in, and no network traffic
was watched. The tablet was not touched.

Target: Supernote Partner for macOS 2.6.2 (build 288, bundle id `com.ratta.supernote`), the copy in
`/Applications`. The app logic is one compiled Dart library, `App.framework/Versions/A/App`
(SHA-256 `605139a91c8d61cb300a21b106d22462363cef672c3c20128c020b320d032391`). Vendor material stays
out of the repository, so each citation gives a Dart library path, a symbol or a short log text,
not the code.

Marks:

- **[observed]**: observed in the app bundle 2.6.2: a library path, a symbol, a log text, an SQL
  text or a route the bundle holds.
- **[documented]**: the vendor's public page, or a fact this repository already records with its
  own mark ([`../supernote.md`](../supernote.md), [`2026-11-digest-provider.md`](2026-11-digest-provider.md)).
- **[inference]**: reasoned from the above, not seen running.

Limit of this study: names, routes, log texts and SQL texts were read; the order of statements
inside a function was not. So every rule below that maps a decision to an action is an inference
from names, and says so.

## Contents

- [Answer in short](#answer-in-short)
- [To-Do](#to-do)
- [Calendar](#calendar)
- [Digest](#digest)
- [Differences from Account Sync](#differences-from-account-sync)
- [What to adopt](#what-to-adopt)
- [Leads for «To-Do Sync Failed»](#leads-for-to-do-sync-failed)
- [What this study could not establish](#what-this-study-could-not-establish)
- [Sources](#sources)

## Answer in short

- **To-Do goes through Supernote Cloud only.** The app never talks to the tablet for To-Do. It
  keeps its own SQLite copy, syncs it with the cloud's `/file/schedule/*` routes, and listens on a
  cloud push socket for «sync now» [observed].
- **The To-Do record is the tablet's record.** The app uses the same field names as the tablet's
  `tasks_table` and `task_group_table`, and the same status words `needsAction` and `completed`
  [observed].
- **The sync is a two-pass diff with named reasons.** Lists first, then tasks. Each row gets one
  action (`INSERT_NET`, `UPDATE_NET`, `DELETE_NET`, `INSERT_LOCAL`, `UPDATE_LOCAL`, `DELETE_LOCAL`,
  `NO_CHANGE`) with a reason such as `net_not_exist_and_local_has_change` or
  `net_not_exist_and_local_deleted_or_synced` [observed]. The reasons say that `hasSync` decides
  whether a row missing from the cloud is uploaded or removed, and that three timestamps
  (`lastModified`, `sortTime`, `plannedSortTime`) are compared one by one [inference].
- **The cloud keeps deletes as marks.** A reason `net_marked_deleted` exists, and the local copy
  removes deleted rows after a successful pass [observed names; inference for the order].
- **Partner 2.6.2 has no Calendar.** Its `flutter_calendar` module is the To-Do app. No event
  field, event table or event route is in the bundle [observed]. Nothing to adopt.
- **Digest goes through Supernote Cloud too**, with the tablet's own `knowledge` columns plus the
  same sync columns the tablet keeps. A change is found by comparing an MD5 of the entry with the MD5
  of the last synced copy [observed].

## To-Do

### Route

- Cloud routes, under the Supernote Cloud host (`https://cloud.supernote.com`; a `.cn` host for
  China) [observed]:
  - tasks: `/file/schedule/task`, `/file/schedule/task/` (with an id after it),
    `/file/schedule/task/all`, `/file/schedule/task/list`;
  - lists: `/file/schedule/group`, `/file/schedule/group/` (with an id after it),
    `/file/schedule/group/all`.
- The read is paged with tokens: the bundle holds `maxResults`, `nextPageTokens` and
  `nextSyncToken` [observed]. That `/all` returns a page and a token for the next delta is
  [inference].
- Response models `InsertTaskResponse`, `InsertTaskListResponse`, `TasksResponse` and
  `TaskGroupListResponse` (`flutter_calendar/data/source/net/models/task_models.dart`), and a method
  `updateScheduleTaskList` [observed]. That `/task/list` is the batch update (the log
  `SyncTaskUseCase updateNetTask batch i:`) and the trailing-slash routes are deletes by id is
  [inference].
- A push channel: `flutter_calendar/data/source/net/socket_io_datasource.dart`,
  `SocketIoListener`, a `STARTSYNC` message, a `ratta_ping` keep-alive, and the host
  `https://win-wss-file.supernote.com` [observed]. So another client's change makes the app sync
  [inference].
- No USB or local network route for To-Do: the To-Do module's data sources are only
  `database/db_datasource.dart`, `net/net_datasource.dart` and `net/socket_io_datasource.dart`
  [observed]. The tablet and the app meet only in the cloud [inference].
- Before a pass: `SyncDataUseCase skip sync: device not bound` and `SyncDataUseCase debounce 3s
  then executeSync` [observed]. So the app syncs To-Do only when the account has a bound device,
  and groups quick edits into one pass three seconds later [inference].

### Records and fields

- Local store: a SQLite database `calendar_db.sqlite` with tables `task` and `task_group`
  (`flutter_calendar/data/source/database/db/tables.dart`) [observed].
- Task fields: `taskId`, `taskListId`, `title`, `detail`, `lastModified`, `recurrence`,
  `isReminderOn`, `status`, `importance`, `dueTime`, `completedTime`, `links`, `deleted` and
  `isDeleted`, `hasSync`, `sort`, `sortCompleted`, `sortTime`, `plannedSort`, `plannedSortTime`
  [observed]. These are the tablet's `tasks_table` columns [documented: the descriptor in
  `packages/sn-adapter/src/internals/descriptor.json`]. Which of `deleted` and `isDeleted` is the
  local column and which the cloud field is [inference: `isDeleted` on the cloud].
- List fields: `taskListId`, `userId`, `title`, `lastModified`, `createTime`, and the same delete
  and sync flags; the entity prints as `TaskGroupEntity{ userId: …` [observed].
- Status words `needsAction` and `completed` [observed], as on the tablet [documented].
- `links`: a use case `CheckTodoLinkUseCase` reads a page target (`destPageNum`) and the keys
  `appName`, `fileId`, `filePath`, `pageId`, `page` are present [observed]. So the app opens the
  note page of a task made from a lasso, from the same `links` JSON the tablet writes [inference].
- A planner view orders tasks of a day (`MoveSortPlanTaskUseCase`, `dayTaskList`,
  `sortPlannerTask`) with `plannedSort` and `plannedSortTime` [observed].

### Conflicts, deletes and repeated items

The sync runs `SyncDataUseCase`: `_syncTaskGroup` first, then «success, go syncTask», then
`_syncTask`, then «success, cleanup then finish» (`flutter_calendar/domain/usecases/sync_data_usecase.dart`)
[observed]. Lists and tasks each run two checks, `checkNet2LocalData` and `checkLocal2NetData`, and
log one action and one reason per row [observed]. The reasons in the bundle [observed]:

| Reason | Likely action [inference] |
| :--- | :--- |
| `local_not_exist` | cloud row not in the local copy: `INSERT_LOCAL` |
| `net_marked_deleted` | the cloud holds the row as deleted: delete it locally |
| `local_deleted` | deleted locally: `DELETE_NET` |
| `both_exist_and_not_deleted` | compare times, below |
| `net_not_exist_and_local_has_change` | local row with `hasSync = 0` missing from the cloud: `INSERT_NET` |
| `net_not_exist_and_local_deleted_or_synced` | local row deleted, or with `hasSync = 1`, missing from the cloud: `DELETE_LOCAL` |
| `net_not_exist_and_local_not_deleted` | the same check, logged in another branch |
| `server_not_exist_and_local_not_deleted`, `server_not_exist_and_local_deleted_or_synced` | the same two cases for lists |
| `net_newer_local`, `same_lastModified` | `lastModified` decides title, detail, due, status |
| `local_sort_newer_local`, `net_sort_newer_local` | `sortTime` decides `sort` |
| `local_planned_sort_newer_local` | `plannedSortTime` decides `plannedSort` |
| `all_times_equal` | `NO_CHANGE` |
| `no_corresponding_task_group` | a task whose `taskListId` names no list |

Log texts `lastModified  is equals`, `sortTime  is equals` and `plannedSortTime  is equals` sit
beside these [observed]. So:

- **Conflict:** per timestamp, not per field. The newer `lastModified` takes the content; `sortTime`
  and `plannedSortTime` decide the two orders on their own [inference].
- **`hasSync` is the upload flag.** `0` means «changed here, send it»; a row with `1` that the cloud
  no longer has is removed locally [inference from the two `net_not_exist_*` reasons]. This matches
  the tablet: a row the native sync wrote has `hasSync = 1` [documented, `../supernote.md`].
- **Delete:** a soft delete locally, a mark on the cloud. After a pass the app clears local deleted
  rows (`localDeleteTasks`, `cloudDeletedTasks`, «cleanup then finish») [observed names]. The tablet
  does the same: a row set to `deleted = 1` was gone 17 minutes later [documented, measured,
  `../supernote.md`, [#680](https://github.com/martonpaulo/ink-tools/issues/680)].
- **Repeated item:** rows are matched by `taskId` and `taskListId` only. No match by title or
  content is in the bundle [inference: no such reason or log]. The cloud insert answers with an id
  (log `SyncTaskGroupUseCase addServerData response taskId:`, and a method `updateTaskGroupId`)
  [observed]. Whether the cloud keeps the client's id or gives a new one is not established.
- **Orphan task:** a task whose list is missing has its own reason, `no_corresponding_task_group`
  [observed]. What the app then does (skip, move to no list, or delete) is not established.

## Calendar

- `flutter_calendar` is the To-Do module: its library paths are all To-Do pages, task and task
  group entities, and a `ToDoService` (`flutter_calendar/export/to_do_service.dart`) [observed].
- The bundle has none of the tablet's event fields (`eventId`, `calendarId`, `isAllDay`,
  `startDate`, `recurringEventId`, `originalStartTime`) and no event route [observed].
- So Partner 2.6.2 does not sync the tablet's Calendar [inference from absence]. The 2.6.x release
  notes say nothing on Calendar [documented, support page].
- Route, records, conflicts and deletes: none to report.

## Digest

### Route

- Cloud routes for entries (`summary`): `file/add/summary`, `file/update/summary`,
  `file/delete/summary`, `file/query/summary`, `file/query/summary/id`, `file/query/summary/hash`,
  `file/download/summary`, `file/upload/apply/summary`; for collections (`summary/group`) and tags
  (`summary/tag`): add, update, delete and query [observed].
- Library `knowledge_base/sync/…`: a full sync (`all_entity/full_task.dart`), delta syncs for entries
  and collections (`knowledge_delta_sync_task.dart`, `knowledge_base_delta_sync_task.dart`) and an
  auto sync handler [observed]. No local link to the tablet for Digest [inference, as for To-Do].

### Records and fields

- Local `knowledge` table, from the app's own insert [observed]: `service_id`, `content`,
  `knowledge_base_unique_attribute`, `source_type`, `source_path`, `source_page`, `metadata`,
  `comment_str`, `comment_handwrite_name`, `comment_conflict_handwrite_name`,
  `handwrite_inner_name`, `data_m_d5`, `last_sync_data_m_d5`, `handwrite_m_d5`,
  `last_sync_handwrite_m_d5`, `state`, `sync_state`, `creation_time`, `last_modified_time`,
  `sync_lock`, `pending_sync`, and `sort_page` added later.
- Local `knowledge_base` table: `unique_attribute`, `service_id`, `name`, `description`,
  `data_m_d5`, `last_sync_data_m_d5`, `state`, `sync_state`, `creation_time`,
  `last_modified_time`, `sync_lock`, `pending_sync` [observed].
- These are the tablet's columns, plus `comment_conflict_handwrite_name` [documented,
  `2026-11-digest-provider.md` › 4].
- Cloud model fields include `uniqueIdentifier`, `parentUniqueIdentifier`, `sourceType`,
  `sourcePath`, `sourcePage`, `metadata`, `commentStr`, `commentHandwriteName`, `handwriteMd5`,
  `isSummaryGroup`, `creationTime`, `lastModifiedTime`, `tags`, `author` [observed]. So a Digest
  entry's cloud identity is its unique identifier [inference].

### Conflicts, deletes and repeated items

- **Change:** the app stores an MD5 of the entry (`genKnowledgeMd5`, `genKnowledgeBaseMd5`) and the
  MD5 of the last synced copy; a change in `metadata` updates the MD5 at once
  (`UPDATE knowledge SET metadata = ?, data_m_d5 = ?`) [observed]. So an entry differs from the cloud
  when its MD5 differs from `last_sync_data_m_d5`, and `metadata` counts as content [inference].
- **Conflict:** messages `digest_conflict_conflict_file`, `digest_conflict_handwriting_filer` and
  «This digest has been changed.», and the column `comment_conflict_handwrite_name` [observed]. So a
  handwritten comment changed on both sides keeps both files [inference].
- **Delete:** `state` and the lookup `getKnowledgeByUniqueIdIncludeDeleted` [observed]. The tablet
  marks a deleted entry with `state = 1` [documented]. So a deleted entry stays as a row, and a
  lookup by identifier can find it [inference]. The 2.6.x notes fix «a deleted Digest entry that
  could not be imported again» [documented, support page].
- **Repeated item:** `checkKnowledgeUniqueConflictForLocal` and the error «Cannot create knowledge
  base: unique identifier exists but name is empty» [observed]. The identifier is the duplicate
  key [inference].

## Differences from Account Sync

Each line: the rule in Partner, the rule in Account Sync, and the file it touches.

### To-Do

1. **Ids are deterministic in Account Sync.** A task pulled from the service always gets
   `inktoolsrt<service id>`, and a task pulled again revives its old deleted row with that id
   (`plugins/account-sync/src/deviceStores.ts`, `serviceTaskId`, `create`). Partner keeps a cloud
   delete as a mark (`net_marked_deleted`) and matches by `taskId` only [observed]. So a revived id
   can meet its own cloud delete mark [inference].
2. **A removed list leaves its tasks behind.** `removeList` soft-deletes the `task_group_table` row
   and leaves the tasks with its `taskListId` (`deviceStores.ts`, `removeList`;
   `packages/sync-core/src/tasks.ts`, `syncLists`). Partner has a named case for a task with no list
   (`no_corresponding_task_group`) [observed].
3. **A purged row reads as an error.** The native sync clears a `deleted = 1` row after a pass
   [documented; observed names in Partner]. Account Sync treats a linked row missing from the table
   as an error and keeps the link, never as a delete (`packages/sync-core/src/tasks.ts`, «device row
   missing from the list»). A tablet delete that is uploaded and cleared before Account Sync reads
   it then fails every pass [inference].
4. **Empty due and completion times.** The native insert fills `dueTime` and `completedTime` with
   `0` (descriptor `insertDefaults`), and Account Sync's insert does the same. Its update and its
   revive write `NULL` for an open task with no due date (`packages/sn-adapter/src/internals/todo.ts`,
   `todoTaskToRow`). Partner reads these as numbers [inference: no null case in the bundle].
5. **One timestamp, not three.** Partner compares `lastModified`, `sortTime` and
   `plannedSortTime` one by one [inference from reasons]. Account Sync merges by field against a
   saved fingerprint and breaks a tie by `modified` alone, and sets `sortTime` and
   `plannedSortTime` only at insert (`sync-core/src/tasks.ts`; `sn-adapter/src/internals/rules.ts`,
   `insertNow`). Account Sync never changes the order, so this costs nothing today [inference].
6. **Tie rule.** Partner on equal `lastModified` logs `same_lastModified` and takes no action
   [inference]. Account Sync takes the service's value on a tie (`sync-core/src/tasks.ts`). Both
   leave the tablet row alone when nothing changed; no change needed.
7. **Match by content.** Account Sync's repair matches rows by list, title and due time, and
   soft-deletes «twins» (`deviceStores.ts`, `repairTasks`). Partner has no content match
   [inference]. This is Account Sync's own repair of its earlier rows, not a native rule.

Rules that match: `hasSync = 0` on every write, soft delete by `deleted = 1` with `hasSync = 0`,
lists before tasks, the status words, and `links` left as the tablet wrote it.

### Calendar

None: Partner 2.6.2 has no Calendar sync.

### Digest

1. **A deleted entry does not count.** Account Sync counts an entry by its identifier and updates it
   when the count is above 0 (`plugins/account-sync/src/digestStore.ts`, `write`). Partner looks up
   identifiers «include deleted» [observed], but the count and update URIs a plugin calls skip
   `state = 1` rows [source, [#763](https://github.com/martonpaulo/ink-tools/issues/763)]. So an entry the owner deleted is never updated in place; a
   later change to its source inserts it again as a new entry. No change needed.
2. **`metadata` is content.** Partner hashes `metadata` with the entry [observed]. Account Sync
   writes only `unique_identifier` in it (`packages/sn-adapter/src/internals/digest.ts`,
   `toDigestInsert`). Keep it stable: a changed `metadata` is an upload. No change needed today.

## What to adopt

- **To-Do:** differences 1 to 4 are worth acting on. 1 to 3 are also leads for
  [#676](https://github.com/martonpaulo/ink-tools/issues/676); 4 is cheap and keeps the row in the
  native shape. 5 to 7: nothing to adopt.
- **Calendar:** nothing to adopt.
- **Digest:** difference 1 is worth a check before the Saved module of
  [#42](https://github.com/martonpaulo/ink-tools/issues/42) ships. 2: nothing to adopt.

## Leads for «To-Do Sync Failed»

The tablet's notice is investigated in [#676](https://github.com/martonpaulo/ink-tools/issues/676).

Leads to check in the tablet log, most likely first [inference]:

1. A task row whose `taskId` the cloud holds as deleted (difference 1), sent again as new.
2. A task whose `taskListId` names a list that is deleted or unknown (difference 2).
3. A `NULL` `dueTime` or `completedTime` in an upload (difference 4).
4. The «twin» pattern of [#212](https://github.com/martonpaulo/ink-tools/issues/212): if the cloud
   answers an insert with its own id, a local row that keeps Account Sync's id and gets
   `hasSync = 0` again on each write is sent again, and the cloud copy comes back as a new row.

The tablet log should name the failing row by `taskId` or `taskListId`; the Partner reason names
above are a guide to what the tablet's own sync may log, not a proof that it uses the same words.

## What this study could not establish

- The statement order inside the sync functions, so every reason-to-action mapping above is an
  inference.
- Whether the cloud keeps the client's `taskId` and `taskListId` or assigns its own.
- What happens to a task under `no_corresponding_task_group`.
- The HTTP method and body of each route, and whether `isDeleted` is a number, a boolean or a word.
- Whether the tablet's To-Do and Digest apps use the same rules; they are separate Android apps.

## Sources

- The app bundle of Supernote Partner 2.6.2 for macOS, outside the repository:
  `Contents/Frameworks/App.framework/Versions/A/App`; libraries
  `flutter_calendar/domain/usecases/sync_data_usecase.dart`,
  `flutter_calendar/data/source/database/db/tables.dart`,
  `flutter_calendar/data/source/net/models/task_models.dart`,
  `flutter_calendar/data/source/net/socket_io_datasource.dart`,
  `knowledge_base/sync/core/repo/local_repo.dart`, `knowledge_base/sync/entity/…`.
- Supernote's support page for the desktop app, updated 2026-12-08:
  <https://support.supernote.com/Tools-Features/supernote-partner-app-for-desktop>.
- [`../supernote.md`](../supernote.md) and [`2026-11-digest-provider.md`](2026-11-digest-provider.md).
