import React, {useEffect, useState} from 'react';
import {showToast} from '@ink-tools/ui-kit/toast';
import {armBackKey as armModule, closePluginView} from '@ink-tools/sn-adapter/official';
import {useArmOnRoot, useBackKey, useWorking, WorkingStrip} from '@ink-tools/ui-kit';
import {relay, Relay} from './src/native';
import {pickDeps, textDeps} from './src/run';
import {PickView, SelectionView} from './src/PickDevice';
import {ReceiveView, usePairing} from './src/ReceiveView';
import {PageNumberView, usePageAsk} from './src/PageNumberView';
import {answerPage, pageAskState} from './src/insert/pickPage';
import {SettingsView} from './src/SettingsView';
import {TextView} from './src/TextView';
import {cancelPick, captureCaption, captureTitle, chooseKind, confirmChoice, editText, findOthers} from './src/send/pickSession';
import {onPickState, pickDevice, pickState, PickState} from './src/send/pickSession';
import {cancelTextSend, confirmTextSend, findOtherText, onTextState, TextState, textState} from './src/send/textSession';
import {working} from './src/working';
import {
  onReceiveState,
  onSettingsRequested,
  settingsRequested,
  receiveState,
  ReceiveState,
  receivingInBackground,
  settingsClosed,
  stopReceiving,
} from './src/receive/session';

// Each view lives in its own file under src/; this root only routes between them (#626). The views
// the renders and tests import from here stay exported from here.
export {deviceLabel, SettingsForm} from './src/SettingsView';
export {ReceiveView} from './src/ReceiveView';
export {TextView} from './src/TextView';

/** sn-adapter's Back key module, as `RelayPackage.java` registers it (#300). */
export const BACK_MODULE = 'DeviceLinkBack';

type Props = {
  native?: Relay;
  close?: () => void;
  /** Routes the device Back key to this view's root (#300); tests pass a fake. */
  armBackKey?: (rootTag: number) => void;
};

const armDeviceBackKey = (rootTag: number) => armModule(BACK_MODULE, rootTag);

/** One instance, so the view's effects do not run again on every render. */
const defaultRelay = relay();

/**
 * Relay's views: the «Loading…» strip, «Send Text», the pick of «Send Page» and «Send Selection»
 * (#307), a selection's choice of text or image, «Receive», else Settings (#98): the LocalSend devices one search finds, one radio each
 * (#274), the one picked listed first on each send; the title bar's × closes the view.
 */
export default function App({
  native = defaultRelay,
  close = () => closePluginView(),
  armBackKey = armDeviceBackKey,
}: Props) {
  // Back went past the view and closed the note behind it (device round 9, #300): the native
  // module keeps the key in the view, once per root view, as every plugin view does.
  useArmOnRoot(armBackKey);
  const [receiving, setReceiving] = useState<ReceiveState>(receiveState());
  const [texting, setTexting] = useState<TextState>(textState());
  const [picking, setPicking] = useState<PickState>(pickState());
  const [settingsAsked, setSettingsAsked] = useState(settingsRequested());
  const pairing = usePairing();
  const asking = usePageAsk();
  useEffect(() => onReceiveState(setReceiving), []);
  useEffect(() => onSettingsRequested(setSettingsAsked), []);
  useEffect(() => onTextState(setTexting), []);
  useEffect(() => onPickState(setPicking), []);
  const toast = showToast;
  const closeSettings = () => {
    settingsClosed();
    close();
  };
  // The Back key does what each screen's own exit button does (#98, #204): PluginHost leaves a
  // plugin's view open on Back otherwise (`docs/supernote.md` › Plugins).
  useBackKey(() => {
    const text = textState().phase;
    if (working.isWorking() || text === 'reading' || text === 'sending') {
      // A send or a read in flight ends by itself, with its toast.
    } else if (text !== 'idle') {
      cancelTextSend(textDeps(close, toast, native));
    } else if (pageAskState().phase !== 'idle') {
      answerPage(null);
    } else if (pickState().phase !== 'idle') {
      cancelPick({closeView: close});
    } else {
      // A running receive goes on with its view closed (#289).
      closeSettings();
    }
  });
  if (useWorking(working)) {
    return <WorkingStrip working={working} />;
  }
  if (asking.phase === 'asking') {
    return <PageNumberView name={asking.name} count={asking.count} onInsert={answerPage} onCancel={() => answerPage(null)} />;
  }
  if (texting.phase !== 'idle') {
    const deps = textDeps(close, toast, native);
    return (
      <TextView
        state={texting}
        onSend={device => confirmTextSend(deps, device)}
        onOthers={() => findOtherText(deps)}
        onCancel={() => cancelTextSend(deps)}
      />
    );
  }
  if (picking.phase === 'picking' || picking.phase === 'searching') {
    const deps = pickDeps(close, toast, native);
    const listed = picking.phase === 'picking' ? picking : null;
    // The saved devices end with «Other Devices…», which searches in this view (#670).
    return (
      <PickView title={captureTitle(picking.capture)} caption={captureCaption(picking.capture)} devices={listed?.devices ?? []} searching={!listed} noOthers={listed?.noOthers}
        onPick={device => pickDevice(deps, device)} onOthers={listed?.saved ? () => findOthers(deps) : undefined}
        onClose={() => cancelPick(deps)} />
    );
  }
  if (picking.phase === 'reading' || picking.phase === 'choosing') {
    const deps = pickDeps(close, toast, native);
    return (
      <SelectionView
        device={picking.device}
        kind={picking.phase === 'choosing' ? picking.kind : null}
        text={picking.phase === 'choosing' ? picking.text : ''}
        onKind={chooseKind}
        onText={editText}
        onSend={() => confirmChoice(deps)}
        onCancel={() => cancelPick(deps)}
      />
    );
  }
  if (picking.phase === 'none') {
    // A send that found no receiver says so, also while a background receive runs (#636).
    // Its own key: a Settings already open is replaced, never kept with its old search (#639).
    return (
      <SettingsView
        key="after-empty-send"
        native={native}
        close={() => cancelPick({closeView: close})}
        afterEmptySend
      />
    );
  }
  // A pairing's code comes before Settings (#977).
  if (receiving !== 'idle' && (pairing !== null || !(settingsAsked && receivingInBackground()))) {
    return (
      <ReceiveView
        state={receiving}
        pairing={pairing}
        onStop={() => stopReceiving(native)}
        onClose={close}
      />
    );
  }
  return <SettingsView key="settings" native={native} close={closeSettings} />;
}
