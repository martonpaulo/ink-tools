/**
 * One edit's press (#170), run from a button of the editor view (#226, src/editor.ts): a press
 * either changes the picture or shows why it did not, never nothing. A file permission the host does not hold now («Ask Every Time», or «Allow
 * This Time Only», which the host revokes when the next press starts: docs/supernote.md ›
 * Plugins) opens Settings, which asks for it while a view shows; once the person allowed it, the same
 * press goes on, and if not it says to choose Always Allow and press again (#538). An edit past the owner's 2 s limit shows the «Loading…» strip (#103, #145).
 */
import {
  hasPermission,
  PERMISSION_FILE_READ,
  PERMISSION_FILE_WRITE,
  requestPermission,
  showPluginView,
} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {GUIDE_OUTSIDE, NO_GUIDE, NOT_PICTURE_AND_GUIDE, runCrop} from './crop';
import type {Rect} from '@ink-tools/ink-core';
import {
  DEVICE as EDIT_DEVICE,
  Done,
  INK_ON_PICTURE,
  NOT_EDITED,
  NOT_ONE_PICTURE,
  PICTURE_GONE,
  runEdit,
} from './edit';
import {MARKS_OUTSIDE, NO_MARKS, NOT_PICTURE_AND_MARKS, runErase} from './erase';
import {EditDefinition, EditId} from './edits';
import {NO_OPTIONS} from './native';
import {sweepOrphans} from './orphans';
import {dropHostCopies} from './hostCopies';
import {askFilePermissions} from './permissions';
import {showToast, STRIP_AFTER_MS, working} from './working';

/** The host's code for a file call made without the file permission (docs/supernote.md). */
const NO_FILE_PERMISSION = /\b150[13]\b/;

/**
 * What a press cannot run without; FILE:DELETE only removes old PNG files, and its failure is
 * logged, so it never blocks a press (#182).
 */
export const PRESS_NEEDS = [PERMISSION_FILE_READ, PERMISSION_FILE_WRITE] as const;

export type PressDeps = {
  /** The file permissions the host does not grant now. */
  missing: () => Promise<string[]>;
  /** Opens Settings and asks for the missing permissions there. */
  ask: () => Promise<void>;
  /** The edit under the strip. */
  edit: (edit: EditId) => Promise<Done>;
  toast: (text: string) => void;
  /** Holds a failure on the tablet on the Error state, with its reason and Close (#256). */
  fail: (problem: Problem) => void;
  /** Removes the PNGs earlier builds left, once per session, and the host copies the press's reads
   * made (#641), after the press's own work (#182). */
  sweep: () => Promise<void>;
  log: (line: string) => void;
};

/**
 * The edits whose guide the pen drew over the picture (#132, #134); the others run as they are, on
 * `target`, the editor's picture, when the editor runs them (#522).
 */
export const runPress = (edit: EditId, target?: Rect): Promise<Done> =>
  edit === 'crop'
    ? runCrop()
    : edit === 'erase'
    ? runErase()
    : runEdit(edit, EDIT_DEVICE, {...NO_OPTIONS, target});

export const PRESS_DEVICE: PressDeps = {
  missing: async () => {
    const missing: string[] = [];
    for (const permission of PRESS_NEEDS) {
      const granted = await hasPermission(permission);
      if (!(granted.ok && granted.value)) {
        missing.push(permission);
      }
    }
    return missing;
  },
  ask: async () => {
    await showPluginView();
    await askFilePermissions({
      has: hasPermission,
      request: requestPermission,
      log: line => console.log(`Retouch: ${line}`),
    });
  },
  edit: edit => working.run(() => runPress(edit), {showAfterMs: STRIP_AFTER_MS}),
  toast: showToast,
  fail: problem => working.hold(problem),
  sweep: async () => {
    await sweepOrphans(EDIT_DEVICE);
    await dropHostCopies(line => console.log(`Retouch: ${line}`));
  },
  log: line => console.log(`Retouch: ${line}`),
};

/** The toast of each reason a press changed nothing. */
const NOTHING_TOAST: Record<string, string> = {
  [NOT_ONE_PICTURE]: copy['press.notPicture'],
  [NOT_EDITED]: copy['press.notEdited'],
  [PICTURE_GONE]: copy['editor.gone'],
  [INK_ON_PICTURE]: copy['editor.inkOnPicture'],
  [NO_GUIDE]: copy['press.cropNoGuide'],
  [NOT_PICTURE_AND_GUIDE]: copy['press.cropNotPicture'],
  [GUIDE_OUTSIDE]: copy['press.cropOutside'],
  [NO_MARKS]: copy['press.eraseNoMarks'],
  [NOT_PICTURE_AND_MARKS]: copy['press.eraseNotPicture'],
  [MARKS_OUTSIDE]: copy['press.eraseOutside'],
};

/** The toast for a press that changed nothing. */
export function reasonOf(name: string, done: Done): string | null {
  if (done.kind === 'edited') {
    return null;
  }
  if (done.kind === 'nothing') {
    return NOTHING_TOAST[done.why] ?? copy['press.failed'](name, done.why);
  }
  return NO_FILE_PERMISSION.test(done.why)
    ? copy['press.permission']
    : copy['press.failed'](name, done.why);
}

/** The Error state of a press that failed on the tablet: what failed and what to do (#256). */
function failedProblem(what: string): Problem {
  return {what, reason: copy['press.failedReason']};
}

/** The Error state of a failed press: its plain cause when known (#556), else what failed. */
function pressProblem(name: string, done: Extract<Done, {kind: 'failed'}>): Problem {
  return done.cause === 'guide-kept'
    ? {what: copy['press.guideKeptTitle'](name), reason: copy['press.guideKept']}
    : failedProblem(copy['press.failedTitle'](name));
}

/** Runs `edit`'s press; the value is the edit's outcome, or null when a permission was missing. */
export async function pressEdit(
  edit: EditDefinition,
  deps: PressDeps = PRESS_DEVICE,
): Promise<Done | null> {
  let missing = await deps.missing();
  if (missing.length > 0) {
    deps.log(`${edit.id}: missing ${missing.join(', ')}; opening Settings`);
    await deps.ask();
    // The answer arrived while the question showed: when it was Allow, this same press goes on (#538).
    missing = await deps.missing();
    if (missing.length > 0) {
      // Still not allowed: the person refused, so the view says what to do, and nothing runs; it
      // names both questions only when both are still missing, which the next press asks (#538).
      const step = missing.length > 1 ? copy['press.permissionStepBoth'] : copy['press.permissionStep'];
      deps.fail({what: copy['press.permissionTitle'], reason: step});
      return null;
    }
    deps.log(`${edit.id}: allowed in Settings; the press goes on`);
  }
  const done = await deps.edit(edit.id);
  const reason = reasonOf(edit.name, done);
  if (done.kind === 'failed' && !NO_FILE_PERMISSION.test(done.why)) {
    deps.log(`${edit.id}: failed: ${done.why}`);
    deps.fail(pressProblem(edit.name, done));
  } else if (reason) {
    deps.toast(reason);
  }
  await deps.sweep();
  return done;
}
