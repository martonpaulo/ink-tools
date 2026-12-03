/**
 * Merge's button (#712): «Merge Into Picture», a lasso row with no view, on while the module is
 * (src/modules.ts). Its id skips PASTE_ID + 1, the removed «Convert to Text»'s (#609), so no
 * id of a retired button comes back.
 */
import {FILE_READ, FILE_WRITE, type PluginButton} from '../buttons';
import {PASTE_ID} from '../collection/buttons';
import {copy} from '../copy';

export const MERGE_ID = PASTE_ID + 2;

export const MERGE_BUTTONS: readonly PluginButton[] = [
  {
    id: MERGE_ID,
    name: copy['button.merge'],
    icon: 'merge.png',
    needs: [FILE_READ, {...FILE_WRITE, reason: copy['permission.merge']}],
  },
];
