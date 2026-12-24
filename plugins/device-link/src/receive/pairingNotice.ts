/**
 * The pairing code on screen (#977): the Receive view shows it, with what to do, until the pairing
 * ends or the code is no longer valid, whether the person tapped «Receive» or the receive runs in
 * the background. The code of a Mac over LocalSend and the code of Ink Pages in the browser both
 * come here, so neither closes the view or shows only in a toast.
 */
import {PAIR_CODE_MS} from './remote';

export type PairingNotice = {
  /** `code` while the person can still type it, `ended` once the pairing ended. */
  phase: 'code' | 'ended';
  text: string;
};

/** How long the end of a pairing (paired, wrong code, locked) stays in the view. */
export const ENDED_SHOW_MS = 30 * 1000;

let notice: PairingNotice | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(next: PairingNotice | null) => void>();

export function pairingNotice(): PairingNotice | null {
  return notice;
}

function set(next: PairingNotice | null, ms: number): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  notice = next;
  if (next !== null) {
    timer = setTimeout(() => set(null, 0), ms);
  }
  listeners.forEach(listener => listener(next));
}

/** A code to type: shown for as long as it is valid. */
export function showPairingCode(text: string): void {
  set({phase: 'code', text}, PAIR_CODE_MS);
}

/** The pairing ended: the line replaces the code in the same view. */
export function endPairing(text: string): void {
  set({phase: 'ended', text}, ENDED_SHOW_MS);
}

/** Drops the notice, when the receive stops. */
export function clearPairing(): void {
  if (notice !== null) {
    set(null, 0);
  }
}

/** Calls `listener` on each change; answers the function that stops it. */
export function onPairingNotice(listener: (next: PairingNotice | null) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
