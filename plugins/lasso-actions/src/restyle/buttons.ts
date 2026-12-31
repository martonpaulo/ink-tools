/**
 * Restyle's one lasso button (#877): «Restyle…» reads the lasso with no view, then opens the Restyle
 * panel (src/restyle/run.ts), so its name ends with «…» (#666). On while the module is
 * (src/modules.ts), which starts off in a new install (owner D204, docs/plugin-scope.md).
 */
import {PERMISSION_FILE_DELETE} from '@ink-tools/sn-adapter/official';
import {FILE_READ, FILE_WRITE, type Need, type PluginButton} from '../buttons';
import {copy} from '../copy';
import {UNDO_BREAK_APART_ID} from '../breakApart/buttons';

/** The id after «Undo Break Apart» (2012): a tablet keeps a button registered by its id, so it is new. */
export const RESTYLE_ID = UNDO_BREAK_APART_ID + 1;

/** Several elements are merged as «Merge Into Picture» merges, whose lasso read leaves host copies (#641). */
const FILE_DELETE: Need = {permission: PERMISSION_FILE_DELETE, reason: copy['permission.restyleDelete']};

export const RESTYLE_BUTTONS: readonly PluginButton[] = [
  {
    id: RESTYLE_ID,
    name: copy['button.restyle'],
    icon: 'restyle.png',
    // Strokes and shapes take the new pen; any other kind lassoed with them is merged into the picture.
    lasso: 'anything',
    opensView: true,
    needs: [FILE_READ, {...FILE_WRITE, reason: copy['permission.restyle']}, FILE_DELETE],
  },
];
