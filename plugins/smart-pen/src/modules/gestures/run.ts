/**
 * The Gestures module at run time (#270): it checks its requirements, then listens to the motion
 * listener. A tool action becomes the request file the accessibility service of #270 reads in the
 * shared folder, naming the toolbar button to press, and only with every requirement met. «Go to
 * last page» (#862) moves the open note from the plugin, so it acts whatever the check says. A
 * gesture mapped to nothing does nothing; a failed write is logged, and the next gesture writes
 * again; a failed page read or jump is logged and held in ui-kit's Error state.
 */
import type {Problem} from '@ink-tools/ui-kit/problem';
import {createDetector, type DetectorTimers, type Touch} from './detect';
import {
  checkGestures,
  type GestureCheck,
  type GestureRequirement,
  type RequirementPorts,
} from './requirement';
import {copy} from './copy';
import {getSettings, isToolAction, TOOLBAR_BUTTON, type Gesture, type ToolAction} from './settings';

type Answer<T> = {ok: true; value: T} | {ok: false; message: string};

export type GesturesHost = RequirementPorts & {
  onMotion(listener: (touch: Touch) => void): Answer<() => void>;
  write(path: string, text: string): Promise<Answer<unknown>>;
  /** The open note's page count. */
  pageCount(): Promise<Answer<number>>;
  /** The open note's page on screen, from 0. */
  currentPage(): Promise<Answer<number>>;
  /** Shows page `page`, from 0, of the open note. */
  jumpToPage(page: number): Promise<Answer<boolean>>;
  /** Holds ui-kit's Error state for a failure no view showed (#257). */
  fail(problem: Problem): void;
  requirements: readonly GestureRequirement[];
  requestPath: string;
  timers: DetectorTimers;
  now(): number;
  log(line: string): void;
};

/** The request file's content: one press, with an id that changes on each gesture. */
export function requestText(gesture: Gesture, action: ToolAction, at: number, seq: number): string {
  return JSON.stringify({id: `${at}-${seq}`, at, gesture, action, button: TOOLBAR_BUTTON[action]});
}

/**
 * Shows the open note's last page: the log line on success, or a failure. A note already on its
 * last page stays there with no jump, which also keeps the plugins button working (#214).
 */
export async function goToLastPage(host: GesturesHost): Promise<Answer<string>> {
  const [count, current] = await Promise.all([host.pageCount(), host.currentPage()]);
  if (!count.ok) {
    return {ok: false, message: `page count: ${count.message}`};
  }
  if (!current.ok) {
    return {ok: false, message: `current page: ${current.message}`};
  }
  if (!Number.isInteger(count.value) || count.value < 1) {
    return {ok: false, message: `page count: ${count.value}`};
  }
  const last = count.value - 1;
  if (current.value === last) {
    return {ok: true, value: `already on the last page (${count.value})`};
  }
  const jumped = await host.jumpToPage(last);
  if (!jumped.ok) {
    return {ok: false, message: `jumpToPage ${last}: ${jumped.message}`};
  }
  if (jumped.value !== true) {
    return {ok: false, message: `jumpToPage ${last}: answered ${String(jumped.value)}`};
  }
  return {ok: true, value: `page ${count.value} of ${count.value}`};
}

export function createGestures(host: GesturesHost) {
  let stop: (() => void) | null = null;
  let seq = 0;
  let last: GestureCheck | null = null;
  const detector = createDetector(gesture => {
    const action = getSettings()[gesture];
    if (action === 'none') {
      return;
    }
    if (action === 'lastPage') {
      const failed = (message: string) => {
        host.log(`${gesture}: lastPage failed: ${message}`);
        host.fail({what: copy['error.lastPage'], reason: copy['error.again']});
      };
      goToLastPage(host)
        .then(moved => (moved.ok ? host.log(`${gesture}: lastPage: ${moved.value}`) : failed(moved.message)))
        .catch(error => failed(String(error)));
      return;
    }
    if (!isToolAction(action)) {
      return;
    }
    if (last?.kind !== 'met') {
      host.log(`${gesture}: ${action} not pressed: Gestures' requirements are not met`);
      return;
    }
    seq += 1;
    host
      .write(host.requestPath, requestText(gesture, action, host.now(), seq))
      .then(written => {
        host.log(written.ok ? `${gesture}: ${action}` : `${gesture}: request not written: ${written.message}`);
      })
      .catch(error => host.log(`${gesture}: request not written: ${String(error)}`));
  }, host.timers);

  return {
    /**
     * Checks the requirements, then listens: a tool action acts only when every one is met, and
     * «Go to last page» acts either way (#862), so a mapping changed in Settings needs no restart.
     */
    async start(): Promise<GestureCheck> {
      last = await checkGestures(host.requirements, host);
      if (last.kind !== 'met') {
        host.log(`tool actions unavailable: ${last.kind === 'failed' ? last.reason : last.missing.map(need => need.kind === 'permission' ? need.permission : 'accessibility service').join(', ')}`);
      }
      if (!stop) {
        const listening = host.onMotion(detector.motion);
        if (!listening.ok) {
          last = {kind: 'failed', reason: `motion listener: ${listening.message}`};
          host.log(last.reason);
          return last;
        }
        stop = listening.value;
      }
      return last;
    },
    stop(): void {
      if (stop) {
        stop();
        stop = null;
      }
      detector.reset();
    },
    /** The last check, null before the first start. */
    get check(): GestureCheck | null {
      return last;
    },
    get listening(): boolean {
      return stop !== null;
    },
  };
}
