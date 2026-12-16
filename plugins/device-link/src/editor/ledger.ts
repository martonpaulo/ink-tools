/**
 * The ids of Ink Pages' edits and their answers, kept across a restart of the plugin (#888): the
 * Mac names each edit with a random id, so an edit sent again after a lost answer gets the saved
 * answer and never writes twice. One ledger serves every route an edit comes by.
 *
 * `started` is on disk before the first write to the note, and `done` or `refused` after the last.
 * So an entry still `started` with no run alive is an edit nobody knows the end of. The file keeps
 * counts, element numbers and places, never a note's path or text.
 *
 * shortcut: after a reinstall or a broken file the next edit starts a new ledger, and an id that 50
 * newer ones pushed out is forgotten too, so an edit in doubt from before then answers `none`. Keep
 * the ledger's own start time beside the state when a second computer edits one tablet.
 */
import {oneAtATime} from '@ink-tools/plugin-files';
import type {ActionResult, Result} from '@ink-tools/sn-adapter/official';

/** An edit's id: 32 lowercase hex characters, random on the Mac. */
export const EDIT_ID = /^[0-9a-f]{32}$/;
/** The newest entries kept, and the file's size, below the 64 KB `TextFiles` reads. */
export const LEDGER_LIMITS = {entries: 50, bytes: 48 * 1024};

/** What an edit answered, as counts: the results with no text read from the note, and a refusal's name and step. */
export type SavedAnswer = {
  open: boolean;
  written: number;
  partial: boolean;
  results: object[];
  refusal?: string;
  step?: number;
  sdkCode?: number;
};
export type LedgerEntry = {edit: string; sum: string; at: number} & (
  | {state: 'started'}
  | {state: 'done' | 'refused'; answer: SavedAnswer}
);
/** An id's entry, `none` for an id the ledger does not hold, `no-ledger` when there is no ledger to ask. */
export type Found = LedgerEntry | {state: 'none' | 'no-ledger'};

/** The ledger's one file: `read` answers null when it does not exist, `write` replaces it whole. */
export type LedgerFile = {
  read(): Promise<Result<string | null>>;
  write(text: string): Promise<Result<unknown>>;
};

/** A polynomial hash below 2^32, enough to tell an id used again for another edit; it guards no secret. */
const CHECKSUM = {base: 31, modulus: 2 ** 32};

/** The checksum of an edit: its note's path and its operations as the plugin parsed them. */
export function editSum(path: string, ops: object[]): string {
  const text = JSON.stringify([path, ops]);
  let sum = 0;
  for (let index = 0; index < text.length; index++) {
    sum = (sum * CHECKSUM.base + text.charCodeAt(index)) % CHECKSUM.modulus;
  }
  return sum.toString(16);
}

/** The entries of the file's text, oldest first, or null when it is no ledger. */
function parse(text: string | null): LedgerEntry[] | null {
  if (text === null) {
    return null;
  }
  try {
    const {version, entries} = JSON.parse(text) as {version?: unknown; entries?: unknown};
    return version === 1 && Array.isArray(entries) && entries.every(isEntry) ? entries : null;
  } catch {
    return null;
  }
}

function isEntry(value: unknown): value is LedgerEntry {
  const entry = (value ?? {}) as Record<string, unknown>;
  const ended = (entry.state === 'done' || entry.state === 'refused') && typeof entry.answer === 'object' && entry.answer !== null;
  return typeof entry.edit === 'string' && typeof entry.sum === 'string' && (entry.state === 'started' || ended);
}

/** The file's text with the newest entries that fit; every field is ASCII, so a character is a byte. */
function fitted(entries: LedgerEntry[]): string {
  let kept = entries.slice(-LEDGER_LIMITS.entries);
  let text = JSON.stringify({version: 1, entries: kept});
  while (text.length >= LEDGER_LIMITS.bytes && kept.length > 1) {
    kept = kept.slice(1);
    text = JSON.stringify({version: 1, entries: kept});
  }
  return text;
}

export class EditLedger {
  /** The edits running now, by id, so a repeat joins its run whichever route it came by. */
  private readonly live = new Map<string, {sum: string; run: Promise<ActionResult>}>();

  constructor(
    private readonly file: LedgerFile,
    private readonly now: () => number = Date.now,
  ) {}

  /** The checksum and the answer to come of the run of `edit`, while it runs. */
  running(edit: string): {sum: string; run: Promise<ActionResult>} | undefined {
    return this.live.get(edit);
  }

  /** Runs `edit`, so that a repeat meanwhile finds it with `running`. */
  track(edit: string, sum: string, work: () => Promise<ActionResult>): Promise<ActionResult> {
    const run = work().finally(() => this.live.delete(edit));
    this.live.set(edit, {sum, run});
    return run;
  }

  /** What is known of `edit`. A file that is missing, broken or unreadable is `no-ledger`, never `none`. */
  async find(edit: string): Promise<Found> {
    const text = await oneAtATime(LEDGER_QUEUE, () => this.file.read());
    const entries = text.ok ? parse(text.value) : null;
    if (entries === null) {
      return {state: 'no-ledger'};
    }
    return entries.find(entry => entry.edit === edit) ?? {state: 'none'};
  }

  /** Puts `edit` on disk as started. Throws when it is not there, and then nothing may be written to the note. */
  begin(edit: string, sum: string): Promise<void> {
    return this.change(edit, {edit, sum, at: this.now(), state: 'started'});
  }

  /** Puts the end of `edit` on disk, with its answer. */
  finish(edit: string, sum: string, state: 'done' | 'refused', answer: SavedAnswer): Promise<void> {
    return this.change(edit, {edit, sum, at: this.now(), state, answer});
  }

  /** Forgets `edit`, which wrote nothing, so it can be sent again. */
  drop(edit: string): Promise<void> {
    return this.change(edit, null);
  }

  /** Replaces the entry of `edit` with `next`, the newest one, in one read and one write. */
  private change(edit: string, next: LedgerEntry | null): Promise<void> {
    return oneAtATime(LEDGER_QUEUE, async () => {
      const text = await this.file.read();
      if (!text.ok) {
        throw new Error(`the edit ledger did not read: ${text.message}`);
      }
      const others = (parse(text.value) ?? []).filter(entry => entry.edit !== edit);
      const saved = await this.file.write(fitted(next ? [...others, next] : others));
      if (!saved.ok) {
        throw new Error(`the edit ledger did not save: ${saved.message}`);
      }
    });
  }
}

/** The queue every read and write of the ledger waits in, as two routes change one file. */
const LEDGER_QUEUE = 'edit-ledger';
