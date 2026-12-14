/** The tablet's side of Gestures (#270): every SDK call through sn-adapter (#101), files through Smart Pen's own module. */
import {
  getCurrentPageNum,
  getCurrentTotalPages,
  hasPermission,
  jumpToPage,
  onMotion,
  SHARED_FOLDER,
  SHARED_FOLDER_PERMISSIONS,
} from '@ink-tools/sn-adapter/official';
import {readText, writeText} from '@ink-tools/plugin-files';
import {working} from '../../working';
import {gestureRequirements, REQUEST_FILE} from './requirement';
import type {GesturesHost} from './run';
import {NATIVE_ONE_SHOT} from '../../ticks';

export const GESTURE_REQUIREMENTS = gestureRequirements(SHARED_FOLDER, SHARED_FOLDER_PERMISSIONS);

export const DEVICE: GesturesHost = {
  has: permission => hasPermission(permission),
  read: path => readText(path),
  write: (path, text) => writeText(path, text),
  onMotion: listener => onMotion(listener),
  pageCount: () => getCurrentTotalPages(),
  currentPage: () => getCurrentPageNum(),
  jumpToPage: page => jumpToPage(page),
  fail: problem => working.hold(problem),
  requirements: GESTURE_REQUIREMENTS,
  requestPath: `${SHARED_FOLDER}/${REQUEST_FILE}`,
  // A finger tap comes with no view open: its timers run on the native ticks (#298).
  timers: NATIVE_ONE_SHOT,
  now: () => Date.now(),
  log: line => console.log(`SmartPen: gestures: ${line}`),
};
