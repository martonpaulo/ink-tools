import React, {useEffect, useState} from 'react';
import {Text, View} from 'react-native';
import {Button, shared, TitleBar} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {ALIAS} from './run';
import {onPairing, PairingLine, pairingLine} from './receive/pairing';
import {ReceiveState} from './receive/session';

/**
 * While a receive runs (#49): who the tablet is to the sender, and «Stop». The title bar's × and
 * Back only close the view: the receiver goes on with the view closed and places what arrives in
 * the open note (#289); a tap on «Receive» shows this view again. A pairing's code stays here until
 * the pairing ends or its time is up, and so does how it ended (#977).
 */
export function ReceiveView({
  state,
  onStop,
  onClose,
  shown,
}: {
  state: ReceiveState;
  onStop: () => void;
  onClose: () => void;
  /** The pairing line to start with; the renders set it, the running plugin reads the store. */
  shown?: PairingLine | null;
}) {
  const [pairing, setPairing] = useState(shown === undefined ? pairingLine() : shown);
  useEffect(() => onPairing(setPairing), []);
  return (
    <View style={shared.screen}>
      <TitleBar title={copy.title} onClose={onClose} />
      <Text accessibilityLiveRegion="polite" style={shared.text}>
        {state === 'ready' ? copy.ready(ALIAS) : copy.starting}
      </Text>
      {pairing !== null && (
        <Text accessibilityLiveRegion="polite" style={shared.text}>
          {pairing.text}
        </Text>
      )}
      <Text style={shared.hint}>{copy.readyHint}</Text>
      <Button label={copy.stop} onPress={onStop} />
    </View>
  );
}
