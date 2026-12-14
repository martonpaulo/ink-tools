/**
 * The Image Editing module's buttons (#226, #717): the lasso row «Image Editing…» and the same
 * editor from the note toolbar's Plugins menu (#248), both opening the plugin's full view, where
 * every edit is a button. Lasso Actions registers them while the module is on (src/modules.ts).
 *
 * The row takes sn-adapter's `picture` need (#756): a picture alone or with ink or shapes over it.
 * A row registered for pictures alone stayed grey for a picture with ink over it (measured on the
 * Manta, 2026-11-27, #522); a text box alone stays grey. The editor itself says when the lasso holds
 * no picture, and the toolbar button opens it with no lasso too.
 *
 * Image Editing as its own plugin also removed the per-edit rows (ids 200 to 217) of its builds
 * before #226; Lasso Actions never registered those ids, so the module has no such removal.
 */
import {PERMISSION_FILE_DELETE} from '@ink-tools/sn-adapter/official';
import {FILE_READ, FILE_WRITE, type Need, type PluginButton} from '../buttons';
import {copy} from './copy';
import {EDITOR_BUTTON_ID, EDITOR_TOOLBAR_ID} from './edits';

/** Each picture's states live in shared storage (src/image-editing/edit.ts), and a dropped state is removed (#182). */
const NEEDS: readonly Need[] = [
  {...FILE_READ, reason: copy['permission.files']},
  {...FILE_WRITE, reason: copy['permission.files']},
  {permission: PERMISSION_FILE_DELETE, reason: copy['permission.files']},
];

export const IMAGE_EDITING_BUTTONS: readonly PluginButton[] = [
  {
    id: EDITOR_BUTTON_ID,
    name: copy.button,
    icon: 'editor.png',
    lasso: 'picture',
    showView: true,
    needs: NEEDS,
  },
  {
    kind: 'sidebar',
    id: EDITOR_TOOLBAR_ID,
    name: copy.button,
    icon: 'editor.png',
    showView: true,
    needs: NEEDS,
  },
];

/** Whether `id` is one of the module's buttons, so a press of it opens the editor. */
export const isEditorButton = (id: number): boolean =>
  id === EDITOR_BUTTON_ID || id === EDITOR_TOOLBAR_ID;
