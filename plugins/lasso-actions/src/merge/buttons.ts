/**
 * Merge's button (#712): «Merge Into Picture», a lasso row with no view, on while the module is
 * (src/modules.ts).
 */
import {FILE_READ, FILE_WRITE, type PluginButton} from '../buttons';
import {copy} from '../copy';
import {FIRST_HEADING_ID, RETIRED_HEADING_IDS} from '../modes';

/**
 * Four ids after Headings' skip the retired buttons: Collection's Add, Cut and Paste (#741), then
 * «Convert to Text» (#609). A tablet keeps a button registered by its id, so no retired id comes
 * back and Merge keeps its own.
 */
export const MERGE_ID = FIRST_HEADING_ID + RETIRED_HEADING_IDS.length + 4;

export const MERGE_BUTTONS: readonly PluginButton[] = [
  {
    id: MERGE_ID,
    name: copy['button.merge'],
    icon: 'merge.png',
    // Every element kind merges into the picture (#712, #756).
    lasso: 'anything',
    needs: [FILE_READ, {...FILE_WRITE, reason: copy['permission.merge']}],
  },
];
