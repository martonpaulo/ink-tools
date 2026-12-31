/**
 * Break Apart's buttons (#848): «Break Apart» and «Undo Break Apart», lasso rows with no view, on
 * while the module is (src/modules.ts).
 */
import {PERMISSION_FILE_DELETE} from '@ink-tools/sn-adapter/official';
import {FILE_READ, FILE_WRITE, type Need, type PluginButton} from '../buttons';
import {copy} from '../copy';
import {UNDO_MERGE_ID} from '../merge/buttons';

/** The ids after «Undo Merge» (2010): a tablet keeps a button registered by its id, so each is new. */
export const BREAK_APART_ID = UNDO_MERGE_ID + 1;
export const UNDO_BREAK_APART_ID = BREAK_APART_ID + 1;

/** The host copies a press's lasso read leaves are removed once it cannot be undone (#641). */
const FILE_DELETE: Need = {permission: PERMISSION_FILE_DELETE, reason: copy['permission.breakApartDelete']};

export const BREAK_APART_BUTTONS: readonly PluginButton[] = [
  {
    id: BREAK_APART_ID,
    name: copy['button.breakApart'],
    icon: 'break-apart.png',
    // A picture, a text box, or a mix with ink: every kind a lasso holds may be a piece.
    lasso: 'anything',
    needs: [FILE_READ, {...FILE_WRITE, reason: copy['permission.breakApart']}, FILE_DELETE],
  },
  {
    id: UNDO_BREAK_APART_ID,
    name: copy['button.undoBreakApart'],
    icon: 'undo-break-apart.png',
    // The parts stay lassoed after the press (#168), and a merge gives back every kind.
    lasso: 'anything',
    needs: [FILE_READ, FILE_WRITE, FILE_DELETE],
  },
];
