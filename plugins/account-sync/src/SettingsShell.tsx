/**
 * Bridge's Settings view: the title bar and the states a Settings screen needs, with every size and
 * colour from the shared ui-kit (#93): loading, with the module switches at their defaults (#528), an
 * error with a retry, and the modules, which `settingsSections` gives one section each of ui-kit's
 * two panes (#411, #705). The title bar carries ui-kit's ×,
 * since Back never reaches the view on the Manta (#204, #266, #274), and the screen's one action,
 * «Sync Now», at its trailing edge, as the native title bar puts a screen's action (#411). A
 * settings read that failed is ui-kit's Error state with its reason and Retry, and «Connect» opens
 * the provider's form, typed on the tablet (#487), its steps from the phone (#714), or, for a provider that cannot connect on the
 * tablet yet, the Needs state that says why (#256); each keeps the ×.
 */
import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {ErrorView, metrics, Needs, ProgressSlot, shared, SplitSettings, type SettingsSection} from '@ink-tools/ui-kit';
import type {Problem} from '@ink-tools/ui-kit';
import type {Result} from '@ink-tools/sn-adapter/official';
import type {ModuleStatus, SignIn} from '@ink-tools/sync-core';
import type {SecretProvider} from '@ink-tools/sync-core/secrets';
import {copy, format} from './copy';
import {ConnectForm, ConnectSteps} from './ConnectForm';
import {SIGN_IN_FORMS} from './signInForms';

export type ModuleRow = {
  id: string;
  name: string;
  /** Off, blocked by the device probe with its reasons (#67), waiting, or its last run (#88). */
  status: ModuleStatus;
  /** Removes the rows Bridge wrote for this module; offered only while the module is off (#89). */
  onRemoveWritten?: () => void;
  /** The sign-in of each provider of the module that needs a secret (#90). */
  signIns?: ProviderSignIn[];
};

export type ProviderSignIn = {
  /** The provider's id, the name of its secret file. */
  id: SecretProvider;
  name: string;
  signIn: SignIn;
  onSignOut: () => void;
  /** Saves the sign-in typed in its «Connect» form (#487); throws with the reason when it fails. */
  onConnect?: (secret: string) => Promise<void>;
};

/**
 * «Sync Now» (#40): «Syncing…» while a pass runs, with its step and count (#675), why the last pass
 * did not start, and the last error until a pass ends with none.
 */
export type SyncControl = {
  running: boolean;
  onSyncNow: () => void;
  problem?: string;
  /** The step a running pass shows, in words, with its count. */
  progress?: {label: string; step: string; done: number; total?: number};
  /**
   * «Remove What Account Sync Wrote» running: the title bar says «Removing…» (#685). A removal that
   * waits behind a pass says so in `progress`.
   */
  removal?: 'running';
  /**
   * The last pass's error in one sentence with its time (`lastErrorLine`): a status line beside a
   * usable screen, as `problem` is, never the Error state.
   */
  lastProblem?: string;
};

export type ShellState =
  | {kind: 'loading'}
  | {kind: 'error'; reason: string; onRetry: () => void}
  /** `notice`: a problem that leaves the screen usable, such as a save that failed (#40). */
  | {kind: 'ready'; notice?: string; sync?: SyncControl};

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
}: {
  state: ShellState;
  /**
   * The Settings' sections (#705): one per module, «Todoist Titles» (#681) and Storage; each gets
   * the «Connect» handler. While the settings load the module sections hold only their switches,
   * at their defaults (owner D101 A, #528).
   */
  sections?: (onConnect: Connect) => SettingsSection[];
  /** What the title bar's × does: the same as Back (#266). */
  onClose: () => void;
}): React.JSX.Element {
  const [connecting, setConnecting] = useState<ProviderSignIn | null>(null);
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
    if (form?.kind === 'phone') {
      return <ConnectSteps provider={connecting} form={form} onClose={() => setConnecting(null)} />;
    }
    return <Needs problem={connectProblem(connecting)} onClose={() => setConnecting(null)} />;
  }
  const sync = state.kind === 'ready' ? state.sync : undefined;
  const alerts = [
    state.kind === 'ready' ? state.notice : undefined,
    sync?.lastProblem,
    sync && !sync.running && sync.problem ? format('sync.problem', {reason: sync.problem}) : undefined,
  ].filter((line): line is string => Boolean(line));
  return (
    <SplitSettings
      title={copy.title}
      sections={sections?.(setConnecting) ?? []}
      onClose={onClose}
      action={
        sync &&
        (sync.running
          ? {label: copy[sync.removal ? 'remove.running' : 'sync.running']}
          : {label: copy['sync.button'], onPress: sync.onSyncNow})
      }
      footer={
        // Under the panes. The step's slot keeps one height, running or idle, so a pass never moves
        // the rows (#675); a notice that appears shortens the panes, and their pages split again.
        (alerts.length > 0 || sync) && (
          <View style={styles.footer}>
            {alerts.map(line => (
              <Text key={line} accessibilityRole="alert" style={shared.text}>
                {line}
              </Text>
            ))}
            {sync && <ProgressSlot progress={sync.running ? sync.progress : undefined} />}
          </View>
        )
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

const styles = StyleSheet.create({
  /** The screen's own gap between its parts. */
  footer: {gap: metrics.sectionGap},
});
