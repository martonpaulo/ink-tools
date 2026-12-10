/** The Digest store over an in-memory Knowledge provider (#42). */
import type {DigestEntry, Row} from '@ink-tools/sn-adapter';
import type {ContentRows} from '../src/deviceStores';
import {createDeviceDigest, savedCollection} from '../src/digestStore';

const BASE = 'content://com.ratta.supernote.knowledge.provider';
const INSERT = `${BASE}/knowledge/insert`;
const COUNT = `${BASE}/knowledge/count/by_unique_identifier/`;
const UPDATE = `${BASE}/knowledge/update/by_unique_identifier`;

const entry = (over: Partial<DigestEntry> = {}): DigestEntry => ({
  sourceId: 'a1',
  title: 'A page title',
  text: 'The excerpt.',
  url: 'https://example.com/a',
  savedAt: 1_700_000_000_000,
  ...over,
});

/** Answers the three paths the store calls, as the provider does; a delete is always refused. */
function knowledge(count?: (id: string) => Row[]) {
  const rows: Row[] = [];
  const idOf = (row: Row) => JSON.parse(String(row.metadata)).unique_identifier as string;
  const provider: ContentRows = {
    query: async uri => {
      if (!uri.startsWith(COUNT)) {throw new Error(`Unknown URI: ${uri}`);}
      const id = uri.slice(COUNT.length);
      return count ? count(id) : [{count: rows.filter(r => idOf(r) === id).length}];
    },
    insert: async (uri, row) => {
      if (uri !== INSERT) {throw new Error(`Unknown URI: ${uri}`);}
      rows.push({...row});
      return String(rows.length);
    },
    update: async (uri, _where, row) => {
      if (uri !== UPDATE) {throw new Error(`Unknown URI: ${uri}`);}
      const hit = rows.filter(r => idOf(r) === row.knowledge_unique_identifier);
      hit.forEach(r => Object.assign(r, row));
      return hit.length;
    },
    updateIn: async () => {
      throw new Error('the Digest store never updates by a list of ids');
    },
    remove: async () => {
      throw new Error('Permission denied: you are not authorized to invoke this interface.');
    },
  };
  return {provider, rows};
}

test('a new entry is inserted once, and a second write updates it (#42)', async () => {
  const {provider, rows} = knowledge();
  const digest = createDeviceDigest(provider);
  expect(await digest.write([entry()])).toEqual({inserted: 1, updated: 0, failed: []});
  expect(await digest.write([entry({text: 'Edited.'})])).toEqual({inserted: 0, updated: 1, failed: []});
  expect(rows).toHaveLength(1);
  expect(rows[0].content).toBe('A page title\n\nEdited.');
  expect(rows[0].source_type).toBe(4);
});

test('the collection given goes on the entry; an empty one leaves the default', async () => {
  const kb = knowledge();
  await createDeviceDigest(kb.provider, 'kb-saved').write([entry()]);
  expect(kb.rows[0].knowledge_base_unique_attribute).toBe('kb-saved');
  const plain = knowledge();
  await createDeviceDigest(plain.provider).write([entry()]);
  expect(plain.rows[0]).not.toHaveProperty('knowledge_base_unique_attribute');
});

test('a missing count is a failure, never an insert that would duplicate', async () => {
  const {provider, rows} = knowledge(() => []);
  const result = await createDeviceDigest(provider).write([entry()]);
  expect(result.inserted).toBe(0);
  expect(result.failed).toEqual([{sourceId: 'a1', reason: expect.stringContaining('no count')}]);
  expect(rows).toHaveLength(0);
});

test('one refused entry is reported and the others still run', async () => {
  const {provider, rows} = knowledge();
  const result = await createDeviceDigest(provider).write([
    entry({sourceId: 'bad_id'}),
    entry({sourceId: 'b2', title: '', text: ''}),
    entry({sourceId: 'c3'}),
  ]);
  expect(result.inserted).toBe(1);
  expect(result.failed.map(f => f.sourceId)).toEqual(['bad_id', 'b2']);
  expect(rows).toHaveLength(1);
});

test('an update the provider applied to no entry is a failure', async () => {
  const {provider} = knowledge(() => [{count: 1}]);
  const result = await createDeviceDigest(provider).write([entry()]);
  expect(result).toEqual({inserted: 0, updated: 0, failed: [{sourceId: 'a1', reason: expect.stringContaining('changed no entry')}]});
});

/** A provider with only the two collection paths: a lookup by name, and an insert that makes a key. */
function collections(start: Row[] = []) {
  const kept = [...start];
  const calls: string[] = [];
  const provider: ContentRows = {
    query: async (uri, where) => {
      calls.push(`query ${uri.slice(BASE.length)}`);
      if (uri !== `${BASE}/knowledge_base/by_name`) {throw new Error(`Unknown URI: ${uri}`);}
      return kept.filter(row => row.name === where.name);
    },
    insert: async (uri, row) => {
      calls.push(`insert ${uri.slice(BASE.length)}`);
      if (uri !== `${BASE}/knowledge_base`) {throw new Error(`Unknown URI: ${uri}`);}
      kept.push({id: kept.length + 1, unique_attribute: `kb-${kept.length + 1}`, name: row.name, base_desc: row.description});
      return String(kept.length);
    },
    update: async () => 0,
    updateIn: async () => 0,
    remove: async () => 0,
  };
  return {provider, kept, calls};
}

test('the «Saved» collection is made once when missing, then reused (#42)', async () => {
  const kb = collections([{id: 1, unique_attribute: 'kb-1', name: 'Other'}]);
  const saved = savedCollection(kb.provider, 'Saved', 'From Telegram');
  expect(await saved()).toBe('kb-2');
  expect(await saved()).toBe('kb-2');
  expect(kb.kept.filter(row => row.name === 'Saved')).toEqual([{id: 2, unique_attribute: 'kb-2', name: 'Saved', base_desc: 'From Telegram'}]);
  expect(kb.calls).toEqual(['query /knowledge_base/by_name', 'insert /knowledge_base', 'query /knowledge_base/by_name']);
});

test('an existing «Saved» collection is found, never made twice', async () => {
  const kb = collections([{id: 4, unique_attribute: 'kb-4', name: 'Saved'}]);
  expect(await savedCollection(kb.provider, 'Saved', '')()).toBe('kb-4');
  expect(kb.calls).toEqual(['query /knowledge_base/by_name']);
});

test('a collection the provider does not show after the insert is a failure, and the next call asks again', async () => {
  const kb = collections();
  let hide = true;
  const query = kb.provider.query;
  kb.provider.query = async (uri, where) => (hide ? [] : query(uri, where));
  const saved = savedCollection(kb.provider, 'Saved', '');
  await expect(saved()).rejects.toThrow(/made no collection named "Saved"/);
  hide = false;
  expect(await saved()).toBe('kb-1');
});

test('entries written with the found collection name it', async () => {
  const kb = collections([{id: 7, unique_attribute: 'kb-7', name: 'Saved'}]);
  const store = knowledge();
  const key = await savedCollection(kb.provider, 'Saved', '')();
  await createDeviceDigest(store.provider, key).write([entry()]);
  expect(store.rows[0].knowledge_base_unique_attribute).toBe('kb-7');
});
