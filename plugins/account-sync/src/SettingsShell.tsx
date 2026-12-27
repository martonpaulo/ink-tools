/**
 * Bridge's Settings view: the title bar and the states a Settings screen needs, with every size and
 * colour from the shared ui-kit (#93): loading, with the module switches at their defaults (#528), an
 * error with a retry, and the modules, which `settingsSections` gives one section each of ui-kit's
 * two panes (#411, #705). The title bar carries ui-kit's ×,
 * since Back never reaches the view on the Manta (#204, #266, #274), and the screen's one action,
 * «Sync Now», at its trailing edge, as the native title bar puts a screen's action (#411). A
 * settings read that failed is ui-kit's Error state with its reason and Retry, and «Connect» opens
 * the provider's form, typed on the tablet (#487), the code a phone scans to sign in (#714, #791), or,
 * for a provider that cannot connect on the tablet yet, the Needs state that says why (#256); each
 * keeps the ×.
 */
import React, {useMemo, useState} from 'react';
import {ErrorView, Needs, SplitSettings, type SettingsSection} from '@ink-tools/ui-kit';
import type {Problem} from '@ink-tools/ui-kit';
import type {Result} from '@ink-tools/sn-adapter/official';
import type {ModuleStatus, SignIn} from '@ink-tools/sync-core';
import type {SecretProvider} from '@ink-tools/sync-core/secrets';
import {copy, format} from './copy';
import {ConnectForm, ConnectSteps} from './ConnectForm';
import {SIGN_IN_FORMS} from './signInForms';
import {tabletPorts, type SignInProvider, type TabletPorts} from './handover/handover';
import type {ModuleLive} from './moduleLive';

export type ModuleRow = {
  id: string;
  name: string;
  /** Off, blocked by the device probe with its reasons (#67), waiting, or its last run (#88). */
  status: ModuleStatus;
  /** Removes the rows Bridge wrote for this module; offered only while the module is off (#89). */
  onRemoveWritten?: () => void;
  /** The sign-in of each provider of the module that needs a secret (#90). */
  signIns?: ProviderSignIn[];
  /** What the row says now over its last run, and a running pass's count (#774). */
  live?: ModuleLive;
};

export type ProviderSignIn = {
  /** The provider's id, the name of its secret file. */
  id: SecretProvider;
  name: string;
  signIn: SignIn;
  onSignOut: () => void;
  /**
   * Saves the sign-in typed in its «Connect» form (#487) or sent from the phone (#791); throws with
   * the reason when it fails.
   */
  onConnect?: (secret: string) => Promise<void>;
};

/**
 * «Sync Now» (#40): «Syncing…» or «Removing…» in the bar while a pass or a removal runs. The step,
 * its count and every failure are said in the row of the module they are about (#774).
 */
export type SyncControl = {
  running: boolean;
  onSyncNow: () => void;
  /** «Remove What Account Sync Wrote» running: the title bar says «Removing…» (#685). */
  removal?: 'running';
};

export type ShellState =
  | {kind: 'loading'}
  | {kind: 'error'; reason: string; onRetry: () => void}
  /** Ready; a problem that leaves the screen usable is said in its module's row (#774). */
  | {kind: 'ready'; sync?: SyncControl};

/**
 * Asks a destructive question: true for the action, false for Cancel; a failure when the dialog
 * could not be shown. sn-adapter's `confirm`, the host's dialog, unless a test passes its own (#296).
 */
export type Ask = (
  question: string,
  action: string,
  cancel: string,
) => Promise<Result<boolean>>;

/** The provider whose «Connect» was pressed, set by the form; its Needs state shows until its ×. */
export type Connect = (provider: ProviderSignIn) => void;

export function SettingsShell({
  state,
  sections,
  onClose,
  banner,
  handover,
}: {
  state: ShellState;
  /** The tablet's sign-in page on the Wi-Fi (#791); tests pass a fake, else `BridgeHandover`'s. */
  handover?: TabletPorts;
  /** The line under the title bar while Test Mode is on (#768). */
  banner?: string;
  /**
   * The Settings' sections (#705): one per module, «Task Titles» (#681) and Storage; each gets
   * the «Connect» handler. While the settings load the module sections hold only their switches,
   * at their defaults (owner D101 A, #528).
   */
  sections?: (onConnect: Connect) => SettingsSection[];
  /** What the title bar's × does: the same as Back (#266). */
  onClose: () => void;
}): React.JSX.Element {
  const [connecting, setConnecting] = useState<ProviderSignIn | null>(null);
  // One set of ports per view, so an open sign-in page is not started again on each render (#714).
  const ports = useMemo(() => handover ?? tabletPorts(), [handover]);
  if (state.kind === 'error') {
    return (
      <ErrorView
        problem={{what: copy['settings.error'], reason: state.reason}}
        onRetry={state.onRetry}
        onClose={onClose}
      />
    );
  }
  if (connecting !== null) {
    const form = SIGN_IN_FORMS[connecting.id];
    const onConnect = connecting.onConnect;
    if (form?.kind === 'typed' && onConnect) {
      return (
        <ConnectForm
          provider={{...connecting, onConnect}}
          form={form}
          onClose={() => setConnecting(null)}
        />
      );
    }
    if (form?.kind === 'phone' && onConnect) {
      return (
        <ConnectSteps
          provider={{...connecting, id: connecting.id as SignInProvider, onConnect}}
          form={form}
          ports={ports}
          onClose={() => setConnecting(null)}
        />
      );
    }
    return <Needs problem={connectProblem(connecting)} onClose={() => setConnecting(null)} />;
  }
  const sync = state.kind === 'ready' ? state.sync : undefined;
  return (
    <SplitSettings
      title={copy.title}
      sections={sections?.(setConnecting) ?? []}
      onClose={onClose}
      banner={banner}
      action={
        sync &&
        (sync.running
          ? {label: copy[sync.removal ? 'remove.running' : 'sync.running']}
          : {label: copy['sync.button'], onPress: sync.onSyncNow})
      }
    />
  );
}

/** A provider that cannot connect on the tablet yet (#256, #487): what is missing and why, no step. */
export function connectProblem(provider: ProviderSignIn): Problem {
  const form = SIGN_IN_FORMS[provider.id];
  return {
    what: format('connect.what', {provider: provider.name}),
    reason: form?.kind === 'unavailable' ? copy[form.reason] : undefined,
  };
}
