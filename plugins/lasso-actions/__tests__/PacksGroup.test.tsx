/** Settings › Language Packs (#728): the size before any byte is fetched, the question, then the store. */
import React from 'react';
import {createHash} from 'crypto';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {packFail, packOk, type PackNeedsHost, type RemotePack} from '@ink-tools/pack-store';
import {fakeHost} from '../../../packages/pack-store/testing/host';
import {pressables, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {packCopy} from '../src/copy';
import {PacksGroup, packLanguageName, type PackDeps} from '../src/ui/PacksGroup';
import {fetchPackCatalog} from '../src/packHost';

const BYTES = new Uint8Array(3 * 1024 * 1024).fill(7);
const PACK: RemotePack = {
  language: 'pt',
  version: '2',
  size: BYTES.length,
  sha256: createHash('sha256').update(BYTES).digest('hex'),
  licence: 'CC BY-SA 4.0',
  url: 'https://example.test/pt-2.pack',
};

const READY: PackNeedsHost = {
  online: async () => true,
  metered: async () => false,
  sharedFolder: async () => true,
  freeBytes: async () => 1024 * 1024 * 1024,
};

function setup(answer: boolean, needs: PackNeedsHost = READY) {
  const host = fakeHost({[PACK.url]: BYTES});
  const asked: string[] = [];
  const deps: PackDeps = {
    catalog: async () => packOk([PACK]),
    host,
    needs,
    ask: async question => {
      asked.push(question);
      return {ok: true, value: answer};
    },
  };
  return {host, asked, deps};
}

async function mount(deps: PackDeps): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<PacksGroup deps={deps} />);
  });
  return tree;
}

const texts = (tree: ReactTestRenderer) => shownTexts(tree.root).flat().join(' | ');
const press = async (tree: ReactTestRenderer) => {
  await act(async () => {
    pressables(tree.root, `${packCopy['button.download']} Português`)[0].props.onPress();
  });
};

test('a pack shows its size before any byte is fetched', async () => {
  const {host, deps} = setup(false);
  const tree = await mount(deps);
  expect(texts(tree)).toContain('Português');
  expect(texts(tree)).toContain('3 MB');
  expect(host.calls.filter(call => call.startsWith('download'))).toEqual([]);
});

test('Download asks with the size, and a Cancel fetches nothing', async () => {
  const {host, asked, deps} = setup(false);
  const tree = await mount(deps);
  await press(tree);
  expect(asked).toEqual([packCopy.ask('Português', '3 MB')]);
  expect(host.calls.filter(call => call.startsWith('download'))).toEqual([]);
});

test('a yes installs the pack and the row then reads installed', async () => {
  const {host, deps} = setup(true);
  const tree = await mount(deps);
  await press(tree);
  expect(host.calls).toContain(`download ${PACK.url}`);
  expect(texts(tree)).toContain(packCopy.installed('2', '3 MB'));
});

test('a missing piece shows as the Needs note, never a silent no-op', async () => {
  const {asked, deps} = setup(true, {...READY, online: async () => false});
  const tree = await mount(deps);
  await press(tree);
  expect(asked).toEqual([]);
  expect(texts(tree)).toContain(packCopy['needs.network']);
});

test('an unreadable catalog says so', async () => {
  const {deps} = setup(true);
  const tree = await mount({...deps, catalog: async () => packFail('BAD_CATALOG', 'HTTP 500')});
  expect(texts(tree)).toContain(packCopy['error.catalog']);
});

test('a failed catalog request is BAD_CATALOG, never an empty list', async () => {
  const failing = (async () => ({ok: false, status: 500, text: async () => ''})) as unknown as typeof fetch;
  const read = await fetchPackCatalog(failing);
  expect(read.ok).toBe(false);
  expect(!read.ok && read.code).toBe('BAD_CATALOG');
});

test('a pack language outside the translation languages shows its own name, not its code', () => {
  expect(packLanguageName('en')).toBe('English');
  expect(packLanguageName('pt-BR')).toBe('Português');
  expect(packLanguageName('xx')).toBe('XX');
});

test('every language of the published pack catalog shows its own name, not its code (#728)', () => {
  // The catalog of packs-2026.12.10 the Manta listed: FR, DE and IT showed as codes.
  const names = ['en', 'fr', 'de', 'it', 'pt', 'es'].map(packLanguageName);
  expect(names).toEqual(['English', 'Français', 'Deutsch', 'Italiano', 'Português', 'Español']);
});
