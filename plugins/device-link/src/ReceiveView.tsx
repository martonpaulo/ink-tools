import React, {useEffect, useState} from 'react';
import {Text, View} from 'react-native';
import {Button, shared, TitleBar} from '@ink-tools/ui-kit';
import {copy} from './copy';
import {ALIAS} from './run';
import {onPairingNotice, PairingNotice, pairingNotice} from './receive/pairingNotice';
import {onReceiveAddress, ReceiveAddress, receiveAddress, ReceiveState} from './receive/session';

/** The pairing code or end on screen now, or null (#977). */
export function usePairing(): PairingNotice | null {
  const [notice, setNotice] = useState<PairingNotice | null>(pairingNotice());
  useEffect(() => onPairingNotice(setNotice), []);
  return notice;
}

/** The tablet's Wi-Fi address while a receive is ready (#493). */
function useReceiveAddress(): ReceiveAddress {
  const [address, setAddress] = useState<ReceiveAddress>(receiveAddress());
  useEffect(() => onReceiveAddress(setAddress), []);
  return address;
}

/**
 * While a receive runs (#49): who the tablet is to the sender, and «Stop». The title bar's × and
 * Back only close the view: the receiver goes on with the view closed and places what arrives in
 * the open note (#289); a tap on «Receive» shows this view again. A pairing's code stays here until
 * the pairing ends or the code is no longer valid, and its end shows here too (#977). The tablet's Wi-Fi
 * address shows too, for Ink Pages in the browser (#493).
 */
export function ReceiveView({
  state,
  pairing = null,
  address,
  onStop,
  onClose,
}: {
  state: ReceiveState;
  pairing?: PairingNotice | null;
  /** The tablet's Wi-Fi address, typed in Ink Pages in the browser (#493); false: none; null: not read
   * yet; left out: the running receive's, as the app shows it. */
  address?: ReceiveAddress;
  onStop: () => void;
  onClose: () => void;
}) {
  const live = useReceiveAddress();
  const shown = address === undefined ? live : address;
  return (
    <View style={shared.screen}>
      <TitleBar title={copy.title} onClose={onClose} />
      {pairing === null ? null : (
        <View accessibilityLiveRegion="polite">
          <Text style={shared.heading}>{pairing.phase === 'code' ? copy.pairingTitle : copy.pairingEndedTitle}</Text>
          <Text style={shared.textLarge}>{pairing.text}</Text>
        </View>
      )}
      <View accessibilityLiveRegion="polite">
        <Text style={shared.text}>{state === 'ready' ? copy.ready(ALIAS) : copy.starting}</Text>
        {shown === null ? null : (
          <Text style={shared.text}>{shown === false ? copy.noWifiAddress : copy.wifiAddress(shown)}</Text>
        )}
      </View>
      <Text style={shared.hint}>{copy.readyHint}</Text>
      <Button label={copy.stop} onPress={onStop} />
    </View>
  );
}
