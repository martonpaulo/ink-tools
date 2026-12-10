/**
 * The writes to a service that are not confirmed yet (#765). Each one is kept with its `uuid` before
 * it is sent, sent again with the same `uuid` after a failure, which the service de-duplicates, and
 * removed once the service confirms it. A confirmed create stays, with its new id, until the link it
 * makes is saved (`clearConfirmed`): a restart in between still links the row, or reuses the
 * project it made (#812), and never sends it a second time.
 *
 * Generic: the command is the adapter's own shape; only the adapter knows what it means.
 */

/** One write as its adapter sends it. */
export interface OutboxCommand {
  type: string;
  args: Record<string, unknown>;
  /** The id a create names its new item by until the service answers the real one. */
  temp_id?: string;
}

export interface OutboxEntry {
  uuid: string;
  command: OutboxCommand;
  /** The tablet row a create comes from, so a lost answer still links it. */
  localId?: string;
  /** The content the row had when it was sent, the new link's fingerprint. */
  fingerprint?: string;
  /** Set once the service confirmed a create: its new id. */
  remoteId?: string;
}

/** The service's verdict on one entry: done, with the id a create made, or refused for good. */
export type OutboxVerdict = {ok: true; remoteId?: string} | {ok: false};

export interface Outbox {
  /** Every entry, as the state file keeps it. */
  entries(): OutboxEntry[];
  /** The entries not confirmed yet, to send again. */
  pending(): OutboxEntry[];
  /** The creates the service confirmed whose links are not saved yet. */
  confirmed(): OutboxEntry[];
  /** Keeps the entries on disk; the caller sends them only after this resolves. */
  add(entries: OutboxEntry[]): Promise<void>;
  /** Records the service's verdicts: a confirmed create keeps its entry with its id, the rest leave. */
  answered(verdicts: ReadonlyMap<string, OutboxVerdict>): Promise<void>;
  /** Drops the confirmed creates `settled` takes, once the links they made are kept. */
  clearConfirmed(settled: (entry: OutboxEntry) => boolean): void;
}

/** `persist` writes the entries to disk; a failure throws, and the caller sends nothing. */
export function createOutbox(initial: readonly OutboxEntry[] = [], persist: (entries: OutboxEntry[]) => Promise<void> = async () => {}): Outbox {
  let entries = [...initial];
  const save = () => persist([...entries]);
  return {
    entries: () => [...entries],
    pending: () => entries.filter(e => e.remoteId === undefined),
    confirmed: () => entries.filter(e => e.remoteId !== undefined),
    async add(added) {
      entries = [...entries, ...added];
      try {
        await save();
      } catch (error) {
        const uuids = new Set(added.map(e => e.uuid));
        entries = entries.filter(e => !uuids.has(e.uuid));
        throw error;
      }
    },
    async answered(verdicts) {
      if (!verdicts.size) {
        return;
      }
      entries = entries.flatMap(e => {
        const verdict = verdicts.get(e.uuid);
        if (!verdict) return [e];
        // A confirmed create waits, with its new id, for its link to be saved, also one with no tablet
        // row such as `project_add`, so a pass that fails after the answer never creates it again
        // (#812); any other confirmed or refused entry is done.
        if (verdict.ok && verdict.remoteId !== undefined) return [{...e, remoteId: verdict.remoteId}];
        return [];
      });
      await save();
    },
    clearConfirmed(settled) {
      entries = entries.filter(e => e.remoteId === undefined || !settled(e));
    },
  };
}

const HEX = 16;
/** The hex digits of a UUID, by group: 8-4-4-4-12. */
const UUID_GROUPS = [8, 4, 4, 4, 12];
const UUID_VERSION = '4';
/** The variant digit's two high bits are `10`: 8, 9, a or b. */
const UUID_VARIANTS = '89ab';

/** A random version 4 UUID. Todoist only needs a unique string; `random` is fixed in tests. */
export function newUuid(random: () => number = Math.random): string {
  const digit = () => Math.floor(random() * HEX).toString(HEX);
  const groups = UUID_GROUPS.map(n => Array.from({length: n}, digit).join(''));
  groups[2] = UUID_VERSION + groups[2].slice(1);
  groups[3] = UUID_VARIANTS[Math.floor(random() * UUID_VARIANTS.length)] + groups[3].slice(1);
  return groups.join('-');
}
