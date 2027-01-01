# Compatibility

Which Supernote internals each checked firmware still offers: one row per item of the
[registry](../registry/), one column per `inkctl firmware check` result a device round committed
in `registry/watch/` ([#293](https://github.com/martonpaulo/ink-tools/issues/293)).
`python3 scripts/registry.py --write` writes this page; do not edit it by hand.

Statuses: `ok` (the probe found the item), `broken` (the probe found it changed or gone),
`unprobed` (no safe probe, or its kill switch is off), `not checked` (the item is not in that result).

## Results

1. `Supernote/Supernote/Supernote:11/RQ2A.210505.003/eng.supern.20261019.184438:user/release-keys`, fingerprint `4eb1fa0d`, registry 2026.11.25: 10 ok, 0 broken, 37 unprobed.
2. `Supernote/Supernote/Supernote:11/RQ2A.210505.003/eng.supern.20261203.144512:user/release-keys`, fingerprint `da344650`, registry 2026.11.25: 16 ok, 0 broken, 39 unprobed.

## Items

| Item | Level | Owner | Result 1 | Result 2 |
| :--- | :--- | :--- | :--- | :--- |
| `calendar.provider` | 2 | sn-adapter | ok | ok |
| `calendar.reading-rules` | 5 | sn-adapter | unprobed | ok |
| `calendar.sync-broadcast` | 3 | inkctl | unprobed | unprobed |
| `diagnostics.provider-probes` | 2 | ink-tools-probe | unprobed | unprobed |
| `digest.provider` | 2 | sn-adapter | ok | ok |
| `handwriting.language-file` | 2 | handwriting-language | unprobed | ok |
| `handwriting.changed-broadcast` | 3 | handwriting-language | unprobed | unprobed |
| `image-editing.styles` | 1 | lasso-actions | not checked | unprobed |
| `note.activity` | 3 | inkctl | ok | ok |
| `note.screen-ids` | 4 | inkctl | unprobed | unprobed |
| `note.fonts-folder` | 5 | inkctl | unprobed | unprobed |
| `notefile.format-versions` | 2 | ink-pages | unprobed | unprobed |
| `notefile.picture-png` | 2 | lasso-actions | not checked | unprobed |
| `notefile.writer-byte-edit` | 5 | ink-pages | unprobed | unprobed |
| `notefile.greyscale-codes` | 2 | ink-pages | not checked | unprobed |
| `notefile.text-box-font-sizes` | 5 | ink-pages | not checked | unprobed |
| `notefile.stroke-styles` | 1 | ink-pages | not checked | unprobed |
| `notefile.page-grid` | 1 | ink-pages | not checked | not checked |
| `pen.digitizer-units` | 5 | sn-adapter | unprobed | unprobed |
| `pen.pen-types` | 5 | smart-pen | unprobed | unprobed |
| `pen.replay-route` | 1 | sn-adapter | unprobed | unprobed |
| `pen.pen-tones-and-sizes` | 1 | ink-pages | not checked | unprobed |
| `plugin-api.element-reads` | 5 | sn-adapter | unprobed | unprobed |
| `plugin-api.unregister-unknown-button` | 5 | sn-adapter | unprobed | unprobed |
| `plugin-api.pen-up-uuid` | 5 | smart-pen | unprobed | unprobed |
| `plugin-api.crop-erase-elements` | 5 | lasso-actions | unprobed | unprobed |
| `plugin-api.inserted-picture-copy` | 5 | lasso-actions | unprobed | unprobed |
| `plugin-api.floating-insert` | 5 | device-link | unprobed | unprobed |
| `plugin-api.batch-no-redraw` | 5 | sn-adapter | unprobed | unprobed |
| `plugin-api.text-styles` | 1 | sn-adapter | not checked | unprobed |
| `pluginhost.no-back-press` | 5 | ui-kit | unprobed | unprobed |
| `pluginhost.overlay-back-key` | 5 | lasso-actions | unprobed | unprobed |
| `pluginhost.file-sandbox` | 5 | picture-search | unprobed | ok |
| `pluginhost.plugin-list` | 2 | inkctl | ok | ok |
| `pluginhost.setting-service` | 3 | ink-tools-helper | ok | ok |
| `pluginhost.call-numbers` | 5 | ink-tools-helper | ok | ok |
| `pluginhost.parcel-classes` | 3 | ink-tools-helper | ok | ok |
| `pluginhost.permission-status` | 5 | ink-tools-helper | unprobed | unprobed |
| `pluginhost.host-dialogs` | 5 | sn-adapter | unprobed | unprobed |
| `settings.language-page` | 3 | handwriting-language | unprobed | ok |
| `settings.plugin-install-screens` | 4 | inkctl | unprobed | unprobed |
| `settings.plugin-detail-labels` | 4 | inkctl | unprobed | unprobed |
| `storage.sign-in-drop-folder` | 2 | account-sync | unprobed | ok |
| `storage.helper-channel` | 2 | ink-tools-probe | unprobed | unprobed |
| `storage.shared-folder` | 2 | sn-adapter | unprobed | unprobed |
| `system.android` | 1 | handwriting-language | not checked | unprobed |
| `system.device-identity` | 2 | inkctl | ok | ok |
| `system.firmware-page` | 2 | inkctl | unprobed | unprobed |
| `system.plugin-log-tag` | 5 | inkctl | unprobed | unprobed |
| `system.screen` | 1 | sn-adapter | not checked | unprobed |
| `todo.provider` | 2 | sn-adapter | ok | ok |
| `todo.app` | 3 | sn-adapter | not checked | unprobed |
| `todo.row-rules` | 5 | sn-adapter | unprobed | ok |
| `todo.twin-repair` | 5 | account-sync | unprobed | unprobed |
| `todo.sync-trigger` | 5 | inkctl | ok | ok |
| `ui.measured-tokens` | 5 | ui-kit | unprobed | unprobed |
| `handwriting.writing-screens` |  | not in the registry | unprobed | not checked |
| `storage.cloud-conflict-folder` |  | not in the registry | unprobed | not checked |
