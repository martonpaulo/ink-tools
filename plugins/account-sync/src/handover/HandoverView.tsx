import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {Button, metrics, numberedSteps, RowGroup, shared} from '@ink-tools/ui-kit';
import {QrCode} from '@ink-tools/ui-kit/QrCode';
import {copy, CopyKey, format} from '../copy';
import {HandoverState, serviceName, SignInProvider, startHandover, TabletPorts, tokenRoute} from './handover';
import {resultLine, SignInResult} from './signInResult';

/** The phone's steps for the service's own sign-in, #770's three, the same Wi-Fi first (#779). */
export const SIGN_IN_STEPS: CopyKey[] = ['connect.phone.step.wifi', 'connect.phone.step.scan', 'connect.phone.step.allow'];
/** The phone's steps for a pasted Todoist token (#714). */
export const TOKEN_STEPS: CopyKey[] = ['handover.token.step.copy', 'handover.token.step.scan', 'handover.token.step.paste'];

/** The ends whose line is the sign-in's result state, the words the phone's page also shows (#770). */
const RESULT_LINES: Partial<Record<HandoverState['kind'], SignInResult>> = {
  ended: 'timeRanOut',
  cancelled: 'canceled',
  readOnly: 'permissionMissing',
  offline: 'didNotFinish',
  signInFailed: 'didNotFinish',
  staleLink: 'linkOld',
};

/** The line every other state shows under the steps, for the service it connects. */
const LINES: Partial<Record<HandoverState['kind'], CopyKey>> = {
  starting: 'handover.starting',
  finishing: 'handover.finishing',
  noWifi: 'handover.noWifi',
  sent: 'handover.sent',
  refused: 'handover.refused',
  failed: 'handover.failed',
  writeFailed: 'handover.writeFailed',
};

/** A state's line for `service`; `open` shows the code instead. */
export function handoverLine(kind: Exclude<HandoverState['kind'], 'open'>, service: string): string {
  const result = RESULT_LINES[kind];
  return result ? resultLine(result, service) : format(LINES[kind]!, {service});
}

/** The states that end a handover: they offer «Start Again». */
const OVER = new Set<HandoverState['kind']>(['noWifi', 'ended', 'refused', 'failed', 'writeFailed', 'cancelled', 'readOnly', 'offline', 'signInFailed', 'staleLink']);

/** The code, its lines and its button, a control's gap apart, so a button never touches the text above. */
const STACK = {gap: metrics.controlGap};

/**
 * Account Sync's Connect for Todoist or Google Calendar (#714, #770, #788, #791): the steps, the QR
 * code of the service's own sign-in page, and a status line read out as it changes. For Todoist,
 * «Use an API Token Instead» shows the #714 route on the same one-time page: the code of its address
 * and the steps to paste a token; Google has no token to paste. The page opens when the view shows
 * and closes when it leaves, by the view's × or Back, so nothing listens on the Wi-Fi with the view
 * gone. A received sign-in goes to `save`, read through a ref, so a new `save` on a render never opens
 * the page again. After an end, «Start Again» opens a new page.
 */
export function HandoverView({
  ports,
  save,
  provider,
}: {
  ports: TabletPorts;
  /** Saves the sign-in where the sync reads it; throws with the reason when it was not saved. */
  save: (signIn: string) => Promise<void>;
  provider: SignInProvider;
}): React.JSX.Element {
  const [state, setState] = useState<HandoverState>({kind: 'starting'});
  const [round, setRound] = useState(0);
  const [token, setToken] = useState(false);
  const saving = useRef(save);
  saving.current = save;
  useEffect(() => startHandover({...ports, save: signIn => saving.current(signIn)}, provider, setState), [ports, provider, round]);
  const service = serviceName(provider);
  const again = useCallback(() => setRound(count => count + 1), []);
  const switchRoute = useCallback(() => setToken(on => !on), []);
  const over = OVER.has(state.kind);
  const signIn = state.kind === 'open' && state.signInUrl !== undefined && !token;
  const steps = signIn || (state.kind === 'starting' && !token) ? SIGN_IN_STEPS : TOKEN_STEPS;
  return (
    <>
      {/* The steps as the group's note, as a Needs state lists its steps: text, not rows to press. */}
      {/* An end shows no code, so its steps, which say to scan one, go with it (#714). */}
      {(state.kind === 'starting' || state.kind === 'open') && (
        <RowGroup note={numberedSteps(steps.map(step => copy[step]))}>{null}</RowGroup>
      )}
      {/* One status line for every state, so a screen reader hears each change of its text (#791). */}
      <View style={STACK}>
        {state.kind === 'open' &&
          (signIn ? (
            <QrCode value={state.signInUrl!} caption={format('handover.signInCaption', {service})} />
          ) : (
            <QrCode value={state.url} />
          ))}
        <Text style={state.kind === 'open' ? shared.hint : shared.text} accessibilityLiveRegion="polite">
          {state.kind === 'open' ? copy[signIn ? 'handover.signInOpen' : 'handover.open'] : handoverLine(state.kind, service)}
        </Text>
        {state.kind === 'open' && state.signInUrl !== undefined && tokenRoute(provider) && (
          <Button label={token ? format('handover.useSignIn', {service}) : copy['handover.useToken']} onPress={switchRoute} />
        )}
        {over && <Button label={copy['handover.again']} onPress={again} />}
      </View>
    </>
  );
}
