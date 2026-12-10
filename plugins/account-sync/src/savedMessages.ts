/**
 * The two-way sync between the tablet's Digest and the person's Telegram «Saved Messages» (#42),
 * over two interfaces: `SavedMessagesClient`, which the TDLib client implements on the tablet (owner
 * decision D182 A, docs/research/2026-11-telegram-saved-messages.md), and `DeviceDigest`. Both are
 * fakes in the tests, so this file holds the rules and no Telegram or provider call.
 *
 * - Send: the tablet sends text or one picture; the kind is the person's choice, which ink-core's
 *   `preselect` only preselects.
 * - Receive: every message new or edited since the last pass becomes a Digest entry named by its
 *   message id, so a second pass updates it and never adds it twice.
 * - Never re-import what the tablet sent: each send is written down before it leaves, and its
 *   message id after, in the state file, so the rule holds after a restart and after a send that
 *   stopped halfway.
 */
import type {DigestEntry} from '@ink-tools/sn-adapter';
import type {DurableCodec} from '@ink-tools/plugin-files';
import type {SendKind} from '@ink-tools/ink-core/sendKind';
import type {DeviceDigest, DigestWriteResult} from './digestStore';
import type {StoredState} from './syncState';

/** One message of «Saved Messages», as the client reads it. */
export interface SavedMessage {
  /** Telegram's message id: digits only. */
  id: string;
  /** The text, or a picture's caption; '' for a picture with none. */
  text: string;
  /** A picture's address; '' for text. The Digest stores text only (digest research note, section 7). */
  url: string;
  /** When it was sent, in ms. */
  sentAt: number;
}

/** What the tablet sends. */
export interface OutgoingItem {
  kind: SendKind;
  /** The text, or the picture's caption. */
  text: string;
  /** The picture file, for `image`. */
  path: string;
}

/** The Telegram side: the person's own chat, through the official user API. */
export interface SavedMessagesClient {
  /** Sends one item to «Saved Messages»; answers the new message's id. */
  send(item: OutgoingItem): Promise<string>;
  /**
   * The messages new or edited after `cursor` (null: from now on, none of the history), and the
   * cursor to give next time.
   */
  changes(cursor: string | null): Promise<{messages: SavedMessage[]; cursor: string}>;
}

/** What survives a restart. */
export interface SavedMessagesState {
  /** The client's cursor after the last pass that wrote every change; null before the first. */
  cursor: string | null;
  /** Ids of the messages the tablet sent, newest last. */
  sent: string[];
  /** Sends written down before they left, by their fingerprint; a message that matches one is ours. */
  pending: string[];
}

/**
 * shortcut: the tablet keeps the ids of its last 1,000 sends only, so an edit to an older one
 * comes back as a Digest entry; upgrade to a longer list or a send marker when a person meets it.
 */
export const SENT_KEPT = 1000;

export const savedMessagesCodec: DurableCodec<SavedMessagesState> = {
  version: 1,
  empty: () => ({cursor: null, sent: [], pending: []}),
  decode: data => {
    const value = data as Partial<SavedMessagesState> | null;
    const strings = (list: unknown) => Array.isArray(list) && list.every(each => typeof each === 'string');
    if (!value || (value.cursor !== null && typeof value.cursor !== 'string') || !strings(value.sent) || !strings(value.pending)) {
      throw new Error('the Saved Messages state is malformed');
    }
    return {cursor: value.cursor, sent: [...(value.sent as string[])], pending: [...(value.pending as string[])]};
  },
  encode: value => value,
};

/** How a send and the message it becomes are matched: the same kind and the same text. */
export const fingerprint = (kind: SendKind, text: string): string => `${kind}:${text.trim()}`;

const kindOf = (message: SavedMessage): SendKind => (message.url !== '' ? 'image' : 'text');

/** The Digest entry of one received message; its id becomes the entry's identifier. */
export function toDigestEntry(message: SavedMessage): DigestEntry {
  if (!/^\d+$/.test(message.id)) {throw new Error(`Telegram message id ${JSON.stringify(message.id)} is not a number`);}
  return {sourceId: `telegram-${message.id}`, title: '', text: message.text, url: message.url, savedAt: message.sentAt};
}

export interface ReceiveResult extends DigestWriteResult {
  /** Messages skipped because the tablet sent them. */
  own: number;
}

export interface SavedMessagesSync {
  send(item: OutgoingItem): Promise<string>;
  receive(): Promise<ReceiveResult>;
}

async function loaded(store: StoredState<SavedMessagesState>): Promise<SavedMessagesState> {
  const load = await store.load();
  // An unreadable state is an error, never an empty one, or every message the tablet sent would come back.
  if (!load.ok) {throw new Error(`the Saved Messages state did not load: ${load.message}`);}
  return load.value;
}

export function createSavedMessagesSync(
  client: SavedMessagesClient,
  digest: DeviceDigest,
  store: StoredState<SavedMessagesState>,
): SavedMessagesSync {
  return {
    async send(item) {
      const mark = fingerprint(item.kind, item.text);
      const before = await loaded(store);
      await store.save({...before, pending: [...before.pending, mark]});
      const id = await client.send(item);
      const after = await loaded(store);
      const pending = [...after.pending];
      pending.splice(pending.indexOf(mark), 1);
      await store.save({...after, pending, sent: [...after.sent, id].slice(-SENT_KEPT)});
      return id;
    },

    async receive() {
      const state = await loaded(store);
      const {messages, cursor} = await client.changes(state.cursor);
      const sent = new Set(state.sent);
      const pending = [...state.pending];
      const adopted: string[] = [];
      const entries: DigestEntry[] = [];
      for (const message of messages) {
        if (sent.has(message.id)) {continue;}
        const at = pending.indexOf(fingerprint(kindOf(message), message.text));
        if (at >= 0) {
          // A send that stopped before its id was written down: the message is ours.
          pending.splice(at, 1);
          adopted.push(message.id);
          sent.add(message.id);
          continue;
        }
        entries.push(toDigestEntry(message));
      }
      const own = messages.length - entries.length;
      const written = entries.length ? await digest.write(entries) : {inserted: 0, updated: 0, failed: []};
      // The cursor moves on only when every change is in the Digest; the writes are by identifier,
      // so the next pass may write the others again safely.
      await store.save({
        cursor: written.failed.length ? state.cursor : cursor,
        sent: [...state.sent, ...adopted].slice(-SENT_KEPT),
        pending,
      });
      return {...written, own};
    },
  };
}
