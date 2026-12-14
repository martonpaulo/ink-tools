/**
 * The pick of «Send Page» and «Send Selection» (#307): the view lists the saved devices, read with
 * no search, and «Other Devices…», which searches and lists the receivers found that are not saved
 * (#670); with none saved, the receivers one search finds. One tap sends to that one under the «Loading…» strip, then the toast says
 * how it went. A selection first asks how to send: as text, in an editable preview, or as an image,
 * preselected by `preselect`. Back or × closes the view, and nothing is sent.
 */
import {copy} from '../copy';
import {baseName} from './sendNote';
import {Device} from '../localsend/protocol';
import type {Failure, Outcome} from './sendPng';
import type {SelectionRead, SendKind} from '@ink-tools/ink-core/sendKind';

/**
 * What a send captures: the open page, the lasso selection, the whole open note (#504), or a file
 * the person picked on the tablet (#761).
 */
export type Capture = 'page' | 'selection' | 'note' | {file: string};

/** The pick view's title for each send (#307, #504, #761). */
export function captureTitle(capture: Capture): string {
  if (typeof capture !== 'string') {
    return copy.sendFile;
  }
  return {page: copy.sendPage, selection: copy.sendSelection, note: copy.sendNote}[capture];
}

/** The list's caption: «Send to», or «Send Plan.pdf to» for a picked file, so the list names it (#761). */
export function captureCaption(capture: Capture): string {
  return typeof capture === 'string' ? copy.devices : copy.sendFileTo(baseName(capture.file));
}

export type PickState =
  | {phase: 'idle'}
  /**
   * `saved`: the list is the saved devices, and its last row is «Other Devices…» (#670); `noOthers`:
   * that search found no other device, and the list says so.
   */
  | {phase: 'picking'; capture: Capture; devices: Device[]; saved: boolean; noOthers?: boolean}
  /** «Other Devices…» searches (#670); the view shows the search line. */
  | {phase: 'searching'; capture: Capture}
  /** The selection is read for the choice, after the tap on its receiver. */
  | {phase: 'reading'; device: Device}
  /** Text or image for the selection; `text` is the preview as the person edited it. */
  | {phase: 'choosing'; device: Device; kind: SendKind; text: string}
  /**
   * The search found no receiver: the view shows Settings with «No LocalSend device found», also
   * in front of a background receive's view (#636).
   */
  | {phase: 'none'};

const IDLE: PickState = {phase: 'idle'};
let state: PickState = IDLE;
const listeners = new Set<(next: PickState) => void>();

export function pickState(): PickState {
  return state;
}

function setState(next: PickState): void {
  state = next;
  listeners.forEach(listener => listener(next));
}

