# Changelog

Each version of the PyPI package `inkctl`, newest first; the tag `inkctl-v<version>` releases it.

## Unreleased

- `inkctl plugin action smart-pen read-pen` prints Smart Pen's current pen (type, color and width), so a device round reads whether a press on the pen toolbar changed it ([#874](https://github.com/martonpaulo/ink-tools/issues/874)).

- `inkctl wifi off` also turns Android's Wireless debugging off (`adb_wifi_enabled` 0) and says off only after it reads 0 back and the tablet no longer announces itself by mDNS ([#1030](https://github.com/martonpaulo/ink-tools/issues/1030)).

- `inkctl localsend` tells you to install the newest LocalGo (`@latest`), not `v0.6.9` ([#1028](https://github.com/martonpaulo/ink-tools/issues/1028)).

- `ink write` draws Esperanto's six letters: the circumflex on «ĉ ĝ ĥ ĵ ŝ» and the breve on «ŭ», so a round can measure how the tablet reads Esperanto with no pen ([#873](https://github.com/martonpaulo/ink-tools/issues/873)).

- `note edit` refuses an edit over a limit of Device Link's helper before any push, with the limit in the sentence: more than 64 operations, 64 elements in one operation, 500 characters in a text box or 100 in a keyword. The limits come from `registry/edit-requests.json` ([#894](https://github.com/martonpaulo/ink-tools/issues/894)).

## 0.1.0 (2026-12-24)

- First package: `pipx install inkctl` installs the command, with its sign-in page's icon and styles and the Todoist and Google addresses it reads ([#982](https://github.com/martonpaulo/ink-tools/issues/982)).
- `inkctl --version` prints the package version.
- An installed package receives LocalSend files in `~/Downloads/inkctl`; a clone keeps `.scratch/localsend-received`.
- A command that needs a plugin the tablet does not have stops with exit code 16, `plugin_missing`, and says which plugin and where to download it.
