/** The two-way sync with Telegram «Saved Messages», over a fake client, Digest and state file (#42). */
import type {DigestEntry} from '@ink-tools/sn-adapter';
import type {DeviceDigest} from '../src/digestStore';
import {
  createSavedMessagesSync,
  savedMessagesCodec,
  SENT_KEPT,
  toDigestEntry,
  type OutgoingItem,
  type SavedMessage,
  type SavedMessagesClient,
  type SavedMessagesState,
} from '../src/savedMessages';
import type {StoredState} from '../src/syncState';

/** «Saved Messages» as a list; the cursor is the count of changes read. A send can stop halfway. */
function telegram() {
  const changes: SavedMessage[] = [];
  let next = 100;
  let failAfterSend = false;
  const client: SavedMessagesClient = {
    send: async (item: OutgoingItem) => {
      const id = String(next++);
      changes.push({id, text: item.text, url: item.kind === 'image' ? `file:${item.path}` : '', sentAt: next});
      if (failAfterSend) {throw new Error('the connection dropped after the send');}
      return id;
    },
    changes: async cursor => {
      const from = cursor === null ? 0 : Number(cursor);
      return {messages: changes.slice(from), cursor: String(changes.length)};
    },
  };
  const fromPhone = (text: string) => changes.push({id: String(next++), text, url: '', sentAt: next});
  const edit = (id: string, text: string) => {
    const old = changes.find(m => m.id === id)!;
    changes.push({...old, text});
  };
  return {client, fromPhone, edit, dropAfterSend: () => (failAfterSend = true)};
}

/** The Digest by identifier: a second write of one id updates it. */
function digest(refuse = new Set<string>()) {
  const kept = new Map<string, DigestEntry>();
  const device: DeviceDigest = {
    write: async entries => {
      const result = {inserted: 0, updated: 0, failed: [] as Array<{sourceId: string; reason: string}>};
      for (const e of entries) {
        if (refuse.has(e.sourceId)) {
          result.failed.push({sourceId: e.sourceId, reason: 'refused'});
          continue;
        }
        result[kept.has(e.sourceId) ? 'updated' : 'inserted'] += 1;
        kept.set(e.sourceId, e);
      }
      return result;
    },
  };
  return {device, kept};
}

/** A state file that survives a new sync object, as the durable store does across a restart. */
function file(): StoredState<SavedMessagesState> {
  let text: string | null = null;
  return {
    load: async () => ({ok: true, value: text === null ? savedMessagesCodec.empty() : savedMessagesCodec.decode(JSON.parse(text), 1), from: text === null ? 'none' : 'file'}),
    save: async value => {
      text = JSON.stringify(savedMessagesCodec.encode(value));
    },
    clear: async () => {
      text = null;
    },
  };
}

const note = (text: string): OutgoingItem => ({kind: 'text', text, path: ''});

test('a message sent from the phone becomes one Digest entry, and a second pass adds nothing (#42)', async () => {
  const tg = telegram();
  const dg = digest();
  const sync = createSavedMessagesSync(tg.client, dg.device, file());
  tg.fromPhone('Buy paper');
  expect(await sync.receive()).toEqual({inserted: 1, updated: 0, failed: [], own: 0});
  expect(await sync.receive()).toEqual({inserted: 0, updated: 0, failed: [], own: 0});
  expect([...dg.kept.values()].map(e => e.text)).toEqual(['Buy paper']);
});

test('what the tablet sent is never imported back, also after a restart', async () => {
  const tg = telegram();
  const dg = digest();
  const state = file();
  await createSavedMessagesSync(tg.client, dg.device, state).send(note('From the tablet'));
  await createSavedMessagesSync(tg.client, dg.device, state).send({kind: 'image', text: '', path: '/a.png'});
  tg.fromPhone('From the phone');
  const restarted = createSavedMessagesSync(tg.client, dg.device, state);
  expect(await restarted.receive()).toEqual({inserted: 1, updated: 0, failed: [], own: 2});
  expect([...dg.kept.values()].map(e => e.text)).toEqual(['From the phone']);
});

test('a send that stopped before its id was written down is still known as ours', async () => {
  const tg = telegram();
  const dg = digest();
  const state = file();
  tg.dropAfterSend();
  await expect(createSavedMessagesSync(tg.client, dg.device, state).send(note('Half sent'))).rejects.toThrow(/dropped/);
  expect(await createSavedMessagesSync(tg.client, dg.device, state).receive()).toMatchObject({inserted: 0, own: 1});
  expect(dg.kept.size).toBe(0);
  const after = await state.load();
  expect(after.ok && after.value).toMatchObject({sent: ['100'], pending: []});
});

test('an edited message updates its entry', async () => {
  const tg = telegram();
  const dg = digest();
  const sync = createSavedMessagesSync(tg.client, dg.device, file());
  tg.fromPhone('Frist');
  await sync.receive();
  tg.edit('100', 'First');
  expect(await sync.receive()).toMatchObject({inserted: 0, updated: 1});
  expect(dg.kept.get('telegram-100')?.text).toBe('First');
});

test('a refused entry keeps the cursor, so the next pass writes it again', async () => {
  const tg = telegram();
  const refuse = new Set(['telegram-100']);
  const dg = digest(refuse);
  const sync = createSavedMessagesSync(tg.client, dg.device, file());
  tg.fromPhone('Refused once');
  tg.fromPhone('Fine');
  expect(await sync.receive()).toMatchObject({inserted: 1, failed: [{sourceId: 'telegram-100', reason: 'refused'}]});
  refuse.clear();
  expect(await sync.receive()).toMatchObject({inserted: 1, updated: 1, failed: []});
});

test('a state file that does not load stops the pass, never starts over', async () => {
  const tg = telegram();
  const broken: StoredState<SavedMessagesState> = {...file(), load: async () => ({ok: false, message: 'bad JSON'})};
  await expect(createSavedMessagesSync(tg.client, digest().device, broken).receive()).rejects.toThrow(/did not load: bad JSON/);
});

test('the state keeps the last sends only, and a malformed state file is refused', async () => {
  const tg = telegram();
  const state = file();
  const sync = createSavedMessagesSync(tg.client, digest().device, state);
  await state.save({cursor: null, sent: Array.from({length: SENT_KEPT}, (_, i) => `s${i}`), pending: []});
  await sync.send(note('One more'));
  const after = await state.load();
  expect(after.ok && after.value.sent).toHaveLength(SENT_KEPT);
  expect(after.ok && after.value.sent.at(-1)).toBe('100');
  expect(() => savedMessagesCodec.decode({cursor: 1, sent: [], pending: []}, 1)).toThrow(/malformed/);
});

test('an entry is named by its message id, which must be a number', () => {
  expect(toDigestEntry({id: '42', text: 'Hi', url: '', sentAt: 5})).toEqual({sourceId: 'telegram-42', title: '', text: 'Hi', url: '', savedAt: 5});
  expect(() => toDigestEntry({id: '4_2', text: 'Hi', url: '', sentAt: 5})).toThrow(/not a number/);
});
