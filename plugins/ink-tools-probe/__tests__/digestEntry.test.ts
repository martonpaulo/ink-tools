/** Ink Tools Probe's `digest-entry` action (#42): the Digest round's one test entry, written only on request. */
import {BUNDLED_DESCRIPTOR, digestCountUri, digestInsertUri, digestUpdateUri} from '@ink-tools/sn-adapter/digest';
import {digestEntryAction, TEST_DIGEST_ENTRY} from '../src/actions';

const COUNT_URI = digestCountUri(BUNDLED_DESCRIPTOR, TEST_DIGEST_ENTRY.sourceId);

/** A fake Digest that holds the test entry once inserted, as the provider counts it. */
function fakeDigest(initial = 0, changes = 1) {
  let count = initial;
  const calls: string[] = [];
  const rows: Record<string, unknown>[] = [];
  const ProbeProviders = {
    digestQuery: jest.fn(async (uri: string) => {
      calls.push(`query ${uri}`);
      return [{count}];
    }),
    digestInsert: jest.fn(async (uri: string, row: Record<string, unknown>) => {
      calls.push(`insert ${uri}`);
      rows.push(row);
      count += 1;
      return '7';
    }),
    digestUpdate: jest.fn(async (uri: string, row: Record<string, unknown>) => {
      calls.push(`update ${uri}`);
      rows.push(row);
      return changes;
    }),
  };
  return {modules: {ProbeProviders}, calls, rows};
}

test('the first run inserts the test entry and answers the count before and after', async () => {
  const digest = fakeDigest();
  const answer = await digestEntryAction(digest.modules)({});
  expect(answer.line).toBe('SNPROBE digest-entry inserted inktools-saved-test-digest: count 0 then 1');
  expect(digest.calls).toEqual([
    `query ${COUNT_URI}`,
    `insert ${digestInsertUri(BUNDLED_DESCRIPTOR)}`,
    `query ${COUNT_URI}`,
  ]);
  expect(JSON.stringify(digest.rows[0])).toContain('Ink Tools test entry');
  expect(JSON.stringify(digest.rows[0])).toContain('inktools-saved-test-digest');
});

test('a second run updates the same entry and never adds a second one', async () => {
  const digest = fakeDigest();
  const action = digestEntryAction(digest.modules);
  await action({});
  const answer = await action({});
  expect(answer.line).toBe('SNPROBE digest-entry updated inktools-saved-test-digest: count 1 then 1');
  expect(digest.calls.filter(call => call.startsWith('insert'))).toHaveLength(1);
  expect(digest.calls).toContain(`update ${digestUpdateUri(BUNDLED_DESCRIPTOR)}`);
});

test('a missing count or an update that changes nothing fails the action, never a success', async () => {
  const noCount = fakeDigest();
  noCount.modules.ProbeProviders.digestQuery.mockResolvedValueOnce([{}] as never);
  await expect(digestEntryAction(noCount.modules)({})).rejects.toThrow('the Digest answered no count');
  expect(noCount.modules.ProbeProviders.digestInsert).not.toHaveBeenCalled();

  await expect(digestEntryAction(fakeDigest(1, 0).modules)({})).rejects.toThrow('changed no entry');
});

test('without the native Digest calls the action fails with the rebuild step', async () => {
  await expect(digestEntryAction({ProbeProviders: {readCommand: jest.fn()}})({})).rejects.toThrow(
    'no Digest calls: build with `npm run build`',
  );
});

test('index.js registers digest-entry beside run-probe, so it runs only on request', () => {
  const fs = require('fs');
  const path = require('path');
  const index: string = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');
  expect(index).toContain("'digest-entry': digestEntryAction()");
});