/** Calls `listener` on each change; answers the function that stops it. */
export function onPickState(listener: (next: PickState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved devices, or the ones a search found (never empty): the view lists them (#670). */
export function startPick(capture: Capture, devices: Device[], saved: boolean = false): void {
  setState({phase: 'picking', capture, devices, saved});
}

/** The search found no receiver (#636): Settings shows its «No LocalSend device found». */
export function showNoReceiver(): void {
  setState({phase: 'none'});
}

/**
 * A press on «Receive» drops a no-receiver Settings left from a send, so the Receive view, with
 * «Stop», shows (#636).
 */
export function clearNoReceiver(): void {
  if (state.phase === 'none') {
    setState(IDLE);
  }
}

export type PickDeps = {
  /** Sends the capture to the picked receiver; answers its outcome. */
  send(capture: Capture, device: Device): Promise<Outcome>;
  /** «Other Devices…» (#670): the receivers one search finds that are not saved. */
  others(): Promise<Device[]>;
  /** Reads the lasso for the choice: its recognized text and the preselected kind. */
  read(): Promise<SelectionRead>;
  /** Sends the selection's text, as the person left it, to the picked receiver. */
  sendText(device: Device, text: string): Promise<Outcome>;
  /** Runs the send under the «Loading…» strip, which closes the view when it ends. */
  run(task: () => Promise<Outcome>): Promise<Outcome>;
  toast(line: string): void;
  /** Holds a failure on the tablet on the Error state, with its reason and Close (#256). */
  fail(failure: Failure): void;
  log(line: string): void;
  closeView(): void;
};

/**
 * A tap on one receiver: a page, a note or a file is sent once to it; only a selection is read, then
 * waits for the choice of text or image (`confirmChoice`). A tap with no list open is ignored.
 */
export async function pickDevice(deps: PickDeps, device: Device): Promise<void> {
  if (state.phase !== 'picking') {
    return;
  }
  const {capture} = state;
  // Only a selection asks text or image: a note once went through the lasso read too (#761).
  if (capture !== 'selection') {
    setState(IDLE);
    await runSend(deps, () => deps.send(capture, device));
    return;
  }
  const reading: PickState = {phase: 'reading', device};
  setState(reading);
  let read: SelectionRead;
  try {
    read = await deps.read();
  } catch (error) {
    deps.log(`read the selection failed: ${String(error)}`);
    read = {text: '', kind: 'image'};
  }
  // Back or × while the lasso was read closed the view: nothing more.
  if (pickState() === reading) {
    setState({phase: 'choosing', device, ...read});
  }
}

/**
 * «Other Devices…» under the saved devices (#670): one search, then the receivers it found that are
 * not saved; a tap on one sends and saves it. None found returns to the saved list with a line that
 * no other device was found. Back or × during the search closes the view.
 */
export async function findOthers(deps: Pick<PickDeps, 'others' | 'log'>): Promise<void> {
  if (state.phase !== 'picking' || !state.saved) {
    return;
  }
  const before = state;
  const searching: PickState = {phase: 'searching', capture: before.capture};
  setState(searching);
  let found: Device[];
  try {
    found = await deps.others();
  } catch (error) {
    deps.log(`search for other devices failed: ${String(error)}`);
    found = [];
  }
  if (pickState() !== searching) {
    return;
  }
  setState(
    found.length === 0
      ? {phase: 'picking', capture: searching.capture, devices: before.devices, saved: true, noOthers: true}
      : {phase: 'picking', capture: searching.capture, devices: found, saved: false},
  );
}

/** The switch between text and image, at any time while the choice shows. */
export function chooseKind(kind: SendKind): void {
  if (state.phase === 'choosing') {
    setState({...state, kind});
  }
}

/** An edit of the text preview; the edited text is what a text send sends. */
export function editText(text: string): void {
  if (state.phase === 'choosing') {
    setState({...state, text});
  }
}

/** True when the choice can be sent: an image, or a text that is not blank. */
export function canSend(choice: Extract<PickState, {phase: 'choosing'}>): boolean {
  return choice.kind === 'image' || choice.text.trim() !== '';
}

/** «Send» on the choice: sends the selection once, as the chosen kind. */
export async function confirmChoice(deps: PickDeps): Promise<void> {
  if (state.phase !== 'choosing' || !canSend(state)) {
    return;
  }
  const {device, kind, text} = state;
  setState(IDLE);
  await runSend(deps, () =>
    kind === 'text' ? deps.sendText(device, text) : deps.send('selection', device),
  );
}

async function runSend(deps: PickDeps, send: () => Promise<Outcome>): Promise<void> {
  try {
    const outcome = await deps.run(async () => {
      const ended = await send();
      // Held under the strip, so the view stays open on it: after a close the host ignored the next
      // show (#582, #840).
      if (ended.kind === 'failed') {
        deps.fail(ended);
      }
      return ended;
    });
    if (outcome.kind === 'toast') {
      deps.toast(outcome.text);
    }
  } catch (error) {
    // The strip holds the failure on its Error state.
    deps.log(`send failed: ${String(error)}`);
  }
}

/** Back or ×: the list or the choice closes and nothing is sent. */
export function cancelPick(deps: Pick<PickDeps, 'closeView'>): void {
  setState(IDLE);
  deps.closeView();
}
