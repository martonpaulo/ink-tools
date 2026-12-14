/**
 * The Ink Tools Helper row on the To-Do page (#778), replacing #771's note: Helper is a need people
 * would not guess, so it has a row of its own with its state. Missing reads «Install…», installed
 * but off reads «Turn On…»; either button shows the steps under the row, as only the person can do
 * them on the tablet. Ready reads «Installed» as the row's quiet value. Not read yet, or a check
 * that could not run, shows no row: the module may well run.
 */
import React, {useState} from 'react';
import {ActionRow, ListRow, numberedSteps, RowGroup, type NeedResult} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {HELPER_FIXES} from './needs';

export type HelperRowState = 'missing' | 'off' | 'ready';

/** Helper's state from the To-Do needs; null when it was not read or could not be. */
export function helperRowState(results: readonly NeedResult[] = []): HelperRowState | null {
  const helper = results.find(result => result.id === 'helper');
  if (helper?.state.status === 'ready') {
    return 'ready';
  }
  if (helper?.state.status !== 'missing') {
    return null;
  }
  return helper.state.problem.fix === HELPER_FIXES.turnOn ? 'off' : 'missing';
}

export function HelperGroup({results}: {results?: readonly NeedResult[]}): React.JSX.Element | null {
  const state = helperRowState(results);
  const [shown, setShown] = useState<HelperRowState | null>(null);
  if (state === null) {
    return null;
  }
  const title = copy['helper.title'];
  if (state === 'ready') {
    return (
      <RowGroup>
        <ListRow title={title} value={copy['helper.installed']} />
      </RowGroup>
    );
  }
  const fix = state === 'missing' ? HELPER_FIXES.install : HELPER_FIXES.turnOn;
  const label = state === 'missing' ? copy['helper.install'] : copy['helper.turnOn'];
  return (
    <RowGroup note={shown === state ? numberedSteps(fix.steps) : undefined}>
      <ActionRow
        title={title}
        subtitle={copy['helper.about']}
        action={{label, accessibilityLabel: `${label.replace('…', '')} ${title}`, onPress: () => setShown(state)}}
      />
    </RowGroup>
  );
}
