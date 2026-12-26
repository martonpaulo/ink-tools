# Handwriting language: the route the tablet itself uses

Status: research for [#615](https://github.com/martonpaulo/ink-tools/issues/615), measured on 2026-11-29 on the Supernote Manta (firmware `Chauvet.E103.2610191001.2559_release`). No code changed. It follows [`2026-11-handwriting-language.md`](2026-11-handwriting-language.md).

Marks: **[measured]** seen on the tablet by observed device behavior; **[official]** the `sn-plugin-lib` 0.2.3 sources; **[inference]** reasoned, not run.

## Answer in short

No official route exists. The tablet's own Settings switch writes the same file and sends the same broadcast that Handwriting Language uses today. Keep the current route.

## What ran

1. Before: `inkctl lang get` gave `es_ES`. `/sdcard/.data/dictionary/default/` held one empty file, `es_ES`. `settings list system`, `secure` and `global` were saved.
2. Native switch: Settings › Display & Input › Language & Region › Handwriting Recognition Language › Português (Brasil), one tap.
3. The log, the broadcast history (`dumpsys activity broadcasts`), the folder and the three settings tables were read after the tap.
4. Restored with the same screen: Español (España); `lang get` gave `es_ES` again.

## What the native switch does

- **[measured]** The empty file `es_ES` in `/sdcard/.data/dictionary/default/` is replaced by an empty `pt_BR`, timestamped at the tap.
- **[measured]** The system Settings app sends the broadcast `hw_type_change` (`flg=0x10`, no extras, no receiver permission) 6 ms after the tap.
- **[measured]** Two registered receivers get it: the handwriting keyboard, which hosts the recognizer and logs `action :hw_type_change`, and Handwriting Language. The note app registers no receiver for it.
- **[measured]** `settings list` for `system`, `secure` and `global` is equal before and after: the language is not a system setting.
- **[measured]** The recognizer host logs no new set-up at the switch. The next recognition uses the new language: a lasso conversion of «casa» right after a switch made the same way read «casa» (tablet round of 2026-11-28).
- **[measured]** The note app has no language switch of its own. The Settings screen above is the one native control.

## Compared with today's route

`apps/handwriting-language` writes `/sdcard/.data/dictionary/default/<code>` and sends `hw_type_change`. That is the route the tablet's Settings uses, with no step left out.

## Can a plugin use it

- **[official]** `sn-plugin-lib` 0.2.3 has no call that sets the handwriting language; it has a listener for the system language and `recognizeElements` only.
- **[inference]** A plugin's native module can send the broadcast, which carries no permission. The file lies outside `.data/plugin/`, the only tree the plugin file guard allows ([#499](https://github.com/martonpaulo/ink-tools/issues/499)), so a plugin cannot write it through the guarded file calls. A direct write was not tried.

## Decision

Keep the current route: it is the tablet's own route, so a firmware that changes it breaks the Settings switch too. The firmware check can watch it with one probe: the folder holds one file named by a language code, and `hw_type_change` has a receiver besides ours.
