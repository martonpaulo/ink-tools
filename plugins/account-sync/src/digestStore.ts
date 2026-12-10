/**
 * The tablet's Digest as Account Sync's Saved target (#42), over `ContentRows`, the same four
 * provider calls the Calendar and To-Do stores use (`deviceStores.ts`). Every path, column and limit
 * is sn-adapter's descriptor and mappers; this file only joins them, so it is tested with an
 * in-memory provider and no device.
 *
 * The write is one-way and idempotent (docs/research/2026-11-digest-provider.md#6-what-a-saved-item-becomes):
 * each entry is counted by its identifier first, then inserted or updated. The provider refuses
 * every delete to a plugin, so an entry removed at the source stays in the Digest.
 */
import {
  BUNDLED_DESCRIPTOR,
  Descriptor,
  DigestEntry,
  digestCollectionByNameUri,
  digestCollectionFilter,
  digestCollectionKey,
  digestCollectionUri,
  digestCountUri,
  digestInsertUri,
  digestUpdateUri,
  IMPLEMENTATION,
  port,
  REGISTRY_ITEMS,
  RegistryItem,
  toDigestCollectionInsert,
  toDigestInsert,
  toDigestUpdate,
} from '@ink-tools/sn-adapter';
import type {ContentRows} from './deviceStores';

/**
 * The one column `knowledge/count/by_unique_identifier/<id>` answers
 * (docs/research/2026-11-digest-provider.md#3-content-uris).
 */
const COUNT_COLUMN = 'count';

export interface DigestWriteResult {
  inserted: number;
  updated: number;
  /** Each entry the provider refused or the mapper rejected, with the reason; the others still ran. */
  failed: Array<{sourceId: string; reason: string}>;
}

export interface DeviceDigest {
  write(entries: DigestEntry[]): Promise<DigestWriteResult>;
}

/**
 * `collection` is a Digest collection's `unique_attribute`, such as `savedCollection` answers;
 * empty writes into the default one.
 */
export function createDeviceDigest(
  rows: ContentRows,
  collection = '',
  d: Descriptor = BUNDLED_DESCRIPTOR,
  items: readonly RegistryItem[] = REGISTRY_ITEMS,
): DeviceDigest {
  // A port (#294): the registry item names the implementation; a module turned off stops (#293).
  return port('digest.provider', {[IMPLEMENTATION.digestRows]: providerDigest(rows, collection, d)}, items);
}

/** The level-2 implementation: the Digest provider's rows. */
export function providerDigest(rows: ContentRows, collection: string, d: Descriptor): DeviceDigest {
  const countOf = async (entry: DigestEntry): Promise<number> => {
    const answer = await rows.query(digestCountUri(d, entry.sourceId), {});
    const count = answer[0]?.[COUNT_COLUMN];
    // A missing or non-numeric count is a failure, never «not there yet», or every run would duplicate.
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      throw new Error(`the Digest answered no count for ${entry.sourceId}: ${JSON.stringify(answer)}`);
    }
    return count;
  };

  return {
    async write(entries) {
      const result: DigestWriteResult = {inserted: 0, updated: 0, failed: []};
      for (const entry of entries) {
        try {
          if ((await countOf(entry)) === 0) {
            await rows.insert(digestInsertUri(d), toDigestInsert(d, entry, collection));
            result.inserted += 1;
          } else {
            const changed = await rows.update(digestUpdateUri(d), {}, toDigestUpdate(d, entry, collection));
            if (changed === 0) {throw new Error(`the Digest changed no entry for ${entry.sourceId}`);}
            result.updated += 1;
          }
        } catch (error) {
          result.failed.push({sourceId: entry.sourceId, reason: error instanceof Error ? error.message : String(error)});
        }
      }
      return result;
    },
  };
}

/**
 * The key of the Digest collection named `name`, found through `knowledge_base/by_name` and made
 * through `knowledge_base` when none exists (#42). The answer is kept, so the provider is asked once
 * while the host lives; a failed lookup is not kept, and the next call asks again.
 */
export function savedCollection(
  rows: ContentRows,
  name: string,
  description: string,
  d: Descriptor = BUNDLED_DESCRIPTOR,
): () => Promise<string> {
  let known: Promise<string> | null = null;
  const lookup = async (): Promise<string | null> =>
    digestCollectionKey(d, await rows.query(digestCollectionByNameUri(d), digestCollectionFilter(d, name)));
  const find = async (): Promise<string> => {
    const found = await lookup();
    if (found !== null) {return found;}
    await rows.insert(digestCollectionUri(d), toDigestCollectionInsert(d, name, description));
    // The insert answers a row id, not the key an entry names, so the key is read back by name.
    const made = await lookup();
    if (made === null) {throw new Error(`the Digest made no collection named ${JSON.stringify(name)}`);}
    return made;
  };
  return () => {
    known ??= find().catch(error => {
      known = null;
      throw error;
    });
    return known;
  };
}
