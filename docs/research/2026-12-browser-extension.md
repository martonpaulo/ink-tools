# Ink Pages as a Brave extension

Status: research of 2026-12-22 for [#965](https://github.com/martonpaulo/ink-tools/issues/965). The owner asked whether an extension can be the whole product, with no program installed. The first trial's code was thrown away; the second is in [`trials/brave-extension`](../../trials/brave-extension/README.md).

Marks: **[run]** done in this round, **[earlier]** done in the [December](2026-12-note-editor-proposal.md#connections) or [local page](2026-12-local-web-page.md) research, **[read]** in a named source, **[inference]**.

Brave with Chromium 159, headless, in throwaway profiles, on a Mac with an M1 and macOS 27.3 and on a laptop with Fedora 45. Tablet: the Manta, on the Mac's cable, read only. The first round used no account; the second, the same day, used the owner's, in a throwaway profile he signed in to by hand.

## Recommendation

**Ink Pages is the extension only, with no program.** Decided by the owner on 2026-12-22, after both proofs passed on macOS: a note replaced in Supernote Cloud with a real account, and one over USB.

**It asks the cloud for changes** when it opens, when it gets the focus and before each save, since the cloud refuses the change notice to an extension.

- The reader runs in the extension with the same result as the native one. Search and a PDF with words work too. The rules of `InkPagesKit` compile, except in two places.
- The three connections decided on 2026-12-21 can each work from an extension: the cloud and USB as they are, Wi-Fi after a change in our plugin.
- What an extension can never give is mostly about the computer's own files and about working with Brave closed. The list is [below](#every-feature).
- A program can join later without changing the page: Brave can start it and talk to it with no open port **[run]**. That removes the need for the guard of the local page.

The small program stays the way out if Ratta closes the cloud to the extension: it sends no `Origin`, so nothing has to be removed.

| | Extension alone | Program alone | Extension, program optional |
| :--- | :--- | :--- | :--- |
| To install | one extension | one program for each system | the extension |
| Open port on the computer | none | one, with a guard | none |
| Same on both systems | yes | two builds | yes |
| Supernote Cloud | proved, fragile | proved | fragile, and the program is the way out |
| Files on the computer | almost none | all | with the program |
| Works with Brave closed | no | yes | with the program |
| Who can stop it | the store, Ratta | Ratta | the store, Ratta |

## Connections

| Connection | Extension | Program |
| :--- | :--- | :--- |
| Supernote Cloud | proved: sign-in, list, download, replace; the change notice refuted | proved **[earlier]** |
| Plain USB | reading and writing proved on macOS and Linux | proved on macOS **[earlier]** |
| Plugin over Wi-Fi | requests proved against a stand-in; listening and finding the tablet refuted; the answer in the same request, encrypted, proved on the Manta from Brave: pairing, a pull and an edit ([#972](https://github.com/martonpaulo/ink-tools/issues/972), 2026-12-23) | not tested |
| Synced folder | reading proved with a setting; saving refuted | proved for reading **[earlier]** |

### Supernote Cloud

The same calls, with no account, one after the other **[run]**:

| Call | Extension as it is | Extension without `Origin` | Native program |
| :--- | ---: | ---: | ---: |
| The token step of the web host | 200, a token | 200, a token | 200, a token |
| List files, with the token | 403 | 401 | 401 |
| The same on the apps' host | 403 | 401 | 401 |

- 403 is the refusal of a foreign `Origin`. 401 only asks for a sign-in. So the extension gets exactly as far as a native program.
- A rule of `declarativeNetRequest` removes the header, from a page and from the background worker. The trial had access to every site. The real one should need the two hosts and the one that stores the files **[inference]**. A rule for one session is gone after a restart of Brave, so the extension needs a permanent one.
- The rule does not work on a WebSocket: Brave sends `Origin` there whatever the rule says. The cloud's change notice uses one. With an account, the connection was refused.
- The extension shares Brave's cookies with the cloud's own web page. Signing in or out in one may change the other **[inference]**.

With the owner's account and tablet, 2026-12-22 **[run]**:

| Step | Result |
| :--- | :--- |
| Sign in | works; no emailed code was asked |
| List `Note/Tests` | 189 ms |
| Create a note and download it | the same bytes, 1.1 s |
| Replace it | in place, with no copy, 0.9 s; the Manta then held the new note's exact bytes, and its screen showed the new note on 2026-12-23 |
| Change notice | the channel refused the connection. The likely reason is the `Origin` that Brave always sends there **[inference]** |
| Sign out | the call answers with success, and the service still accepts the old token |

- So a signed-out extension must delete its token: the service does not end the session. A token lasts about 30 days **[read]**.
- How the service answers a session that ended by itself was not seen.

**What the terms say [read].** The [user agreement](https://supernote.com/pages/supernote-user-agreement) (2024-07-23) names neither unofficial clients nor automated access. It forbids attempts at «unauthorized access to our systems» and lets Ratta end an account. The [terms of service](https://supernote.com/policies/terms-of-service) of the site and shop also forbid to «circumvent the security features of the Service» and to exploit it without written permission; whether they cover the cloud is not said.

**What the store says [read].** The [developer agreement](https://developer.chrome.com/docs/webstore/program-policies/terms) forbids an extension that knowingly breaks another service's terms or reaches its servers without permission. The [policies](https://developer.chrome.com/docs/webstore/program-policies/policies) ask for one purpose, the fewest permissions and a privacy page.

**How fragile it is.** The service refuses foreign origins on purpose or by default; we do not know which. Removing the header steps around that check, even on the person's own account. Ratta can close it in one day with any other check, and a reviewer can read it as a break of the terms. A native program is not official either, but it removes nothing. **Ask Ratta before the store.**

### Plain USB

A read-only trial through WebUSB, with a synthetic note in `Note/Tests` **[run]**:

- The Manta's file service opened from the extension's page while `adb` kept working on its own service. macOS's camera service was running and did not hold the tablet.
- Connect 61 ms, start a session 75 ms, find the note 0.3 s, read 3.9 MB in 108 to 116 ms. The bytes were the same as those `adb` read.
- The `adb` service could not be opened, because the `adb` server holds it. The product does not need it. `adb` was not stopped, so it is not tested without its server.
- The permission was written into the throwaway profile. The window where the person picks the tablet came in the second trial.
- Writing works **[run]**, in a second trial of 2026-12-22 on macOS ([#968](https://github.com/martonpaulo/ink-tools/issues/968)): a synthetic note was written and read back in 0.17 s, replaced in 0.30 s (the new one written beside and compared, the old one deleted, the new one renamed) and deleted in 0.11 s. The owner then picked the tablet in Brave's own window, and every step took 66 to 226 ms. On 2026-12-23 a replaced note was opened on the Manta, and its screen showed the new content. Not tested: a pick remembered after a restart, and a cable really pulled.

On Linux the same trial passed on 2026-12-23 **[run]**: the owner picked the tablet in Brave's window, every step passed, and the Manta showed the replaced note. The system's own device rules (`70-uaccess.rules`, `69-libmtp.rules`) were enough, with no rule added. The files app (GNOME's `gvfs`) mounts the tablet each time it is plugged in. It was unmounted before the trial, so whether the pick fails while it is mounted was not tested; [#918](https://github.com/martonpaulo/ink-tools/issues/918) has to answer it.

### The plugin over Wi-Fi

A stand-in server on the local network, called from both systems **[run]**:

- Plain HTTP answered, from the page and from the worker, with no preflight request. A headless Brave refused nothing; whether a visible one asks first was not seen.
- HTTPS with the plugin's kind of certificate, one it signs itself, failed. It worked after the person accepted the certificate once in a tab. Brave forgets that after some days **[inference]**.
- An extension cannot listen and cannot search the network: no such call exists in it.
- macOS may ask once whether Brave may use the local network **[inference]**.

So the plugin must change in one point: today it sends a note back to a listener on the computer. For an extension it must answer in the same request. The six-digit pairing stays. To avoid the certificate, the content can be encrypted with a key from the pairing, over plain HTTP **[inference]**. Built in [#972](https://github.com/martonpaulo/ink-tools/issues/972): [`security.md` › Ink Pages over Wi-Fi](../security.md#ink-pages-over-wi-fi) has the protocol. The extension's `connect-src 'self'` blocks the request until it allows the tablet's port **[run]**.

### A synced folder

- Folder access is absent in Brave's extension pages too, on both systems, as in web pages **[run]**. Brave [does not plan to turn it on](https://github.com/brave/brave-browser/issues/18979) **[read]**.
- With «Allow access to file URLs» on, the extension listed a folder and read its files by their address **[run]**. The trial extension had it on because it was loaded by hand; one from the store starts with it off **[inference]**.
- It cannot save there. It can save to Downloads, or keep a copy inside.
- Picking or dropping one file always works, for reading.

The folder left the plan on 2026-12-21 ([#904](https://github.com/martonpaulo/ink-tools/issues/904)), so this does not decide the shape.

## The code

`NoteFormat` was built as WebAssembly with Swift 6.4.4, and ran inside the extension on every fixture **[run]**.

| Point | Result |
| :--- | :--- |
| Same as native, on 26 notes and 101 pages | all 166 compared lines equal: pixels, elements, words, headings, keywords, a moved page's bytes |
| Pages not drawn | 2, with a custom template stored as PNG: the browser reads that format itself |
| A stroke written by the extension | the other pages kept their bytes, on each note that takes one |
| A dense page (724 elements), decode | 76 ms on the Mac, 86 ms on the laptop; native 49 ms on the Mac |
| Show it | 17 to 23 ms |
| Start | 14 to 18 ms |
| Size, with all of Foundation | 54 MB, 19 MB compressed |
| Size, with the small part of Foundation | 8 MB, 2.9 MB compressed |
| Memory of the open page | 83 MB on the Mac, 125 MB on the laptop; the same page empty 21 and 24 MB |

- The small size needs about 25 changes in ten files of `NoteFormat`: our own rectangle type, and a few text and date calls. The trial gave the same results, except that it did not try accents in other languages' tables or the creation date.
- For the stroke, 20 lines replaced Core Graphics. Text still waits for a font that matches the tablet's.
- `InkPagesKit` compiled except for two places: the part that runs `inkctl`, which an extension cannot do, and one way of saving a file.
- **To write again**, in TypeScript: the page itself, the cloud client, the USB protocol (the read-only trial took 60 lines), the plugin's client, and storage.

## Handwriting

- **The tablet's own recognition is not enough.** Of the 101 sample pages, 1 stores recognised words. A person's own notes may differ; none was opened.
- A model in the browser, TrOCR small (MIT), read 32 of 40 words on four pages of public handwriting **[run]**. Apple Vision read 36 of the same words on the Mac.
- It took 0.3 s for each line on the laptop, 322 MB of memory and 79 MB in the extension.
- Its limits: English only, and the lines were cut by hand. Portuguese and Spanish need another model.
- So: use the tablet's words first, say which pages have none, and offer the model as a later part.

## Life of an extension

| Point | Result |
| :--- | :--- |
| Background worker | Brave stopped it after 31 s with nothing to do **[run]**; it can wake every 30 s while Brave runs **[run]** |
| Brave closed | nothing runs, nothing syncs |
| Space | past Brave's 2 GB limit with the unlimited storage permission **[run]**; 300 notes of 1 MB written in 1.3 s |
| Search | 3 million words, as in 5,000 notes of ten pages: found in 17 ms, loaded in 0.5 s **[run]** |
| Clearing browsing data | [keeps the extension's data](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies) **[read]**; removing the extension deletes it **[inference]** |
| Updates | by the store, after a [review of some days, up to weeks](https://developer.chrome.com/docs/webstore/review-process) **[read]** |
| Both computers | one extension; [Brave Sync](https://brave.com/blog/sync-v2/) can install it on both **[read]**, and never carries the notes |
| Without the store | loading it by hand works on both, with no updates **[run]** |
| A program beside it | Brave started one and got an answer in 0.2 ms, 18 MB in 105 to 131 ms **[run]**. On macOS Brave looks for it in Chrome's folder, on Linux in its own |

## Every feature

Sources: [`plugin-scope.md`](../plugin-scope.md#ink-pages), [`design/ink-pages.md`](../design/ink-pages.md), [`decisions.md`](../decisions.md), the app's code and README, and the open issues of the area. Left out: issues that only fix or package the macOS app, as [#965](https://github.com/martonpaulo/ink-tools/issues/965) groups them.

61 features: **29 yes, 23 partly, 9 no** for an extension alone. «Tested» means run in this round.

### Read

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Open a note and show each page as the tablet drew it | [#261](https://github.com/martonpaulo/ink-tools/issues/261), [#262](https://github.com/martonpaulo/ink-tools/issues/262) | yes | A custom template stored as PNG goes through the browser's own reader | tested | nothing |
| Zoom, scroll, page grid, one or two pages, trackpad | [#319](https://github.com/martonpaulo/ink-tools/issues/319), [#518](https://github.com/martonpaulo/ink-tools/issues/518), [#920](https://github.com/martonpaulo/ink-tools/issues/920), [#937](https://github.com/martonpaulo/ink-tools/issues/937), [#938](https://github.com/martonpaulo/ink-tools/issues/938) | yes | nothing | inference | nothing |
| Headings, keywords, stars and links of a note | [#331](https://github.com/martonpaulo/ink-tools/issues/331), [#349](https://github.com/martonpaulo/ink-tools/issues/349), [#348](https://github.com/martonpaulo/ink-tools/issues/348) | yes | nothing | tested (headings, keywords) | nothing |
| Show and hide layers | [#334](https://github.com/martonpaulo/ink-tools/issues/334) | yes | nothing | inference | nothing |
| Note information | [#468](https://github.com/martonpaulo/ink-tools/issues/468) | yes | nothing | inference | nothing |
| Library with first pages, also with many notes | [#333](https://github.com/martonpaulo/ink-tools/issues/333), [#523](https://github.com/martonpaulo/ink-tools/issues/523) | yes | Copies live in Brave's own storage, not in a folder the person sees | tested | an ordinary folder |
| Several notes, side by side, open again at start | [#515](https://github.com/martonpaulo/ink-tools/issues/515), [#519](https://github.com/martonpaulo/ink-tools/issues/519), [#867](https://github.com/martonpaulo/ink-tools/issues/867) | yes | They are browser tabs | inference | nothing |
| Follow the note open on the tablet | [#320](https://github.com/martonpaulo/ink-tools/issues/320) | partly | Asks the plugin again and again, only while the page is open | inference | nothing |
| A note that updates by itself | [#315](https://github.com/martonpaulo/ink-tools/issues/315) | partly | The cloud refuses its change notice to an extension; the page asks when it opens, gets the focus and before a save | tested | the cloud's notice |
| Show CPU, memory and disk use | [#523](https://github.com/martonpaulo/ink-tools/issues/523) | partly | Only the storage is known to the page | inference | all three |

### Find

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Find in a note: words the tablet recognised, typed text | [#321](https://github.com/martonpaulo/ink-tools/issues/321), [#322](https://github.com/martonpaulo/ink-tools/issues/322) | yes | Only pages the tablet recognised | tested | nothing |
| Search every note | [#519](https://github.com/martonpaulo/ink-tools/issues/519) | yes | Only notes that have a copy in the library | tested | nothing |
| Read handwriting the tablet did not recognise | [#321](https://github.com/martonpaulo/ink-tools/issues/321) | partly | No Apple Vision. A model in the browser reads less, in English only | tested | Apple Vision on macOS; on Linux the same model |
| Quick Look in Finder, words in Spotlight | [#516](https://github.com/martonpaulo/ink-tools/issues/516) | no | Only an installed macOS app can add them | primary source | only as a macOS app bundle |

### Take out

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| PDF with searchable words | [#364](https://github.com/martonpaulo/ink-tools/issues/364), [#901](https://github.com/martonpaulo/ink-tools/issues/901) | yes | nothing | tested | nothing |
| Markdown, text, PNG, SVG | [#323](https://github.com/martonpaulo/ink-tools/issues/323), [#364](https://github.com/martonpaulo/ink-tools/issues/364), [#365](https://github.com/martonpaulo/ink-tools/issues/365) | yes | nothing | inference | nothing |
| Copy as text or as a picture | [#323](https://github.com/martonpaulo/ink-tools/issues/323) | yes | nothing | inference (the call exists) | nothing |
| Print | [#939](https://github.com/martonpaulo/ink-tools/issues/939) | yes | nothing | inference | nothing |
| Export a whole folder | [#914](https://github.com/martonpaulo/ink-tools/issues/914) | partly | Files go to Downloads; the extension cannot see what an earlier export left | primary source | any folder, and only what changed |
| Drag a page out | [#323](https://github.com/martonpaulo/ink-tools/issues/323) | partly | One file for each drag, and Chromium decides where it works | inference | nothing: the page is the same |
| Share with another app | app README | partly | The system's share exists on macOS and not on Linux | tested (presence) | opens another app with the file |

### Edit

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Select, move, resize, rotate, flip, cut, copy, paste, duplicate, undo | [#324](https://github.com/martonpaulo/ink-tools/issues/324), [#325](https://github.com/martonpaulo/ink-tools/issues/325), [#326](https://github.com/martonpaulo/ink-tools/issues/326), [#327](https://github.com/martonpaulo/ink-tools/issues/327), [#328](https://github.com/martonpaulo/ink-tools/issues/328), [#335](https://github.com/martonpaulo/ink-tools/issues/335), [#898](https://github.com/martonpaulo/ink-tools/issues/898) | yes | Without the tablet it needs the writer of [#911](https://github.com/martonpaulo/ink-tools/issues/911) | inference | nothing |
| Pen and shapes | [#514](https://github.com/martonpaulo/ink-tools/issues/514), [#350](https://github.com/martonpaulo/ink-tools/issues/350), [#351](https://github.com/martonpaulo/ink-tools/issues/351), [#352](https://github.com/martonpaulo/ink-tools/issues/352) | yes | nothing | tested (a stroke) | nothing |
| Eraser | [#513](https://github.com/martonpaulo/ink-tools/issues/513) | yes | Needs [#911](https://github.com/martonpaulo/ink-tools/issues/911) | inference | nothing |
| Grey, thickness, align, saved pieces | [#336](https://github.com/martonpaulo/ink-tools/issues/336), [#353](https://github.com/martonpaulo/ink-tools/issues/353) | yes | nothing | inference | nothing |
| Text box, spelling, find and replace | [#264](https://github.com/martonpaulo/ink-tools/issues/264), [#344](https://github.com/martonpaulo/ink-tools/issues/344) | partly | The computer has no font that matches the tablet's text; the tablet can write it over Wi-Fi | primary source (earlier research) | Helvetica on macOS; the same limit on Linux |
| Make a Heading, keyword, link or contents page | [#345](https://github.com/martonpaulo/ink-tools/issues/345), [#348](https://github.com/martonpaulo/ink-tools/issues/348) | partly | As the text box | inference | as the text box |
| Markdown into a note | [#404](https://github.com/martonpaulo/ink-tools/issues/404) | partly | As the text box | inference | as the text box |
| Convert handwriting to text in place | [#342](https://github.com/martonpaulo/ink-tools/issues/342) | partly | The tablet's recognition over Wi-Fi, else the browser's model | inference | Apple Vision on macOS |
| Insert and replace a picture in the tablet's greys | [#264](https://github.com/martonpaulo/ink-tools/issues/264), [#358](https://github.com/martonpaulo/ink-tools/issues/358) | yes | nothing | inference | nothing |
| Crop, trim, rotate, invert, adjust for e-ink | [#355](https://github.com/martonpaulo/ink-tools/issues/355), [#356](https://github.com/martonpaulo/ink-tools/issues/356) | yes | nothing | inference | nothing |
| Remove a background, straighten a photo | [#357](https://github.com/martonpaulo/ink-tools/issues/357) | partly | No Apple Vision: corners by hand, or one more model | inference | Apple Vision on macOS |
| PDF page or picture as a background | [#340](https://github.com/martonpaulo/ink-tools/issues/340), [#403](https://github.com/martonpaulo/ink-tools/issues/403) | yes | Needs a PDF reader inside the extension | inference | nothing |
| Add, delete, duplicate, reorder and turn pages; templates; pages between notes | [#329](https://github.com/martonpaulo/ink-tools/issues/329), [#330](https://github.com/martonpaulo/ink-tools/issues/330), [#337](https://github.com/martonpaulo/ink-tools/issues/337), [#338](https://github.com/martonpaulo/ink-tools/issues/338), [#341](https://github.com/martonpaulo/ink-tools/issues/341), [#562](https://github.com/martonpaulo/ink-tools/issues/562), [#922](https://github.com/martonpaulo/ink-tools/issues/922) | yes | nothing | tested (move) | nothing |
| New note, on the tablet or not | [#339](https://github.com/martonpaulo/ink-tools/issues/339) | yes | nothing | inference | nothing |
| Edit without waiting | [#314](https://github.com/martonpaulo/ink-tools/issues/314) | yes | While the page is open | inference | nothing |
| Keep edits made with no tablet, and send them later | [#360](https://github.com/martonpaulo/ink-tools/issues/360) | partly | They are kept, and leave only while Brave runs | tested | sends them with Brave closed |

### Safety

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Backup before each write | [#890](https://github.com/martonpaulo/ink-tools/issues/890) | partly | In Brave's storage: removing the extension removes them. A copy to Downloads is possible | primary source | an ordinary folder |
| Prove a write, keep both copies, show what differs | [#891](https://github.com/martonpaulo/ink-tools/issues/891), [#909](https://github.com/martonpaulo/ink-tools/issues/909) | yes | nothing | tested (the comparison) | nothing |
| Page history | [#619](https://github.com/martonpaulo/ink-tools/issues/619) | partly | As the backups; a version is kept only when Brave is open to receive it | inference | an ordinary folder, and versions with Brave closed |
| Stop writing after a firmware update | [#318](https://github.com/martonpaulo/ink-tools/issues/318) | yes | nothing | inference | nothing |
| Ask before work not sent is lost | [#886](https://github.com/martonpaulo/ink-tools/issues/886) | partly | Brave asks with its own words; the edits stay in the queue | primary source | nothing: the page is the same |

### Connect

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Supernote Cloud | [#363](https://github.com/martonpaulo/ink-tools/issues/363) | partly | `Origin` has to be removed, and no change notice comes. Signed in and replaced a note | tested | sends no `Origin`, and hears the notice |
| Import & Export plugin over Wi-Fi | [#493](https://github.com/martonpaulo/ink-tools/issues/493) | partly | The plugin sends a note back to a listener, which an extension cannot be. Its certificate must be accepted by hand | tested (against a stand-in) | listens, and checks the certificate itself |
| Plain USB cable | [#918](https://github.com/martonpaulo/ink-tools/issues/918) | partly | Proved on macOS and Linux. On Linux the files app mounts the tablet first | tested | replaced notes in December |
| A synced folder: read | [#904](https://github.com/martonpaulo/ink-tools/issues/904) | partly | Only after the person allows access to file addresses in the extension's settings | tested | nothing to allow |
| A synced folder: save into it | [#904](https://github.com/martonpaulo/ink-tools/issues/904), [#683](https://github.com/martonpaulo/ink-tools/issues/683) | no | No folder access in Brave; Downloads is the only place | tested | writes the file |
| Watch a folder | [#432](https://github.com/martonpaulo/ink-tools/issues/432) | partly | Lists it again at intervals, only while Brave is open | tested (the listing) | hears each change |
| Keep `~/Supernote` a mirror of the tablet | [#432](https://github.com/martonpaulo/ink-tools/issues/432) | no | It cannot write there | tested | possible |
| Send a whole note either way | [#504](https://github.com/martonpaulo/ink-tools/issues/504) | partly | Sending works. For receiving, the plugin must answer in the same request | inference | receives as the plugin works today |
| Receive what the tablet sends by itself | [#842](https://github.com/martonpaulo/ink-tools/issues/842), [#929](https://github.com/martonpaulo/ink-tools/issues/929) | no | An extension cannot listen on the network | tested | possible |
| Find the tablet on the network | [#493](https://github.com/martonpaulo/ink-tools/issues/493), [#929](https://github.com/martonpaulo/ink-tools/issues/929) | no | No network search; the person types the address once | tested | possible |
| Sync with Brave closed | [#360](https://github.com/martonpaulo/ink-tools/issues/360), [#432](https://github.com/martonpaulo/ink-tools/issues/432) | no | The extension ends with Brave | tested | possible |
| Reach the tablet through `adb`, the developer's route | [#498](https://github.com/martonpaulo/ink-tools/issues/498) | no | The `adb` server holds that service, and an extension starts no program | tested | runs `inkctl` |

### Around it

| Feature | Source | Extension alone | What limits it | Checked | A small program adds |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Default app: double-click a `.note` file | [#841](https://github.com/martonpaulo/ink-tools/issues/841) | no | File handlers for extensions exist only on ChromeOS | primary source | possible; on macOS it needs an app bundle |
| Start with the computer, menu bar item | [#929](https://github.com/martonpaulo/ink-tools/issues/929) | no | nothing | primary source | possible |
| Send a selection to To-Do, Calendar or Digest | [#366](https://github.com/martonpaulo/ink-tools/issues/366) | partly | Todoist and an `.ics` download work; Telegram's library was not tried; a shortcut outside Brave is limited to Ctrl+Shift+0 to 9 | primary source, inference | opens Calendar with the event |
| Shortcuts, menus | [#915](https://github.com/martonpaulo/ink-tools/issues/915) | yes | Brave keeps some keys for itself | inference | nothing: the page is the same |
| Keyboard only and assistive tools | [#916](https://github.com/martonpaulo/ink-tools/issues/916) | yes | nothing | inference | nothing |
| Sync status, notices, help, report a bug | [#448](https://github.com/martonpaulo/ink-tools/issues/448), [#659](https://github.com/martonpaulo/ink-tools/issues/659), [#910](https://github.com/martonpaulo/ink-tools/issues/910) | yes | nothing | inference | nothing |
| Update by itself | [#925](https://github.com/martonpaulo/ink-tools/issues/925) | yes | Each version waits for the store's review | primary source | needs its own updater on both systems |

## What needs the owner

1. **Ratta.** A message that asks whether an extension on the person's own account is accepted. The owner sends it: [draft](2026-12-ratta-question-draft.md).

## Still open

- How the cloud answers a session that ended by itself.
- Whether the pick fails on Linux while the files app has the tablet mounted.
- A handwriting model for Portuguese and Spanish.
- Text written by the computer, with any shape.
