/**
 * One press of «Break Apart» or «Undo Break Apart» (#848): a toast says what changed, ui-kit's Error
 * state holds a refusal or a failure (#438), as Merge's presses do (src/merge/run.ts).
 */
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../copy';
import {showToast} from '../textBox';
import {working} from '../working';
import {
  breakIntoStrokes,
  DEVICE_STROKES_HOST,
  undoStrokes,
  type StrokesDone,
  type StrokesHost,
  type UndoStrokesDone,
} from './strokes';

export type ShowHost = {
  toast: (text: string) => void;
  fail: (problem: Problem) => void;
  log: (line: string) => void;
};

export async function runBreakApart(host: StrokesHost & ShowHost): Promise<StrokesDone> {
  const done = await breakIntoStrokes(host);
  if (done.kind === 'converted') {
    host.toast(copy['breakApart.done'](done.strokes + done.restored));
  } else if (done.kind === 'parts') {
    host.toast(copy['breakApart.parts']);
  } else if (done.kind === 'refused' || done.kind === 'failed') {
    host.log(`break apart: ${done.why}`);
    host.fail({what: copy['breakApart.failed'], reason: done.why});
  }
  return done;
}

export async function runUndoBreakApart(host: StrokesHost & ShowHost): Promise<UndoStrokesDone> {
  const done = await undoStrokes(host);
  if (done.kind === 'undone') {
    host.toast(copy['breakApart.undone']);
  } else if (done.kind === 'nothing') {
    host.toast(done.why);
  } else {
    host.log(`undo break apart: ${done.why}`);
    host.fail({what: copy['breakApart.undoFailed'], reason: done.why});
  }
  return done;
}

export const BREAK_APART_HOST: StrokesHost & ShowHost = {
  ...DEVICE_STROKES_HOST,
  toast: showToast,
  fail: problem => working.hold(problem),
};
