/**
 * Account Sync's Developer Tools (#766): plugin-files' store, run log and export over its own file
 * module, `BridgeFiles`, whose folders include the private one and EXPORT (#302). Its own test rows,
 * Test Mode and the rest, join the section through ui-kit's `rows` (#768).
 */
import React from 'react';
import {diagnosticsText, developerTools, type DiagnosticsInput} from '@ink-tools/plugin-files';
import {getPluginDirPath} from '@ink-tools/sn-adapter/official';
import {ActionRow, copyToClipboard} from '@ink-tools/ui-kit';
import {COPY_LABEL} from '@ink-tools/ui-kit/controlsCopy';
import type {ModuleId} from '@ink-tools/sync-core/settings';
import type {ModuleRun} from '@ink-tools/sync-core';
import plugin from '../PluginConfig.json';
import {copy} from './copy';
import {callFiles} from './files';
import type {ModuleNeeds} from './needs';

export const DEVELOPER_TOOLS = developerTools(plugin, {
  privateDir: getPluginDirPath,
  readText: path => callFiles(files => files.readText(path)),
  writeText: (path, text) => callFiles(files => files.writeText(path, text)),
});

/**
 * Copy Diagnostics' fields (#778): each need's id and state and each last run's time and counts,
 * never a need's sentence, a run's error text or an account; plugin-files' `diagnosticsText` turns
 * them into the text.
 */
export function diagnosticsInput(
  needs: ModuleNeeds,
  runs: Partial<Record<ModuleId, ModuleRun>>,
  at: Date,
  config: {name: string; versionName: string} = plugin,
): DiagnosticsInput {
  return {
    plugin: {name: config.name, versionName: config.versionName},
    at,
    needs: Object.entries(needs).flatMap(([module, results]) =>
      (results ?? []).map(result => ({module, id: result.id, status: result.state.status})),
    ),
    runs: Object.entries(runs).flatMap(([module, run]) =>
      run
        ? [{module, at: run.at, ...run.counts, errors: run.errors.length, warnings: run.warnings.length, notRun: run.notRun}]
        : [],
    ),
  };
}

export type CopyDiagnosticsProps = {
  needs: ModuleNeeds;
  runs: Partial<Record<ModuleId, ModuleRun>>;
  /** ui-kit's `copyToClipboard`; tests pass a fake. */
  copyText?: (text: string) => void;
  now?: () => Date;
};

/** «Copy Diagnostics» in Developer Tools (#778): one row whose Copy puts the text on the clipboard. */
export function CopyDiagnosticsRow({needs, runs, copyText = copyToClipboard, now = () => new Date()}: CopyDiagnosticsProps): React.JSX.Element {
  return (
    <ActionRow
      title={copy['diagnostics.title']}
      subtitle={copy['diagnostics.about']}
      action={{
        label: COPY_LABEL,
        accessibilityLabel: copy['diagnostics.title'],
        onPress: () => copyText(diagnosticsText(diagnosticsInput(needs, runs, now()))),
      }}
    />
  );
}
