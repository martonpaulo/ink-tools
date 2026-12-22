# Brave extension trial

A small extension that proves, on a real tablet and account, what Ink Pages as an extension needs: Supernote Cloud
([#967](https://github.com/martonpaulo/ink-tools/issues/967)) and the USB cable
([#968](https://github.com/martonpaulo/ink-tools/issues/968), whose Linux half is still to run). A tool for the
developer, never published. The results are in the
[research note](../../docs/research/2026-12-browser-extension.md). Ink Pages' extension may take `cloud.js`, `mtp.js`
and `hash.js` from here; when it has its own, this folder goes.

```bash
node trials/brave-extension/open.mjs
```

It opens Brave on a new profile with the trial page. Closing its tab signs out, quits that Brave and deletes the
profile. On Linux, set `BRAVE` to the full path of the Brave program.

## What it may do

- `extension/guard.js` names the only things it may write: the two synthetic notes in `extension/synthetic`, under a
  name it makes, in `Note/Tests`. `cloud.js` and `mtp.js` ask it where a request leaves.
- The password goes to `viewer.supernote.com` only, as a digest with the service's one-time salt. The token stays in
  the page's memory. Nothing is repeated by itself.
- The cloud part leaves its one note in `Note/Tests`, so the tablet can show it. The cable part deletes its own.
- The two notes show «1» and «1 2»: the reader's `blank.note` fixture with strokes added by `NoteWriter.addStrokes`.

## Tests

```bash
node --test trials/brave-extension/test/*.test.mjs
node trials/brave-extension/test/tablet.mjs SERIAL PRODUCT_ID
```

The first is the gate `brave-extension`: the clients, and the unchanged extension in a headless Brave, against
stand-ins on this computer. With no Brave, its browser tests are skipped by name. The second runs the cable steps on a
connected tablet, with the permission already in the throwaway profile.
