/** Smart Pen's own strings; each module keeps its own in its folder. English only (#93). */
import {GENERAL_TEXT, stoppedText, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, STORAGE_CAPTION} from '@ink-tools/ui-kit/controlsCopy';
export const copy = {
  title: 'Smart Pen',
  /** Where the tablet sets Smart Pen's permissions (`docs/supernote.md` › Plugins), as Puzzles' steps write it (#866). */
  'needs.place': 'Settings\u00A0> Apps\u00A0> Plugins\u00A0> Smart Pen\u00A0> Permissions',
  'settings.modules': 'Modules',
  /** The two-pane Settings' sections around the modules' own (#705). */
  'settings.general': GENERAL_TEXT,
  'settings.storage': STORAGE_CAPTION,
  'module.text': 'Real-Time Text',
  'module.textNote':
    'Turns each handwritten word into typed text while the sidebar button «Real-Time Text» is on.',
  'module.shapes': 'Smart Shapes',
  'module.shapesNote':
    'Draw a shape and hold the pen still at the end: it becomes a clean shape.',
  'module.gestures': 'Gestures',
  'module.gesturesNote':
    'Tap the page with one or more fingers to pick a pen, an eraser or the lasso, such as a double tap for Pen 1.',
  'module.table': 'Table',
  'module.tableNote':
    'The sidebar button «Insert Table…» puts a table of lines on the page, with the rows and columns you choose.',
  'settings.loadFailed':
    'Could not read the settings file, so these are the defaults. A change is kept until the tablet restarts.',
  'settings.changeFailed': 'Could not apply or save that change. Try again.',
  /** The «Loading…» view's lines (#103, #257): what failed and the timeout's toast. */
  'working.failed': stoppedText('Smart Pen'),
  'working.timeout': 'Smart Pen is still working.',
  /** The places of the Storage group (#645). */
  'storage.settings': 'Settings',
  'storage.recordings': 'Pen Recordings',
  /** The shared folder, item by item, which every Ink Tools plugin reads (#645). */
  'storage.packs': SHARED_PACKS_LABEL,
  'storage.shared': SHARED_FILES_LABEL,
} as const;
