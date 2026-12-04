import {closeThen} from '@ink-tools/ui-kit/problem';
import {CANCEL_TEXT, DONE_TEXT, stoppedText, SHARED_FILES_LABEL, SHARED_PACKS_LABEL, UNDO_TEXT} from '@ink-tools/ui-kit/controlsCopy';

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
  'settings.edits': 'Editor Buttons',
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
  'editor.edits': 'Edit',
  'editor.pen': 'Draw with the Pen',
  'editor.back': 'Go Back',
  'editor.page': 'Every Image on the Page',
  /** Erase erases each stroke when the pen lifts, and Done keeps them (#278). */
  'editor.drawErase':
    'Draw over the part to erase. It is erased when you lift the pen. Press Done to keep the changes.',
  'editor.drawCrop':
    'Draw a rectangle with the pen around the part to keep, then press Crop.',
  'editor.clear': 'Clear Marks',
  'editor.cancel': CANCEL_TEXT,
  /** Why the edit and Clear Marks wait, next to them (interface rule 16, #233). */
  'editor.noMarks': (edit: string) =>
    `${edit} and Clear Marks wait for a mark on the image.`,
  'editor.done': DONE_TEXT,
  'editor.undoStroke': 'Undo Stroke',
  /** Why Undo Stroke waits in Erase, next to it (interface rule 16, #233). */
  'editor.noStrokes': 'Undo Stroke waits for an erased stroke.',
  'editor.strokeOutside':
    'That stroke was not on the image, so nothing was erased.',
  'editor.strokeFailed':
    'Image Editing could not erase that stroke. Draw it again.',
  'edit.enhance': 'Enhance',
  'edit.lighter': 'Lighter',
  'edit.darker': 'Darker',
  'edit.undo': UNDO_TEXT,
  'edit.restore': 'Restore Original',
  'edit.rotate': 'Rotate 90°',
  'edit.mirror': 'Mirror',
  'edit.flip': 'Flip',
  'edit.invert': 'Invert',
  'edit.trim': 'Trim',
  'edit.background': 'Remove Background',
  'edit.sticker': 'Make Sticker',
  'edit.document': 'Document',
  'edit.styles': 'Styles',
  'edit.enhance_all': 'Enhance All Images',
  'edit.undo_all': 'Undo All Images',
  'edit.crop': 'Crop',
  'edit.erase': 'Erase',
  'settings.styles': 'Styles',
  'style.photo': 'Photo',
  'style.line_art': 'Line Art',
  'style.black_white': 'Black and White',
  'style.dither': 'Dither',
  'style.atkinson': 'Clean Dither',
  'styles.transparent': 'White to Transparent',
  'styles.thick': 'Thicker Lines',
  'styles.making': 'Making the styles…',
  'styles.failed': 'Unable to Make the Styles',
  'styles.failed.lasso': 'Could not read one image from the lasso. Lasso one image, then try again.',
  'styles.failed.render': 'No style could be made from this image.',
  'permission.files':
    'Image Editing keeps each image as it was, for Undo and Restore Original, in its own folder, which Supernote Cloud does not sync.',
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
  'page.failedTitle': 'Unable to Read the Page',
  'press.failedReason': closeThen('press the edit again.'),
  /** The Error state when the pen marks of Crop or Erase could not be deleted (#556). */
  'press.guideKeptTitle': (edit: string) => `${edit} changed nothing`,
  'press.guideKept':
    'The tablet did not let Image Editing delete the pen marks drawn on the image, so the image and the marks stay as they were.',
  /** The toast of a page-wide press (#140). */
  'page.done': (edited: number, pictures: number) =>
    pictures === 0
      ? 'There is no image on this page.'
      : `${edited} of ${pictures} images changed.`,
  'page.failed': (why: string) => `The page could not be read: ${why}`,
  /** Toasts that replace the «Loading…» strip (#103). */
  'working.failed': stoppedText('Image Editing'),
  'working.timeout': 'Image Editing is still working.',
  /** The debug switch of Settings (#134). */
  'settings.debug': 'Debug',
  'settings.debugSave': 'Save Edit Input',
} as const;
