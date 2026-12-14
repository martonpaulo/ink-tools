/**
 * Image Editing's «Loading…» strip (#103) is Lasso Actions' own (src/working.ts, #717): one strip per
 * view, so a press of another module never meets a second one. An edit that runs past
 * `STRIP_AFTER_MS` shows it until the picture is replaced (src/image-editing/press.ts).
 */
import {showToast} from '@ink-tools/ui-kit/toast';

export {working} from '../working';

/** The owner's limit: an edit finishes within 2 s; a longer one shows the strip (plugin-scope.md). */
export const STRIP_AFTER_MS = 2000;

export {showToast};
