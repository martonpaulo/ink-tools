/**
 * «Copy Diagnostics» in Account Sync's Developer Tools (#778): the row copies plain text built from
 * the needs and the last runs, and no token, account name or task title a run or a need carries.
 */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {pressNamed} from '@ink-tools/ui-kit/developerToolsTest';
import type {ModuleRun} from '@ink-tools/sync-core';
import {copy} from '../src/copy';
import {CopyDiagnosticsRow} from '../src/developerTools';
import type {ModuleNeeds} from '../src/needs';

const TOKEN = 'fixture-token-0123456789';
const ACCOUNT = 'sync-user@example.invalid';
const TITLE = 'Buy milk for the party';
const AT = new Date(2026, 11, 9, 17, 5, 3);

test('Copy puts the needs and last runs on the clipboard, and no token, account or task title', async () => {
  const needs: ModuleNeeds = {
    todo: [
      {id: 'clock', kind: 'known', state: {status: 'ready'}},
      {id: 'helper', kind: 'hidden', state: {status: 'missing', problem: {what: `Helper for ${ACCOUNT}`, reason: TITLE}}},
    ],
    calendar: [{id: 'internet', kind: 'known', state: {status: 'unknown', reason: TOKEN}}],
  };
  const runs: Partial<Record<'todo', ModuleRun>> = {
    todo: {module: 'todo', at: AT.getTime(), counts: {added: 1, changed: 2, removed: 0}, errors: [`401 for ${TOKEN}`], warnings: [TITLE]},
  };
  const copyText = jest.fn();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<CopyDiagnosticsRow needs={needs} runs={runs} copyText={copyText} now={() => AT} />);
  });
  await pressNamed(tree, copy['diagnostics.title']);
  expect(copyText).toHaveBeenCalledTimes(1);
  const text: string = copyText.mock.calls[0][0];
  for (const secret of [TOKEN, ACCOUNT, TITLE, 'fixture-token', 'example.invalid', 'milk', '401']) {
    expect(text).not.toContain(secret);
  }
  expect(text).toContain('- todo helper: missing');
  expect(text).toContain('- calendar internet: unknown');
  expect(text).toContain('- todo 20261209-170503: added 1, changed 2, removed 0, errors 1, warnings 1');
});
