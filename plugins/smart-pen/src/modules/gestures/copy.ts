import {REDO_TEXT, UNDO_TEXT} from '@ink-tools/ui-kit/controlsCopy';
import {closeThen} from '@ink-tools/ui-kit/problem';

/** Every user-facing string of Smart Pen's Gestures module (#270). English only; never inline in components (#93). */
export const copy = {
  'settings.needs':
    'Tool actions need a helper service that is not available yet, and Read Files and Modify Files for Smart Pen. Go to Last Page needs neither.',
  'settings.unavailable': 'Tool actions are unavailable: {missing}. Go to Last Page still works.',
  'settings.checkFailed':
    'Could not check what tool actions need, so they are off. Go to Last Page still works. Open this view again to check again.',
  /** A gesture's page while the tool actions are grey: one short line; the section says why (#862). */
  'settings.toolsOff': 'Tool actions are unavailable. Gestures says why.',
  'missing.files': 'Smart Pen cannot read and modify files',
  'missing.service': 'the helper service that presses the toolbar is not available yet',
  'step.files': 'Allow Read Files and Modify Files for Smart Pen.',
  'gesture.doubleTap': 'Double Tap',
  'gesture.tripleTap': 'Triple Tap',
  'gesture.twoFingerTap': 'Two-Finger Tap',
  'gesture.threeFingerTap': 'Three-Finger Tap',
  /** The Settings section whose rows open a page per gesture (#738). */
  'settings.title': 'Gestures',
  'action.pen1': 'Pen 1',
  'action.pen2': 'Pen 2',
  'action.pen3': 'Pen 3',
  'action.eraser1': 'Eraser 1',
  'action.eraser2': 'Eraser 2',
  'action.lasso': 'Lasso',
  'action.undo': UNDO_TEXT,
  'action.redo': REDO_TEXT,
  'action.lastPage': 'Go to Last Page',
  'action.none': 'Nothing',
  /** The Error state of a page read or jump that failed (#862); the log names the call. */
  'error.lastPage': 'Could not go to the last page',
  'error.again': closeThen('use the gesture again.'),
} as const;
