/**
 * The one native toast (#775, packages/ui-kit/README.md › Layout): a passing result in a few words,
 * such as «Copied.» or «Synced at 14:02.». The system draws it, the tablet's own grey pill above the
 * page bar (native-catalog.md › Toast), so no plugin redraws it and no plugin calls `ToastAndroid`;
 * `scripts/boundaries.py` rule `toast-entry` fails one that does.
 *
 * A failure never shows only here: it stays in the module's status line or ui-kit's Error or Needs
 * state (rule `toast`, #259).
 */
import {ToastAndroid} from 'react-native';

let speaker: string | undefined;

/**
 * Says which plugin runs, once, when it starts (#879, D211 A). Every toast and every ProblemView
 * then names it, so a screen or a toast is never taken for the tablet's own.
 */
export function setPluginName(name: string | undefined): void {
  speaker = name;
}

/** The plugin's name, as it said it, or `undefined` before it did. */
export function pluginName(): string | undefined {
  return speaker;
}

/** Shows `text` in the system's short toast, led by the plugin's name unless the text names it. */
export function showToast(text: string): void {
  const name = pluginName();
  const named = name === undefined || text.startsWith(name) ? text : `${name}: ${text}`;
  ToastAndroid.show(named, ToastAndroid.SHORT);
}
