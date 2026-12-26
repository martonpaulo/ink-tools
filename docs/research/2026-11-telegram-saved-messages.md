# Telegram «Saved Messages»: which tablet route runs TDLib

Status: research for [#42](https://github.com/martonpaulo/ink-tools/issues/42) Task 1, 2026-12-07. Desk research and one
measured download; nothing ran on the tablet. The route is a recommendation for the owner to
choose, and its first step is a small device probe ([What a device round must confirm](#what-a-device-round-must-confirm)).

Marks, as in [`../supernote.md`](../supernote.md): **[source]** a document or a file read;
**[measured]** measured here; **[inference]** reasoned, not run.

## Contents

- [Answer in short](#answer-in-short)
- [1. What the sync needs from Telegram](#1-what-the-sync-needs-from-telegram)
- [2. TDLib on Android](#2-tdlib-on-android)
- [3. Route A: Account Sync itself](#3-route-a-account-sync-itself)
- [4. Route B: Ink Tools Helper](#4-route-b-ink-tools-helper)
- [5. What the login needs](#5-what-the-login-needs)
- [6. Recommendation](#6-recommendation)
- [What a device round must confirm](#what-a-device-round-must-confirm)
- [Sources](#sources)

## Answer in short

- **Only a user client reaches «Saved Messages».** A bot has no Saved Messages, so the sync needs
  Telegram's user API, which TDLib wraps; this is the owner's decision of 2026-11-26 on [#42](https://github.com/martonpaulo/ink-tools/issues/42).
- **TDLib on the tablet is one native library, about 20 MB for arm64.** A prebuilt Android
  archive holds `libtdjni.so` at 20 373 504 bytes for `arm64-v8a` (9 592 969 compressed) and a
  2.6 MB `classes.jar` with the `org.drinkless.tdlib` Java API [measured]. TDLib is under the Boost
  Software License 1.0, which the repository's license allows [source].
- **Route A, Account Sync itself,** needs no second install, but loads a 20 MB native library into
  the one PluginHost process that every plugin shares; whether a plugin's native module may load a
  `.so` at all is not measured.
- **Route B, Ink Tools Helper,** isolates TDLib in its own process and packs the library the
  standard Android way, but the Helper is an internal, sideloaded developer app today, so every
  user would have to sideload it.
- **Recommendation: Route A, gated by one probe.** Download the library on «Connect» (not in the
  `.snplg`), load it from the plugin's private folder, and ask TDLib its version with no network.
  If the probe fails, Route B is the fallback.

## 1. What the sync needs from Telegram

- Saved Messages is the chat with oneself; TDLib opens it with `createPrivateChat` on the user's
  own id, and sends and reads it like any chat (`sendMessage`, `getChatHistory`) [source, TDLib's
  `td_api.tl`].
- The sync sends text or one picture and reads new messages since the last run. It needs no
  message cache on the tablet: TDLib's parameters turn off the message and file databases
  (`use_message_database`, `use_file_database`) and keep only the session [source, `td_api.tl`;
  inference that the session alone survives a restart].
- The session (TDLib's `database_directory`) is the account's sign-in. It is a secret: who holds the
  folder can read the person's Telegram. It belongs only in a private folder, never in shared
  storage [inference].
- The app credentials (`api_id`, `api_hash`) come from my.telegram.org, an owner-only step ([#42](https://github.com/martonpaulo/ink-tools/issues/42)).
  The repository is public, so they are never committed: the person types them in Settings once,
  or a release build adds them outside Git [inference; core.telegram.org was not reachable from
  this session, so Telegram's own terms for open-source clients were not read].

## 2. TDLib on Android

- TDLib's own Android example builds the library with the NDK, OpenSSL and CMake, and selects the
  Java interface (JNI, the default), a JSON interface, or JSON for Java; the ABIs are a parameter
  [source, `example/android/README.md`].
- Prebuilt archives exist. `io.github.tdlib-android:core` 0.1.4 on Maven Central is a
  community-maintained AAR, updated 2026-12-05, for four ABIs [measured]. Telegram X's own bundle
  says it is not meant for other projects [source]. A community binary is a supply-chain risk for a
  library that holds a sign-in, so a release should build TDLib from its official source with its
  Docker build, pinned to a commit [inference].
- Ink Tools' native code is Java built with `javac` and D8, no NDK (brief section 6.2). TDLib's
  Java API is plain Java over JNI, so it fits that build; only the `.so` is new [inference].

## 3. Route A: Account Sync itself

- **For:** one install; the Settings view that shows «Connect» runs the login itself; the Digest
  provider is reachable, as PluginHost runs with the system uid ([`2026-11-digest-provider.md`](2026-11-digest-provider.md)).
- **Against:** every enabled plugin loads into one PluginHost process ([`../supernote.md`](../supernote.md) ›
  Plugins), so a TDLib crash or its memory use reaches every plugin. A 20 MB library in the
  `.snplg` makes Account Sync about 10 MB larger to download for everyone, Telegram or not.
- **Unknown:** whether PluginHost's loader gives a plugin a native library path. `System.load`
  with an absolute path to a file in the plugin's private folder is the route that needs no loader
  support; Android 10 and later forbid running a program from an app's data folder, but loading a
  library from it with `System.load` is still allowed [inference, to measure].
- **Size rule:** a library downloaded on «Connect» follows [`../product.md` › Constraints](../product.md#constraints):
  Settings shows its size before the download and frees it on «Disconnect» ([#485](https://github.com/martonpaulo/ink-tools/issues/485)).

## 4. Route B: Ink Tools Helper

- **For:** its own process and uid; the APK carries `lib/arm64-v8a/libtdjni.so` and Android extracts
  it; `INTERNET` is a normal permission granted at install; the session stays in the Helper's own
  data folder.
- **Against:** the Helper is an internal app (README status 🟣) for `inkctl`, installed over adb.
  A Telegram sync for every user would make it a user app with its own release, and a plugin to
  Helper channel (a broadcast or a bound service) has to be built and secured, since any app could
  call it. Two installs for one feature.
- **Digest writes:** the Helper could also write the Digest, as `READ_KNOWLEDGE` and
  `WRITE_KNOWLEDGE` are normal permissions ([`2026-11-digest-provider.md`](2026-11-digest-provider.md)), but that
  would split the Digest work between two runtimes [inference].

## 5. What the login needs

TDLib's login is a state machine: wait for parameters, then the phone number, then the code
Telegram sends to the person's other devices, then the cloud password when two-step verification is
on; Telegram may also ask for an email address and its code first [source, `td_api.tl`
`authorizationState*`]. Each step needs a text field and a button, which
Account Sync's Settings view holds in both routes (Route B relays them to the Helper). The code is
the person's own, typed once; nothing is stored but the session.

## 6. Recommendation

Route A, in this order:

1. A Probe target loads `libtdjni.so` from the plugin's private folder and calls TDLib's
   `getOption("version")` through `Client.execute`, which needs no network and no sign-in
   (`td_api.tl`: it «can be called synchronously» for `version`).
2. If it loads, Account Sync downloads the library on «Connect», with its size shown first, and
   runs the login in its Settings view.
3. If it does not load, Route B, with the Helper made a user app.

Route A keeps one install and the existing Settings flow, and its one unknown is cheap to measure.
Its cost, the shared process, is bounded by keeping the message and file databases off and running
TDLib only during a sync.

## What a device round must confirm

1. The probe in step 1 above: the library loads in PluginHost and answers its version.
2. PluginHost's memory with TDLib loaded and one sync run, against the host without it.
3. The session survives a PluginHost restart, with the message and file databases off.

## Sources

- TDLib, <https://github.com/tdlib/td> (license BSL-1.0, JNI bindings with `-DTD_ENABLE_JNI=ON`).
- TDLib's Android example, <https://github.com/tdlib/td/blob/master/example/android/README.md>.
- Telegram X's TDLib bundle, <https://github.com/TGX-Android/tdlib>.
- `io.github.tdlib-android:core` 0.1.4, <https://repo1.maven.org/maven2/io/github/tdlib-android/core/0.1.4/>,
  measured 2026-12-07: `core-0.1.4.aar` 39 962 365 bytes, per-ABI `libtdjni.so` sizes above.
- [`2026-11-digest-provider.md`](2026-11-digest-provider.md) for the Digest provider and its permissions.
