/**
 * Merge's buttons (#712): «Merge Into Picture» and «Undo Merge», lasso rows with no view, on while
 * the module is (src/modules.ts).
 */
import {PERMISSION_FILE_DELETE} from '@ink-tools/sn-adapter/official';
import {FILE_READ, FILE_WRITE, type Need, type PluginButton} from '../buttons';
import {copy} from '../copy';
import {FIRST_HEADING_ID, RETIRED_HEADING_IDS} from '../modes';

/**
 * Four ids after Headings' skip the retired buttons: Collection's Add, Cut and Paste (#741), then
 * «Convert to Text» (#609). A tablet keeps a button registered by its id, so no retired id comes
 * back and Merge keeps its own.
 */
export const MERGE_ID = FIRST_HEADING_ID + RETIRED_HEADING_IDS.length + 4;

/** «Undo Merge»: 2009 is «Make Heading…» (src/headings/buttons.ts), so the next free id. */
export const UNDO_MERGE_ID = MERGE_ID + 2;

/** The host copies a merge's lasso read leaves are removed once the merge cannot be undone (#641). */
const FILE_DELETE: Need = {permission: PERMISSION_FILE_DELETE, reason: copy['permission.mergeDelete']};

export const MERGE_BUTTONS: readonly PluginButton[] = [
  {
    id: MERGE_ID,
    name: copy['button.merge'],
    icon: 'merge.png',
    // Every element kind merges into the picture (#712, #756).
    lasso: 'anything',
    needs: [FILE_READ, {...FILE_WRITE, reason: copy['permission.merge']}, FILE_DELETE],
  },
  {
    id: UNDO_MERGE_ID,
    name: copy['button.undoMerge'],
    icon: 'undo-merge.png',
    // The merged picture stays lassoed after the merge (#168), so the undo is one tap away.
    lasso: 'picture',
    needs: [FILE_READ, FILE_WRITE, FILE_DELETE],
  },
];
