import {closeThen} from '@ink-tools/ui-kit/problem';
import {APPLY_TEXT, CANCEL_TEXT, DONE_TEXT, STORAGE_CAPTION, stoppedText, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, REDO_TEXT, REVERT_LABEL, UNDO_TEXT} from '@ink-tools/ui-kit/controlsCopy';

/** The file-access text: its title is the Needs state's `what`, its step the `reason` (#538). */
const PERMISSION_TITLE = 'Image Editing needs file access.';
const PERMISSION_STEP = 'Choose Always Allow, then press again.';
/** The step when the press asked both file questions, Read Files and Modify Files. */
const PERMISSION_STEP_BOTH = 'Choose Always Allow for both questions, then press again.';

/** Every user-facing string of Retouch. English only; never inline in components (#93). */
export const copy = {
  title: 'Image Editing',
  /** The lasso and toolbar buttons, which open the editor (#666). */
  button: 'Image Editing…',
  /** The places of the Storage group (#645). */
  'storage.history': 'Undo History',
  'storage.styles': 'Style Choices',
  'storage.previews': 'Previews',
  'storage.debug': 'Saved Edit Input',
  /** The shared folder, item by item, which every Ink Tools plugin reads (#645). */
  'storage.packs': SHARED_PACKS_LABEL,
  'storage.shared': SHARED_FILES_LABEL,
  /** The editor view (#226). */
  'editor.opening': 'Reading the image…',
  'editor.working': 'Loading…',
  'editor.failed': 'Unable to Open the Image',
  'editor.noPreview': 'Image Editing could not read the lassoed image.',
  /** Why an edit in the editor found no picture to change (#522); nothing was applied. */
  'editor.gone':
    `The image was deleted or moved. ${closeThen('lasso it again and press Image Editing.')}`,
  'editor.changed':
    `The note or the page changed. ${closeThen('lasso the image again and press Image Editing.')}`,
  'editor.inkOnPicture':
    'Ink or shapes lie on this image, so it cannot be edited alone. Move them off the image, then press again.',
  'editor.picture': 'The lassoed image',
  /** A press with no lasso, from the toolbar button (#248): the Needs state. */
  'needs.lasso': 'Lasso an image first',
  'needs.lassoReason': 'Image Editing edits one image on the page.',
  'needs.lassoSteps': [
    'Lasso one image with the lasso tool.',
    'Press Image Editing again.',
  ],
  /** The editor's tabs (#672, design 6.5). */
  'tab.adjust': 'Adjust',
  'tab.crop': 'Crop & Rotate',
  'tab.cut': 'Cut Out',
  'tab.style': 'Style',
  /** A pen mode's one hint (#672): the bar's Apply applies it, Cancel drops every mark. */
  'editor.drawErase': 'Draw over what to erase, then press Apply.',
  'editor.drawCrop': 'Draw the area to keep, then press Apply.',
  'editor.cancel': CANCEL_TEXT,
  'editor.done': DONE_TEXT,
  'editor.apply': APPLY_TEXT,
  /**
   * Cancel after edits asks first in the host's dialog (#672, design 6.5 › Confirm dialogs). It
   * counts nothing: after Undo alone the picture changed with no new edit, so «3 edits» was wrong.
   */
  'editor.discard': 'Discard your changes?',
  'editor.discardAction': 'Discard',
  'editor.keepEditing': 'Keep Editing',
  'editor.discardUnasked':
    'Image Editing could not ask before discarding, so nothing was discarded.',
  /** The status line after every edit (owner, 2026-12-03, #672). */
  'editor.takeBack': (what: string) => `${what} Undo takes it back.`,
  'editor.undone': (edit: string) => `${edit} undone. Redo puts it back.`,
  'editor.redone': (edit: string) => `${edit} done again.`,
  'editor.someEdit': 'Edit',
  'done.enhance': 'Enhanced.',
  'done.lighter': 'One step lighter.',
  'done.darker': 'One step darker.',
  'done.invert': 'Colors inverted.',
  'done.crop': 'Cropped.',
  'done.trim': 'Margins trimmed.',
  'done.rotate': 'Rotated 90°.',
  'done.mirror': 'Flipped left to right.',
  'done.flip': 'Flipped top to bottom.',
  'done.document': 'Page straightened.',
  'done.background': 'Background removed.',
  'done.erase': 'Erased.',
  'done.sticker': 'Sticker made.',
  'done.restore': 'Back to the original.',
  'done.style': (style: string) => `${style} style applied.`,
  'editor.strokeOutside':
    'That stroke was not on the image, so nothing was erased.',
  'editor.strokeFailed':
    'Image Editing could not erase that stroke. Draw it again.',
  'edit.enhance': 'Enhance',
  'edit.lighter': 'Lighter',
  'edit.darker': 'Darker',
  'edit.undo': UNDO_TEXT,
  'edit.redo': REDO_TEXT,
  /** «Revert» on the history pill; the full name here is Settings' and the spoken one (#672). */
  'edit.restore': REVERT_LABEL,
  'edit.rotate': 'Rotate 90°',
  'edit.mirror': 'Flip Horizontal',
  'edit.flip': 'Flip Vertical',
  'edit.invert': 'Invert Colors',
  'edit.trim': 'Trim Margins',
  'edit.background': 'Remove Background',
  'edit.sticker': 'Make Sticker',
  'edit.document': 'Straighten Document',
  'edit.styles': 'Compare Styles',
  /**
   * The short card labels the owner approved in design 6.1 (#672, 2026-12-03), so every tab's
   * cards fit one row on the Nomad and the Manta; the full name stays the spoken one and Settings'
   * row. All Styles… opens a view, so it ends in «…» (#666).
   */
  'card.mirror': 'Flip ↔',
  'card.flip': 'Flip ↕',
  'card.document': 'Scan Page',
  'card.background': 'Lift Subject',
  'card.styles': 'All Styles…',
  'card.black_white': 'Black & White',
  'edit.crop': 'Crop',
  'edit.erase': 'Erase',
  'style.photo': 'Photo',
  'style.line_art': 'Line Art',
  'style.black_white': 'Black and White',
  'style.dither': 'Dither',
  'style.atkinson': 'Clean Dither',
  'style.poster': 'Poster',
  'styles.transparent': 'White to Transparent',
  'styles.thick': 'Thicker Lines',
  'styles.making': 'Making the styles…',
  'styles.failed': 'Unable to Make the Styles',
  'styles.failed.lasso': 'Could not read one image from the lasso. Lasso one image, then try again.',
  'styles.failed.render': 'No style could be made from this image.',
  'permission.files':
    'Image Editing keeps each image as it was, for Undo, Redo and Revert to Original, in its own folder, which Supernote Cloud does not sync.',
  /** Toasts of a press that changed nothing (#170). */
  'press.permission': `${PERMISSION_TITLE} ${PERMISSION_STEP}`,
  'press.permissionBoth': `${PERMISSION_TITLE} ${PERMISSION_STEP_BOTH}`,
  'press.permissionTitle': PERMISSION_TITLE,
  'press.permissionStep': PERMISSION_STEP,
  'press.permissionStepBoth': PERMISSION_STEP_BOTH,
  'press.notPicture': 'Lasso one image only, then press again.',
  /** An edit that reached the image step without its input (#295). */
  'edit.cropNoBox': 'Crop has no box',
  'edit.eraseNoMarks': 'Erase has no marks',
  'press.notEdited': 'Image Editing has not changed this image yet.',
  /** Crop's toasts (#132): what to draw and lasso. */
  'press.cropNoGuide':
    'Draw a rectangle on the image with the pen, lasso the image and the rectangle, then press Crop.',
  'press.cropNotPicture':
    'Lasso one image and the rectangle drawn on it, then press Crop.',
  'press.cropOutside':
    'Draw a larger rectangle on the image itself, then press Crop again.',
  /** Erase's toasts (#134): what to draw and lasso. */
  'press.eraseNoMarks':
    'Draw over the part to erase with the pen, lasso the image and your marks, then press Erase.',
  'press.eraseNotPicture':
    'Lasso one image and the marks drawn on it, then press Erase.',
  'press.eraseOutside':
    'Draw the marks on the image itself, then press Erase again.',
  'press.failed': (edit: string, why: string) => `${edit} did not work: ${why}`,
  /** The Error state of a press that failed on the tablet (#256); the details go to the log. */
  'press.failedTitle': (edit: string) => `Unable to Apply «${edit}»`,
  'press.failedReason': closeThen('press the edit again.'),
  /** The Error state when the pen marks of Crop or Erase could not be deleted (#556). */
  'press.guideKeptTitle': (edit: string) => `${edit} changed nothing`,
  'press.guideKept':
    'The tablet did not let Image Editing delete the pen marks drawn on the image, so the image and the marks stay as they were.',
  /** Toasts that replace the «Loading…» strip (#103). */
  'working.failed': stoppedText('Image Editing'),
  'working.timeout': 'Image Editing is still working.',
  /** The debug switch of Settings › Developer Tools (#134, #766). */
  'settings.debugSave': 'Save Edit Input',
  'note.debugSave': "Saves each edit's input pictures in Image Editing's hidden debug folder, for bug reports.",
  /** The two-pane Settings' sections after the editor's tabs (#719): the history pill's edits and Storage; ui-kit adds About. */
  'settings.history': 'History',
  'settings.storage': STORAGE_CAPTION,
} as const;
