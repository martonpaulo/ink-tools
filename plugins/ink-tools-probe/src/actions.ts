/**
 * Ink Tools Probe's actions inkctl runs by command, with no screen (#283): `run-probe`, the same
 * probe as the view's «Run Probe», and `digest-entry`, the Digest round's one test entry (#42). The request file sits in Probe's folder of the hidden
 * `.data/plugin/`, the one folder `ProbeProviders.readCommand` reads (#148); sn-adapter's channel owns the request and answer format.
 */
import {NativeModules} from 'react-native';
import {ACTION_FILE, type Action} from '@ink-tools/sn-adapter/actions';
import {
  BUNDLED_DESCRIPTOR,
  type Descriptor,
  type DigestEntry,
  type Row,
  digestCount,
  digestCountUri,
  digestIdentifier,
  digestInsertUri,
  digestUpdateUri,
  toDigestInsert,
  toDigestUpdate,
} from '@ink-tools/sn-adapter/digest';
import {PROBE_FOLDER} from './helper';
import {probe, TAG} from './probe';

type Reader = {readCommand(path: string): Promise<string>};
type Cleaner = {removeLegacyFiles(): Promise<number>};

export const ACTION_PATH = `${PROBE_FOLDER}${ACTION_FILE}`;

/** The request file's text; a missing file or module throws, and the channel reads again later. */
export function readActionFile(modules: Record<string, unknown> = NativeModules): Promise<string> {
  const reader = modules.ProbeProviders as Reader | undefined;
  if (!reader?.readCommand) {
    return Promise.reject(new Error('native module ProbeProviders has no readCommand: build with `npm run build`'));
  }
  return reader.readCommand(ACTION_PATH);
}

/**
 * `run-probe`: the probe's lines, logged as «Run Probe» logs them; its line is the last, such as
 * `probe done`. A probe that needs something or failed is a failed action, never a success (#257).
 */
export function runProbeAction(runtime: Record<string, unknown>): Action {
  return async () => {
    const outcome = await probe(runtime);
    const lines = outcome.lines;
    const last = lines[lines.length - 1] ?? '';
    if (outcome.status !== 'done') {
      throw new Error(last);
    }
    return {line: `${TAG} ${last}`, lines};
  };
}

type DigestCalls = {
  digestQuery(uri: string): Promise<Row[]>;
  digestInsert(uri: string, row: Row): Promise<string>;
  digestUpdate(uri: string, row: Row): Promise<number>;
};

/**
 * The Digest round's one test entry (docs/research/2026-11-digest-provider.md, «What a device round must confirm»): its
 * identifier is `inktools-saved-test-digest`, and its text says what it is, so the owner knows to
 * delete it on the tablet, the one step a plugin cannot do.
 */
export const TEST_DIGEST_ENTRY: DigestEntry = {
  sourceId: 'test-digest',
  title: 'Ink Tools test entry',
  text: 'An Ink Tools device check wrote this entry. Delete it after the check.',
  url: '',
  savedAt: 0,
};

/**
 * `digest-entry`: counts the test entry, inserts it when the count is 0, else updates it, and answers
 * the count before and after. A second run never adds a second entry. A missing count or an update
 * that changes nothing is a failed action, never a success. It runs only on request, never at start.
 */
export function digestEntryAction(
  modules: Record<string, unknown> = NativeModules,
  d: Descriptor = BUNDLED_DESCRIPTOR,
): Action {
  return async () => {
    const native = modules.ProbeProviders as Partial<DigestCalls> | undefined;
    if (!native?.digestQuery || !native.digestInsert || !native.digestUpdate) {
      throw new Error('native module ProbeProviders has no Digest calls: build with `npm run build`');
    }
    const calls = native as DigestCalls;
    const identifier = digestIdentifier(TEST_DIGEST_ENTRY.sourceId);
    const count = async (): Promise<number> =>
      digestCount(identifier, await calls.digestQuery(digestCountUri(d, TEST_DIGEST_ENTRY.sourceId)));
    const before = await count();
    let step: 'inserted' | 'updated';
    if (before === 0) {
      await calls.digestInsert(digestInsertUri(d), toDigestInsert(d, TEST_DIGEST_ENTRY, ''));
      step = 'inserted';
    } else {
      const changed = await calls.digestUpdate(digestUpdateUri(d), toDigestUpdate(d, TEST_DIGEST_ENTRY, ''));
      if (changed === 0) {
        throw new Error(`the Digest changed no entry for ${identifier}`);
      }
      step = 'updated';
    }
    const after = await count();
    return {line: `${TAG} digest-entry ${step} ${identifier}: count ${before} then ${after}`, identifier, step, before, after};
  };
}

/**
 * At start, removes the command, page and picture files that builds before #148's move left in
 * `MyStyle/Probe/`, which Supernote Cloud syncs (#22), and logs how many; never throws.
 */
export async function removeLegacyFiles(
  modules: Record<string, unknown> = NativeModules,
  log: (line: string) => void = console.log,
): Promise<void> {
  const cleaner = modules.ProbeProviders as Cleaner | undefined;
  if (!cleaner?.removeLegacyFiles) {
    log(`${TAG} legacy files: native module ProbeProviders has no removeLegacyFiles`);
    return;
  }
  try {
    const removed = await cleaner.removeLegacyFiles();
    if (removed > 0) {
      log(`${TAG} legacy files: removed ${removed} from MyStyle/Probe`);
    }
  } catch (error) {
    log(`${TAG} legacy files: ${error instanceof Error ? error.message : String(error)}`);
  }
}
