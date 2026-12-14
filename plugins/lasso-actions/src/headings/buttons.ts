/**
 * Headings' one lasso button (#820, owner D199 A): «Make Heading…» opens the Headings screen, where
 * the level and «Typed Text» or «Ink» are chosen (src/headings/menu.ts). It is on while the module
 * is (src/modules.ts). Headings' ids start 1000 after Lookup's first (src/modes.ts); the four
 * «Heading 1» to «Heading 4» rows of earlier builds (#252) keep their ids retired, so no old row
 * comes back, and the button takes the id after Merge's.
 */
import {FILE_READ, FILE_WRITE, type PluginButton} from '../buttons';
import {copy} from '../copy';
import {FIRST_HEADING_ID, RETIRED_HEADING_IDS} from '../modes';

export {FIRST_HEADING_ID, RETIRED_HEADING_IDS};

/**
 * After Merge's id (src/merge/buttons.ts: the four level ids, then the four retired Collection and
 * «Convert to Text» ids, then Merge).
 */
export const HEADINGS_ID = FIRST_HEADING_ID + RETIRED_HEADING_IDS.length + 5;

export const HEADING_BUTTONS: readonly PluginButton[] = [
  {
    id: HEADINGS_ID,
    name: copy['button.headings'],
    icon: 'headings.png',
    // Handwriting or a text box becomes the title (#755); a picture cannot (#756).
    lasso: 'writing',
    // It reads the lasso with no view, then opens the Headings screen (#820).
    opensView: true,
    // The lasso calls need file read (#128); the title is written in the note.
    needs: [FILE_READ, {...FILE_WRITE, reason: copy['permission.heading']}],
  },
];
