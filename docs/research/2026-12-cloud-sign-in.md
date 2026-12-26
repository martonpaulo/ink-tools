# Supernote Cloud from a program and from an extension: what each needs, and the one try left

Status: current. Research of 2026-12-26 for [#1001](https://github.com/martonpaulo/ink-tools/issues/1001) and
[#967](https://github.com/martonpaulo/ink-tools/issues/967). No account was used and no service was called in this
round. It reads the repository's earlier runs and one public client, then gives the exact steps of the one real try
each issue still needs.

Marks: **[run]** done with the owner's account in an earlier round, which is named; **[read]** in a named source;
**[inference]**.

## Sources

| Source | Version | Read on |
| :--- | :--- | :--- |
| [`2026-12-note-editor-proposal.md` › Supernote Cloud](2026-12-note-editor-proposal.md#supernote-cloud) | the run of 2026-12-15 | 2026-12-26 |
| [`2026-12-browser-extension.md` › Supernote Cloud](2026-12-browser-extension.md#supernote-cloud) | the runs of 2026-12-22 and 2026-12-23 | 2026-12-26 |
| [`security.md` › Ink Pages over Supernote Cloud](../security.md#ink-pages-over-supernote-cloud) and `apps/ink-pages/extension/cloud.js` | `main` at `ecbb141a` | 2026-12-26 |
| [sncloud-swift](https://github.com/altessa-s/sncloud-swift) (MIT): `README.md`, `docs/API.md`, `Sources/snctl/SNCtl.swift`, `Sources/snctl/FileSecrets.swift`, `Package.swift` | commit `2012f7d7a1c686a25a096379e6f5cb9f162290d1` of 2026-12-13, the one `trials/brave-extension/NOTICE.md` pins | 2026-12-26, read as text in a folder of its own; none of its code ran |

## Sign-in is the same for both

- The client asks for a salt, then sends hex(SHA-256(hex(MD5(password)) + salt)). A salt works once **[read]**
  (sncloud-swift `docs/API.md` › Login). A program did it on 2026-12-15 and the extension on 2026-12-22 **[run]**.
- The service may ask for a code sent by email (error `E1760`) **[read]**. It did not ask on 2026-12-22 **[run]**.
- The answer is a token that lasts about 30 days. Its `exp` field gives the end **[read]**.
- The service has no refresh. When the token ends, only the password signs in again **[read]** (sncloud-swift
  `README.md`). So a client keeps the token only, and the owner types the password about once a month. The only other
  way is to keep the password, which [`security.md`](../security.md#ink-pages-over-supernote-cloud) does not allow
  **[inference]**.
- A sign-out answers success, and the service still takes the old token **[run]**, 2026-12-22. So the client's own
  deletion of the token is what ends a session.
- HTTP 401, `E0712` or `E0085` means that the session ended **[read]**. Ink Pages then deletes the token, says «Sign in
  again» and keeps the waiting edits ([`security.md`](../security.md#ink-pages-over-supernote-cloud)). It was tested
  against a stand-in only.

## What differs

| | Program | Extension |
| :--- | :--- | :--- |
| `Origin` header | none is sent | always sent; a rule removes it from requests **[run]** |
| The change notice (a socket.io channel on a host of its own, with a signed handshake) **[read]** | not tried; it sends no `Origin`, so it is likely accepted **[inference]** | refused **[run]**: Brave sends `Origin` on a WebSocket whatever the rule says |
| The web host, `cloud.supernote.com`, which the recycle bin uses | needs the XSRF token from `GET /api/csrf` and its cookie, which a program keeps in its own cookie jar **[read]** | not tried |
| Where the token lives | a file of mode `0600` or the system's secret store; for the try, a throwaway folder | the extension's `sessions` store |

## What a mirror needs from a program

What [#1001](https://github.com/martonpaulo/ink-tools/issues/1001) asks. The device API on `viewer.supernote.com` is
the one the tablets sync through **[read]**.

| Step | Call | Known |
| :--- | :--- | :--- |
| Sign in | as above | works **[run]**, 2026-12-15 |
| List the whole tree | `file/2/files/list_folder` with `recursive: true`: one flat list | **[read]**; its time is not measured |
| Add a PDF to `Document` | `file/3/files/upload/apply`, a `PUT` to the storage link, then `file/2/files/upload/finish`, under `DOCUMENT/Document/` | **[read]**; the same upload of a note works **[run]**, 2026-12-15 and 2026-12-22 |
| Replace a file | a second upload to the same path | keeps the identifier and makes no copy **[run]**, 2026-12-15 |
| Delete a file | `file/3/files/delete_folder_v3` removes the row for good; the web call `file/delete` puts it in the cloud's recycle bin, and `file/recycle/revert` brings it back with its identifiers | **[read]** |
| Make a folder | `file/2/files/create_folder_v2`, which answers with the new identifier | **[read]** |
| Hear the change notice | events of type `FILE-SYN` (`DOWNLOADFILE`, `MODIFYFILE`, `DELETEFILE`, `ADDFOLDER` and others). The queue lives as long as the connection, so a client lists again after each connection | **[read]** |

- A change that a client makes itself is not announced back to that client **[read]**. So the try makes its changes
  on the tablet to hear a notice.
- Whether the tablet keeps a file that the cloud deleted in a bin of its own is not known.
- A delete through the device API cannot be undone. A mirror should delete through the web call, which keeps a way
  back **[inference]**.

## The try for the program

For [#1001](https://github.com/martonpaulo/ink-tools/issues/1001). On the owner's Mac, with the Manta on Wi-Fi and
its cloud sync on, about 40 minutes of agent time. The owner types the password once and does the pen steps. The
tool is `snctl` of sncloud-swift at the pinned commit, the client of the 2026-12-15 run. It builds on macOS only: it
needs `CryptoKit` and `Darwin`. It is third-party code that runs on the Mac, as on 2026-12-15, so read the pinned
commit before a new commit is used.

1. Make a throwaway folder and point `snctl` there, so the token never leaves it:
   ```bash
   T="$(mktemp -d)"; chmod 700 "$T"; export SNCTL_HOME="$T/home"
   git clone https://github.com/altessa-s/sncloud-swift "$T/src"
   git -C "$T/src" checkout 2012f7d7a1c686a25a096379e6f5cb9f162290d1
   swift build --package-path "$T/src" -c release --product snctl
   ```
   Never set `SNCLOUD_WIRE_LOG`: its lines carry the headers and the token.
2. Make three synthetic one-page PDFs, `ink-tools-test-<8 hex>-a.pdf`, `-b.pdf` and `-c.pdf`, and a second version
   of `-a`, all in `$T`.
3. Open a tab in the owner's terminal with `terminal_tab.py` and run `snctl login <account>` there. The owner types
   the password and any emailed code. The agent never sees them.
4. `snctl whoami`: record only the token's end date. That is the session's length.
5. Time the whole tree three times: `time snctl ls / -r > "$T/tree.txt"`. Record the times and the entry count only.
   The list holds the owner's file names and is never committed.
6. In a second tab, start `snctl watch --seconds 900` and keep its output in `$T`.
7. Make the test folders: `snctl mkdir /DOCUMENT/Document/Tests`, if `snctl stat` does not find it, then
   `snctl mkdir /DOCUMENT/Document/Tests/ink-tools-test-<8 hex>`. Record each identifier.
8. Add the three PDFs to `/DOCUMENT/Document/Tests/` with `snctl put`. After the tablet's sync, the owner opens `-a`
   on the Manta.
9. Replace `-a` with its second version. `snctl stat` must give the same identifier and the new hash. The Manta shows
   the new page after its sync.
10. Delete `-b` with `snctl rm`. After the sync, `-b` is gone from the tablet. Then `snctl bin`: by the source, a
    delete through the device API skips the bin. Look in the tablet's Files for a recycle bin that holds it, and only
    read.
11. The owner deletes `-c` on the tablet in Files, with the pen. After its sync, `snctl ls /DOCUMENT/Document/Tests`
    must not list it, and the watch must show `DELETEFILE`.
12. Clean up: `snctl rm` the test subfolder and `-a`, then `snctl logout`, then delete exactly `"$T"`. Leave
    `Document/Tests` only if it held something before step 7.

The note of the result marks each line **[run]**, **[read]** or **[inference]**, and `scripts/public_wording.py`
passes on it.

## The try for the extension

For [#967](https://github.com/martonpaulo/ink-tools/issues/967). The trial page
([`trials/brave-extension`](../../trials/brave-extension/README.md)) keeps its token in the page's memory and
deletes its profile when its tab closes, so it can never hold a session until the service ends it. Ink Pages'
extension, `apps/ink-pages/extension`, keeps the session and handles its end
([#363](https://github.com/martonpaulo/ink-tools/issues/363)), so the try runs there. About 15 minutes of agent time,
on two days about 30 days apart.

1. Start Brave on a new profile in a throwaway folder (`--user-data-dir="$T/profile"`), with Ink Pages' extension
   loaded from the checkout. Keep `$T` until step 5.
2. The owner signs in once in Settings › Supernote Cloud. In the extension's console, print only the date of the
   token's `exp`, never the token.
3. Open the synthetic note that the 2026-12-22 trial left in `Note/Tests`, and close Brave.
4. On or after that date: open the same profile, add one stroke to the note, and save. The page must say «Sign in
   again», and the edit must still wait in the queue. The owner signs in again, the edit is sent, and the Manta shows
   it after its sync.
5. Sign Out, quit Brave, delete exactly `"$T"`, and delete the synthetic note in `Note/Tests`.

## Outcomes

- Stale in [#1001](https://github.com/martonpaulo/ink-tools/issues/1001)'s «Current behavior»: a program with no browser
  was tried with the owner's account on 2026-12-15 (sign-in, replace, the change on the tablet in about 2 s), not only
  with no account. Fixed here, in this note. The issue's text needs the same correction.
- Stale in [#967](https://github.com/martonpaulo/ink-tools/issues/967)'s second criterion: the trial page cannot hold
  a session until it ends, so the try uses Ink Pages' extension, as written above. Fixed here, in this note.
- The mirror should delete through the web call, with a way back, never through the device call. Proposed issue: «Make
  the mirror delete in Supernote Cloud through the recycle bin». Two lines: the device API's delete cannot be undone,
  and the web call keeps the file in the cloud's bin; [#432](https://github.com/martonpaulo/ink-tools/issues/432) takes
  this rule once the try confirms the bin.
- What Ratta says about clients that are not official: nothing to adopt: the owner has not sent the
  [draft](2026-12-ratta-question-draft.md), and this round sends nothing.
- A refresh that keeps the session alive with no password: nothing to adopt: the service has none **[read]**, and
  Ink Tools keeps no password.
