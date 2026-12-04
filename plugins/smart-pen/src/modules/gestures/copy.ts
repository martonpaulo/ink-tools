import {REDO_TEXT, UNDO_TEXT} from '@ink-tools/ui-kit/controlsCopy';

/** Every user-facing string of Smart Pen's Gestures module (#270). English only; never inline in components (#93). */
export const copy = {
  'settings.gestures': 'Gestures',
  'settings.needs':
    'Gestures need Handwriting Language with its accessibility service on, and Read Files and Modify Files for Smart Pen.',
  'settings.unavailable': 'Gestures are unavailable: {missing}.',
  'settings.checkFailed':
    'Could not check what Gestures need, so they are off. Open this view again to check again.',
  'missing.files': 'Smart Pen cannot read and modify files',
  'missing.service': 'this version of Handwriting Language has no accessibility service',
  'step.files': 'Allow Read Files and Modify Files for Smart Pen.',
  'gesture.doubleTap': 'Double Tap',
  'gesture.tripleTap': 'Triple Tap',
  'gesture.twoFingerTap': 'Two-Finger Tap',
  'gesture.threeFingerTap': 'Three-Finger Tap',
  'action.pen1': 'Pen 1',
  'action.pen2': 'Pen 2',
  'action.pen3': 'Pen 3',
  'action.eraser1': 'Eraser 1',
  'action.eraser2': 'Eraser 2',
  'action.lasso': 'Lasso',
  'action.undo': UNDO_TEXT,
  'action.redo': REDO_TEXT,
  'action.none': 'Nothing',
} as const;
