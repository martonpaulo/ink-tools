import React, {useCallback, useEffect, useState} from 'react';
import {Text, View} from 'react-native';
import {Button, numberedSteps, RowGroup, shared} from '@ink-tools/ui-kit';
import {QrCode} from '@ink-tools/ui-kit/QrCode';
import {copy} from '../copy';
import {HandoverPorts, HandoverState, startHandover} from './handover';

/** The line a state shows under the steps; `open` shows the code instead. */
const LINES: Record<Exclude<HandoverState['kind'], 'open'>, string> = {
  starting: copy.handoverStarting,
  noWifi: copy.handoverNoWifi,
  sent: copy.handoverSent,
  ended: copy.handoverEnded,
  refused: copy.handoverRefused,
  failed: copy.handoverFailed,
  writeFailed: copy.handoverWriteFailed,
};

/**
 * Settings › Connect an Account › Todoist for Account Sync (#714, owner D173 B): the steps, the QR
 * code of the one-time page and its address, and a status line read out as it changes. The page
 * opens when this page shows and closes when it leaves, by its back row, the view's × or Back, so
 * nothing listens on the Wi-Fi with this page gone. After an end, «Start Again» opens a new page.
 */
export function HandoverView({ports}: {ports: HandoverPorts}): React.JSX.Element {
  const [state, setState] = useState<HandoverState>({kind: 'starting'});
  const [round, setRound] = useState(0);
  useEffect(() => startHandover(ports, 'todoist', setState), [ports, round]);
  const again = useCallback(() => setRound(count => count + 1), []);
  const over = state.kind !== 'starting' && state.kind !== 'open' && state.kind !== 'sent';
  return (
    <>
      {/* The steps as the group's note, as a Needs state lists its steps: text, not rows to press. */}
      <RowGroup note={numberedSteps(copy.handoverSteps)}>{null}</RowGroup>
      {state.kind === 'open' ? (
        <View>
          <QrCode value={state.url} />
          <Text style={shared.hint} accessibilityLiveRegion="polite">
            {copy.handoverOpen}
          </Text>
        </View>
      ) : (
        <Text style={shared.text} accessibilityLiveRegion="polite">
          {LINES[state.kind]}
        </Text>
      )}
      {over && <Button label={copy.handoverAgain} onPress={again} />}
    </>
  );
}
