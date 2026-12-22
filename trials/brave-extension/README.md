# Brave extension trial

A throwaway proof for [#967](https://github.com/martonpaulo/ink-tools/issues/967) (Supernote Cloud) and
[#968](https://github.com/martonpaulo/ink-tools/issues/968) (the cable). It is never published and stays off `main`.

```bash
node open.mjs
```

It opens Brave on a new profile with the test page, in Portuguese. Closing the test tab signs out, quits that Brave
and deletes the profile. On Linux, `BRAVE=<path>` names another Brave.

## What it may do

- `extension/guard.js` names the only things it may write: the three synthetic notes in `extension/synthetic`, under a
  name it makes, in `Note/Tests`. `cloud.js` and `mtp.js` ask it where a request leaves.
- The password goes to `viewer.supernote.com` only, as a digest with the service's one-time salt. The token stays in
  the page's memory. Nothing is repeated by itself.
- The cloud part leaves its one note in `Note/Tests`, so the tablet can show it. The cable part deletes its own.

## Tests

```bash
node --test test/*.test.mjs
node test/tablet.mjs SERIAL PRODUCT_ID
```

The first runs the clients and the unchanged extension, in a headless Brave, against stand-ins on this computer. The
second runs the cable steps on a connected tablet, with the permission already in the throwaway profile.
