/**
 * The «Send Text» view's state (#99): the lasso is read when the button is pressed, then the view
 * shows the recognised text with the saved devices, or the receivers found when none is saved, one
 * tap each to send (#307, #670), and «Other Devices…» under saved ones, and «Cancel»,
 * or «No text recognized» with «Close». With no receiver found, the view shows Settings and its
 * «No LocalSend device found».
 */
import type {Problem} from '@ink-tools/ui-kit';
import {Device} from '../localsend/protocol';
import type {Failure, Outcome} from './sendPng';

export type TextState =
  | {phase: 'idle'}
  | {phase: 'reading'}
  /** `saved`: the saved devices, with «Other Devices…» last (#670); `searching` while it searches. */
  | {phase: 'ready'; text: string; devices: Device[]; saved: boolean; searching?: boolean; noOthers?: boolean}
  | {phase: 'empty'}
  | {phase: 'sending'; text: string; devices: Device[]; saved: boolean; to: Device};

const IDLE: TextState = {phase: 'idle'};
let state: TextState = IDLE;
const listeners = new Set<(next: TextState) => void>();

export function textState(): TextState {
  return state;
}

function setState(next: TextState): void {
  state = next;
  listeners.forEach(listener => listener(next));
}

/** Calls `listener` on each change; answers the function that stops it. */
export function onTextState(listener: (next: TextState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type TextDeps = {
  /** Asks for each declared permission; the first refused one, or null (#163). */
  permissions(): Promise<string | null>;
  /** The Needs state of a refused permission: its name and the steps that allow it (#256). */
  refused(permission: string): Problem;
  /** The lassoed handwriting as text; null when none was recognised or the call failed. */
  read(): Promise<string | null>;
  /**
   * The saved devices, the last used first, with no search; with none saved, the receivers one
   * search finds (#307, #670); empty when none answers.
   */
  devices(): Promise<{devices: Device[]; saved: boolean}>;
  /** «Other Devices…» (#670): the receivers one search finds that are not saved. */
  others(): Promise<Device[]>;
  /** Sends the text; answers its outcome. */
  send(device: Device, text: string): Promise<Outcome>;
  closeView(): void;
  toast(line: string): void;
  /** Holds a send that failed on the Error state, which stays open until Close (#840). */
  fail(failure: Failure): void;
  /** Holds the Needs state on the view, which stays open until Close (#428). */
  needs(problem: Problem): void;
  /** Shows Settings with «No LocalSend device found», whatever the receive state (#636). */
  none(): void;
};

/** The button press: reads the lasso and shows what it found. A press while one runs is ignored. */
export async function startTextSend(deps: TextDeps): Promise<void> {
  if (state.phase !== 'idle') {
    return;
  }
  setState({phase: 'reading'});
  const missing = await deps.permissions();
  if (missing !== null) {
    // The view stays open on the Needs state; its Close closes it (#428).
    setState(IDLE);
    deps.needs(deps.refused(missing));
    return;
  }
  const {devices, saved} = await deps.devices();
  if (devices.length === 0) {
    // The view shows Settings, with «No LocalSend device found», in front of any receive (#636).
    setState(IDLE);
    deps.none();
    return;
  }
  const text = await deps.read();
  setState(
    text === null || text.trim() === '' ? {phase: 'empty'} : {phase: 'ready', text, devices, saved},
  );
}

/**
 * «Other Devices…» under the saved devices (#670): one search, then the receivers found that are
 * not saved, under the same text; none found returns to the saved list with a line saying so.
 */
export async function findOtherText(deps: Pick<TextDeps, 'others'>): Promise<void> {
  if (state.phase !== 'ready' || !state.saved || state.searching) {
    return;
  }
  const before = state;
  const searching: TextState = {...before, devices: [], searching: true, noOthers: undefined};
  setState(searching);
  const found = await deps.others().catch(() => []);
  if (textState() !== searching) {
    return;
  }
  if (found.length === 0) {
    setState({phase: 'ready', text: searching.text, devices: before.devices, saved: true, noOthers: true});
    return;
  }
  setState({phase: 'ready', text: searching.text, devices: found, saved: false});
}

/**
 * A tap on one receiver of the list: sends once to it, then closes the view with the toast, or
 * holds the failure on the view (#840).
 */
export async function confirmTextSend(deps: TextDeps, device: Device): Promise<void> {
  if (state.phase !== 'ready' || state.searching) {
    return;
  }
  const {text, devices, saved} = state;
  setState({phase: 'sending', text, devices, saved, to: device});
  try {
    const outcome = await deps.send(device, text);
    if (outcome.kind === 'failed') {
      deps.fail(outcome);
    } else {
      deps.closeView();
      deps.toast(outcome.text);
    }
  } finally {
    setState(IDLE);
  }
}

/** «Cancel» or «Close»: nothing is sent. */
export function cancelTextSend(deps: Pick<TextDeps, 'closeView'>): void {
  if (state.phase === 'sending') {
    return;
  }
  setState(IDLE);
  deps.closeView();
}
