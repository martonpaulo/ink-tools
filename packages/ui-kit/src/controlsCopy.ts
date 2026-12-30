/** The words of the native controls (#273): the visible ones and the spoken names of glyphs. */
import tokens from './tokens.json';

/** The switch's words and the ‹'s name, shared with the Android apps through tokens.json (#275). */
export const ON_TEXT = tokens.word.on.value;
export const OFF_TEXT = tokens.word.off.value;
export const BACK_LABEL = tokens.word.back.value;
/** The Ink Tools mark's spoken name in the title bar (#879, #1008). */
export const INK_TOOLS_LABEL = tokens.word.inkTools.value;
export const FIRST_PAGE_LABEL = 'First Page';
export const PREVIOUS_PAGE_LABEL = 'Previous Page';
export const NEXT_PAGE_LABEL = 'Next Page';
export const LAST_PAGE_LABEL = 'Last Page';
/** The pager's number, spoken, so a screen reader never says «5 slash 12» (#287). */
export const pageOfLabel = (page: number, total: number) => `Page ${page} of ${total}`;
/** The in-view actions every plugin shares (#529): a plugin's copy imports them, never writes them. */
export const CANCEL_TEXT = 'Cancel';
export const DONE_TEXT = 'Done';
/** Runs a step inside a screen, which stays open; «Done» closes it (#843). */
export const APPLY_TEXT = 'Apply';
/**
 * The history pill's words (#719): «Revert» is Apple Photos' word, spoken in full as «Revert to
 * Original»; Undo and Redo as every editor writes them.
 */
export const REVERT_TEXT = 'Revert';
export const REVERT_LABEL = 'Revert to Original';
export const UNDO_TEXT = 'Undo';
export const REDO_TEXT = 'Redo';
export const REMOVE_LABEL = 'Remove';
export const DELETE_LABEL = 'Delete';
export const DOWNLOAD_LABEL = 'Download';
/** The Error state's title when a plugin's action stopped on an error, written once (#529). */
export const stoppedText = (tool: string) => `${tool} stopped with an error.`;
/**
 * Whether `text` ends as the Words rule of README.md ends a sentence (#529): a full stop, a question mark,
 * an exclamation mark or «…». The one test of it, for copy that adds a missing stop and for the words tests.
 */
export const endsSentence = (text: string) => /[.?!…]$/.test(text.trim());
/** The section of a plugin's two-pane Settings that holds its module switches (#705). */
export const GENERAL_TEXT = 'General';
/** The last section of a plugin's two-pane Settings, which holds «Report a Bug» (#705). */
export const ABOUT_TEXT = 'About';
/**
 * The Developer Tools every plugin's Settings shows behind one switch in About (#766): the name
 * keeps it apart from the tablet's own Developer Mode and sideloading, which it needs neither of.
 */
export const DEVELOPER_TEXT = {
  section: 'Developer Tools',
  show: 'Show Developer Tools',
  showNote: 'Adds the Developer Tools section with the logs and their options.',
  notSaved: 'Not saved; the change lasts until the plugin closes. The reason is in the logs.',
  logs: 'Logs',
  logsLabel: 'Logs, newest first',
  logsEmpty: 'No lines yet.',
  lineCount: (count: number) => (count === 1 ? '1 line' : `${count} lines`),
  detailed: 'Detailed Logs',
  detailedNote: "Keeps up to 2,000 characters of each call's answer in the logs.",
  export: 'Export Logs',
  exportAction: 'Export',
  exportNote: 'Saves the logs as a text file in the EXPORT folder, which Supernote Cloud uploads.',
  exported: (path: string) => `Saved as ${path}`,
  exportFailed: 'The logs were not saved. The reason is in the logs.',
  turnOff: 'Turn Off Developer Tools',
  turnOffAction: 'Turn Off',
  turnOffNote: 'Hides this section and turns its options off.',
} as const;
/** The word an inline error starts with, so it never reads as a notice by its look alone (#287). */
export const ERROR_TEXT = 'Error';
/** The spoken name of the field's ×, which clears its text (#287). */
export const CLEAR_LABEL = 'Clear';
/** The code block's «Copy» and the toast that confirms it (#405). */
export const COPY_LABEL = 'Copy';
export const COPIED_TEXT = 'Copied';
/** The caption of every Settings preview's frame, so a sample never reads as a real item (#776). */
export const PREVIEW_TEXT = 'Preview';
/**
 * The Storage group of a plugin's Settings (#645): the space it keeps and the one action that frees
 * what can be rebuilt; a place that could not be read says so, never 0 KB.
 */
export const STORAGE_CAPTION = 'Storage';
export const STORAGE_MEASURING = 'Measuring…';
/** The rows and bar titles of a Storage section's places, when they open as pages of their own (#715). */
export const STORAGE_FREED_PLACES = 'Can Be Freed';
export const STORAGE_KEPT_PLACES = 'Always Kept';
export const STORAGE_NOT_READ = 'Not measured; the reason is in the log';
/** The shared folder's two places, which every plugin's Storage group lists in these words (#645). */
export const SHARED_PACKS_LABEL = 'Language Packs';
export const SHARED_FILES_LABEL = 'Shared Files';
export const keptText = (tool: string, size: string, unread: number) =>
  unread ? `${tool} keeps at least ${size} on the tablet; ${unread === 1 ? 'one place was' : `${unread} places were`} not measured.` : `${tool} keeps ${size} on the tablet.`;
export const FREEABLE_TITLE = 'Space That Can Be Freed';
export const FREE_LABEL = 'Free';
/**
 * «a», «a and b», «a, b and c»; when a name holds « and » itself, «a and b; c; and d», so each name
 * reads as one item (#765).
 */
const listed = (names: readonly string[]) => {
  if (names.length < 2) {
    return names.join('');
  }
  const joined = names.some(name => name.includes(' and ')) ? '; ' : ', ';
  const last = joined === '; ' ? '; and ' : ' and ';
  return `${names.slice(0, -1).join(joined)}${last}${names[names.length - 1]}`;
};
/** What Free says of the space it removes, unless a plugin says it in its own words. */
export const MADE_AGAIN = 'It is made again when needed.';
/** «1 MB», or «at least 1 MB» while a place that Free empties was not measured. */
export const freeSizeText = (size: string, atLeast: boolean) => (atLeast ? `at least ${size}` : size);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const freeSpaceSubtitle = (size: string, kept: readonly string[], removed: string = MADE_AGAIN) =>
  kept.length ? `${capital(size)}. ${removed} Keeps ${listed(kept)}.` : `${capital(size)}. ${removed}`;
export const freeSpaceQuestion = (size: string, removed: string = MADE_AGAIN) => `Free ${size}? ${removed}`;
export const storageFreeFailed = 'Some space was not freed; the reason is in the log.';
/** A QR code's spoken name (#714): the address it holds, so a screen reader never reads the squares. */
export const qrCodeLabel = (address: string) => `QR code for ${address}`;
