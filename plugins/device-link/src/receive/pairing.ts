/**
 * The pairing line the Receive view shows (#977): the code to type, then how the pairing ended.
 * A code line stays until its time is up (`PAIR_CODE_MS`) or an end replaces it; an end line stays
 * until the next code or until the receive ends. It never closes the view, as an item's line does.
 */
export type PairingLine = {text: string; ends: boolean};

let current: PairingLine | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(next: PairingLine | null) => void>();

function set(next: PairingLine | null): void {
  current = next;
  listeners.forEach(listener => listener(next));
}

/** Shows a code for `ms`, or an end line (`ms` null) until the next code or the receive's end. */
export function showPairing(text: string, ms: number | null): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  set({text, ends: ms === null});
  if (ms !== null) {
    timer = setTimeout(() => {
      timer = null;
      set(null);
    }, ms);
  }
}

/** Clears the line, when the receive ends. */
export function clearPairing(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (current !== null) {
    set(null);
  }
}

export function pairingLine(): PairingLine | null {
  return current;
}

/** Calls `listener` on each change; answers the function that stops it. */
export function onPairing(listener: (next: PairingLine | null) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
