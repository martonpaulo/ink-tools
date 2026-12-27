import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  armBackKey,
  closePluginView,
  getPluginDirPath,
  LifeState,
  onConfigClick,
  onLifecycle,
} from '@ink-tools/sn-adapter/official';
import {useArmOnRoot, useDeveloperTools, type DeveloperToolsPort} from '@ink-tools/ui-kit';
import plugin from './PluginConfig.json';
import {CopyDiagnosticsRow, DEVELOPER_TOOLS} from './src/developerTools';
import {
  ACCOUNT_PROVIDERS,
  AccountProvider,
  BridgeSettings,
  defaultSettings,
  MODULE_PROVIDERS,
  MODULES,
  setAccount,
  setTitleMarks,
  titleMarksOf,
} from '@ink-tools/sync-core/settings';
import {
  ModuleRun,
  moduleStatus,
  ProbeProblems,
} from '@ink-tools/sync-core/status';
import {TWO_WAY_MODULES} from '@ink-tools/sync-core/settings';
import type {ModuleId, ProviderId, TwoWayModule} from '@ink-tools/sync-core/settings';
import {
  SECRET_PROVIDERS,
  TABLET_SECRETS,
  SecretProvider,
  SecretStore,
  SignIn,
  signInState,
} from '@ink-tools/sync-core/secrets';
import {copy, format} from './src/copy';
import {lastErrorLine, progressOf, shownTime} from './src/statusText';
import {changedModules, moduleLive} from './src/moduleLive';
import {showToast} from '@ink-tools/ui-kit/toast';
import {settingsSections} from './src/SettingsForm';
import {titlesPage} from './src/TitlesPage';
import {useTestMode} from './src/TestMode';
import {VerifySyncRow, type SaveText} from './src/VerifySync';
import {ModuleRow, SettingsShell, ShellState} from './src/SettingsShell';
import type {TabletPorts} from './src/handover/handover';
import {createSecretStore, importSecretDrops, signOutOf, type SecretDrop} from './src/secretStore';
import {Folder, loadSettings, saveSettings} from './src/settingsStore';
import {bridgeSync, device, useSync} from './src/service';
import {readHelperForeground} from './src/foreground';
import {helperAppState, nativeApps, type AppsPort, type ForegroundState} from '@ink-tools/sn-adapter/official';
import nativeModules from './native-modules.json';
import {deviceOnline} from './src/autoSync';
import {checkModules, onNeedsCheckAsked, type ModuleNeeds} from './src/needs';
import type {HttpFetch} from '@ink-tools/sync-core';
import type {SyncRunner} from './src/sync';
import type {LastError} from './src/progress';

/** The providers of a module that sign in with a secret (#90): ICS takes only a URL. */
const signInProviders = (id: ModuleId): SecretProvider[] =>
  [...SECRET_PROVIDERS, ...TABLET_SECRETS].filter(p => (MODULE_PROVIDERS[id] as string[]).includes(p));

export type SignIns = Partial<Record<SecretProvider, SignIn>>;

/**
 * The sign-ins as the rows show them (#933): one the last pass found refused by its service reads
 * «ended», unless a new sign-in arrived after that pass (`renewed`, each provider's time), which the
 * next pass checks. The stored file alone cannot tell, so the row once looked connected.
 */
export function withEnded(
  signIns: SignIns,
  lastError?: LastError,
  renewed: Partial<Record<SecretProvider, number>> = {},
): SignIns {
  const provider = lastError?.reason === 'signedOut' ? (lastError.place?.provider as SecretProvider | undefined) : undefined;
  if (!lastError || !provider || signIns[provider]?.state !== 'signedIn' || (renewed[provider] ?? -Infinity) >= lastError.at) {
    return signIns;
  }
  return {...signIns, [provider]: {state: 'ended'}};
}

/**
 * Each module's status from the settings and the device probe (#88, #43): a module the probe has not
 * cleared is blocked with its reasons, one it cleared shows its last run since the plugin host
 * started, or waits for its first (#28, #44), and one that is off says so. Never a schedule (#39).
 * Under a module that is on, each of its providers that signs in with a secret says whether it is
 * connected, with a sign-out, or offers «Connect» (#116; owner, 2026-11-26: every connection is off
 * until the person connects it); one whose sign-in was not read yet shows nothing. A module that
 * writes rows, Calendar and To-Do, offers «Remove What Account Sync Wrote» with `onRemoveWritten`
 * behind it; Digest's provider refuses every delete, so it offers none (#423, #42).
 */
export function moduleRows(
  settings: BridgeSettings,
  probe: ProbeProblems = {},
  runs: Partial<Record<ModuleId, ModuleRun>> = {},
  signIns: SignIns = {},
  onSignOut: (provider: SecretProvider) => void = () => {},
  onRemoveWritten?: (module: TwoWayModule) => void,
  /** Saves a sign-in typed in a provider's «Connect» form (#487). */
  onConnect?: (provider: SecretProvider, secret: string) => Promise<void>,
): ModuleRow[] {
  const writes = (id: ModuleId): id is TwoWayModule => (TWO_WAY_MODULES as ModuleId[]).includes(id);
  return MODULES.map(id => ({
    id,
    ...(onRemoveWritten && writes(id) ? {onRemoveWritten: () => onRemoveWritten(id)} : {}),
    name: copy[`module.${id}`],
    status: moduleStatus(id, settings, probe, runs),
    signIns: signInProviders(id).flatMap(p => {
      const signIn = signIns[p];
      return settings.modules[id] && signIn
        ? [
            {
              id: p,
              name: copy[`provider.${p as 'todoist' | 'google' | 'icloud' | 'telegram'}`],
              signIn,
              onSignOut: () => onSignOut(p),
              ...(onConnect ? {onConnect: (secret: string) => onConnect(p, secret)} : {}),
            },
          ]
        : [];
    }),
  }));
}

/**
 * Bridge's Settings view: the saved switches, loaded from and saved to the private folder (#40).
 * The title bar's × and Back close it, and do nothing while a pass runs (#204, #266). It shows the probe answer of the
 * runner's last pass and never probes itself: the probe runs only for a sync that needs it, and
 * only for the modules that are on (#43).
 */
/** sn-adapter's Back key module, as `BridgeFilesPackage.java` registers it (#300). */
export const BACK_MODULE = 'AccountSyncBack';

export default function App({
  folder = getPluginDirPath,
  sync = bridgeSync,
  close = () => closePluginView(),
  secrets,
  importDrops,
  handover,
  foreground = readHelperForeground,
  apps = nativeApps(nativeModules.apps),
  online = () => deviceOnline(),
  fetch = device.fetch,
  log = console.log,
  developer = DEVELOPER_TOOLS,
}: {
  folder?: Folder;
  /** Ink Tools Helper's state and the app in front (#771), read once as Settings opens; tests pass a fake. */
  foreground?: () => Promise<ForegroundState>;
  /** Ink Tools Helper's install and service state (#778), null without the module; tests pass a fake. */
  apps?: AppsPort | null;
  /** The internet, for the modules' needs (#778); tests pass a fake. */
  online?: () => Promise<boolean>;
  /**
   * The Developer Tools' store, log and export (#766), and the export of «Verify Sync»'s counts
   * (#790); tests pass ui-kit's in-memory one.
   */
  developer?: DeveloperToolsPort & {exportText?: SaveText};
  /**
   * Moves a sign-in drop file in (#714): `inkctl secret set` writes one, and an Import & Export
   * from before #791 still may, so Settings takes it when it opens, not only at the next sync.
   * Tests pass a fake.
   */
  importDrops?: () => Promise<SecretDrop[]>;
  /** The phone's sign-in page on the Wi-Fi (#791); tests pass a fake, else `BridgeHandover`'s. */
  handover?: TabletPorts;
  /** The sign-in secrets in the private folder (#116); tests pass a fake. */
  secrets?: SecretStore;
  /** The network, for Log Out's revoke at the service (#770); tests pass a fake. */
  fetch?: HttpFetch;
  /** Where a failure's details go; the screen shows one sentence. */
  log?: (line: string) => void;
  /** The runner behind «Sync Now»: the plugin host's one, which also runs the automatic pass. */
  sync?: SyncRunner;
  /** Closes the plugin view; tests pass a fake. */
  close?: () => void;
}) {
  // Back stays in the view and never reaches the note behind it (#300).
  useArmOnRoot(rootTag => armBackKey(BACK_MODULE, rootTag));
  const synced = useSync(sync);
  // A pass that ends with no error while Settings shows says so in the native toast (#775); a
  // failure stays in its module's row.
  // A removal is no sync pass: its own result says what it removed.
  const before = useRef({running: synced.running, removal: Boolean(synced.removal)});
  useEffect(() => {
    if (before.current.running && !before.current.removal && !synced.running && !synced.problem && !synced.lastError) {
      showToast(format('sync.done', {time: shownTime(Date.now(), Date.now())}));
    }
    before.current = {running: synced.running, removal: Boolean(synced.removal)};
  }, [synced.running, synced.removal, synced.problem, synced.lastError]);
  const exit = () => {
    if (!synced.running) {
      close();
    }
  };
  // Back is the Settings view's own: ui-kit's two panes close on it, or leave a section's page (#705).
  const [settings, setSettings] = useState<BridgeSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // A save or sign-out that failed, and the modules it was about; none: every module it blocks (#774).
  const [saveProblem, setSaveProblem] = useState<{modules: ModuleId[]; line: string} | null>(null);
  const store = useMemo(
    () => secrets ?? createSecretStore(folder),
    [secrets, folder],
  );
  const [signIns, setSignIns] = useState<SignIns>({});
  /** Counts the sign-ins Settings moved in from the phone as it opened (#714), so the rows read them. */
  const [dropsIn, setDropsIn] = useState(0);
  /** When each sign-in was last replaced in this opening, so an ended one reads connected again (#933). */
  const [renewed, setRenewed] = useState<Partial<Record<SecretProvider, number>>>({});
  const renew = (providers: SecretProvider[]) =>
    setRenewed(times => ({...times, ...Object.fromEntries(providers.map(p => [p, Date.now()]))}));

  const accounts = settings?.accounts;
  const readSignIns = useCallback(async () => {
    const read: SignIns = {};
    for (const provider of MODULES.flatMap(signInProviders)) {
      read[provider] = await signInState(
        store,
        provider,
        accounts?.[provider as AccountProvider],
      );
    }
    setSignIns(read);
  }, [store, accounts]);

  // A pass moves a sign-in dropped by `inkctl secret set` in and reads its account (#433), so read
  // the settings and the sign-ins again after each one, a pass whose modules were all blocked too.
  useEffect(() => {
    readSignIns();
  }, [readSignIns, synced.runs, dropsIn]);

  const signOut = async (provider: SecretProvider) => {
    const name = copy[`provider.${provider as 'todoist'}`];
    // A sign-out's failure is said in the rows of the modules that use this provider (#774).
    const modules = MODULES.filter(module => (MODULE_PROVIDERS[module] as string[]).includes(provider));
    let notRevoked: string | undefined;
    try {
      // An OAuth sign-in is revoked at its service first; a revoke that fails still signs out (#770).
      ({notRevoked} = await signOutOf(store, provider, fetch));
    } catch (e) {
      log(`[Bridge] sign-out: ${provider}: ${(e as Error).message}`);
      setSaveProblem({modules, line: format('signOut.problem', {provider: name})});
      await readSignIns();
      return;
    }
    // A sign-out forgets the account it named, so no row names an account that is gone (#433).
    if (settings && (ACCOUNT_PROVIDERS as string[]).includes(provider)) {
      await change(setAccount(settings, provider as AccountProvider, undefined));
    } else {
      await readSignIns();
    }
    // After the settings write, which clears the notice line, so the line stays (#770).
    if (notRevoked !== undefined) {
      log(`[Bridge] sign-out: ${provider}: not revoked at the service, revoke status ${notRevoked}`);
      const line = provider === 'google' ? copy['signOut.notRevoked.google'] : format('signOut.notRevoked', {provider: name});
      setSaveProblem({modules, line});
    }
  };

  // A sign-in typed on the tablet (#487): saved where the sync reads it, then the rows read it back.
  const connect = async (provider: SecretProvider, secret: string) => {
    try {
      await store.write(provider, secret);
      renew([provider]);
    } finally {
      await readSignIns();
    }
  };

  // A sign-in drop file waits in the drop folder (#714, #791): take it as Settings opens, so the
  // account reads connected at once. A drop that did not read is deleted, so the screen asks to
  // connect again; the reason goes to the log only.
  const [dropNotice, setDropNotice] = useState<{provider: ProviderId; line: string} | null>(null);
  const mounted = useRef(true);
  // One check at a time: a reopen can send two events, and two checks of one drop file would both
  // read it and one would fail to delete it (#737).
  const taking = useRef(false);
  const takeDrops = useCallback(() => {
    if (taking.current) {
      return;
    }
    taking.current = true;
    // A notice from an earlier opening is stale once the folder is checked again (#737).
    setDropNotice(null);
    (importDrops ?? (() => importSecretDrops(folder)))()
      .then(drops => {
        drops.forEach(drop =>
          log(
            drop.moved
              ? `[Bridge] secrets: ${drop.provider} moved in as Settings opened`
              : `[Bridge] secrets: ${drop.provider} not moved in: ${drop.problem}`,
          ),
        );
        const failed = drops.find(drop => !drop.moved);
        if (!mounted.current) {
          return;
        }
        if (failed) {
          setDropNotice({provider: failed.provider as ProviderId, line: format('connect.dropProblem', {provider: copy[`provider.${failed.provider as 'todoist'}`]})});
        }
        if (drops.some(drop => drop.moved)) {
          renew(drops.filter(drop => drop.moved).map(drop => drop.provider));
          setDropsIn(count => count + 1);
        }
      })
      .catch(e => log(`[Bridge] secrets: the drop folder check failed: ${(e as Error).message}`))
      .finally(() => {
        taking.current = false;
      });
    // Once per opening of Settings, the mount or a reopen (#737); a later drop waits for the next pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    mounted.current = true;
    takeDrops();
    return () => {
      mounted.current = false;
    };
  }, [takeDrops]);

  // What each module needs (#778): checked as Settings opens, again as each pass starts and when the
  // foreground watch asks (`onNeedsCheckAsked`), never on a timer. Ink Tools Helper's state comes from
  // its apps module and the foreground file (#771).
  const [needs, setNeeds] = useState<ModuleNeeds>({});
  const [asked, setAsked] = useState(0);
  useEffect(() => onNeedsCheckAsked(() => setAsked(count => count + 1)), []);
  const checked = useRef({opened: false, asked: 0});
  useEffect(() => {
    if (checked.current.opened && !synced.running && checked.current.asked === asked) {
      return;
    }
    checked.current = {opened: true, asked};
    let live = true;
    const helper = async () => {
      const state = await foreground();
      if (state.status === 'not-available') {
        log(`[Bridge] foreground: not available: ${state.reason}`);
      }
      return helperAppState(apps, state);
    };
    checkModules({online, helper}).then(results => {
      if (live) {
        setNeeds(results);
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synced.running, asked]);

  // A removal that did not finish says so in its module's row; one that passed is a toast (#774, #775).
  const [removeNotice, setRemoveNotice] = useState<{module: TwoWayModule; line: string} | null>(null);
  const removeWritten = async (module: TwoWayModule) => {
    setRemoveNotice(null);
    const done = await sync.removeWritten(module);
    done.errors.forEach(e => log(`[Bridge] remove ${module}: ${e}`));
    const name = copy[`module.${module}`];
    if (done.errors.length) {
      setRemoveNotice({module, line: format('remove.problem', {module: name, count: String(done.errors.length)})});
    } else {
      showToast(format('remove.done', {module: name, count: String(done.removed), things: copy[`things.${module}`]}));
    }
  };

  const load = useCallback(async () => {
    setProblem(null);
    const loaded = await loadSettings(folder);
    if (loaded.ok) {
      // The same file keeps the same state, so a reload that finds nothing new draws nothing (#737).
      setSettings(prev =>
        prev && JSON.stringify(prev) === JSON.stringify(loaded.value) ? prev : loaded.value,
      );
    } else {
      setProblem(loaded.message);
    }
  }, [folder]);

  useEffect(() => {
    load();
  }, [load]);

  // PluginHost keeps this component mounted while the view is closed, so the copy in memory can be
  // older than the file: read it again whenever the view starts, by whichever event the host sends
  // on a reopen (lifecycle state 2, or the config click), as a press would save the old copy (#737).
  useEffect(() => {
    const reopened = (by: string) => {
      log(`[Bridge] settings: view reopened by ${by}: reading the settings and the drop folder again`);
      load();
      takeDrops();
    };
    const stopLife = onLifecycle(state => {
      if (state === LifeState.start) {
        reopened('lifecycle 2');
      }
    });
    const stopConfig = onConfigClick(() => reopened('the config click'));
    return () => {
      stopLife();
      stopConfig();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, takeDrops]);

  // A pass keeps each service's account in the settings file (#433): read it again after each
  // run, so the rows name it and a later switch change never writes the older file back.
  useEffect(() => {
    if (!Object.keys(synced.runs).length) {
      return;
    }
    loadSettings(folder).then(loaded => {
      if (loaded.ok) {
        setSettings(loaded.value);
      }
    });
  }, [folder, synced.runs]);

  const change = async (next: BridgeSettings) => {
    const previous = settings;
    setSettings(next);
    const saved = await saveSettings(folder, next);
    setSaveProblem(
      saved.ok
        ? null
        : {modules: previous ? changedModules(previous, next) : [], line: format('settings.saveError', {reason: saved.message})},
    );
  };

  const state: ShellState = problem
    ? {kind: 'error', reason: problem, onRetry: load}
    : settings
    ? {
        kind: 'ready',
        sync: {
          running: synced.running,
          onSyncNow: () => {
            sync.syncNow();
          },
          removal: synced.removal?.state === 'running' ? 'running' : undefined,
        },
      }
    : {kind: 'loading'};
  // Every line in the row of the module it is about; Settings has no footer (#774).
  const live = moduleLive({
    on: (settings ?? defaultSettings()).modules,
    progress: progressOf(synced.step, synced.removal),
    removal: synced.removal,
    lastError: synced.lastError && {module: synced.lastError.module, line: lastErrorLine(synced.lastError)},
    moduleLines: [
      ...(removeNotice ? [removeNotice] : []),
      ...(saveProblem?.modules ?? []).map(module => ({module, line: saveProblem!.line})),
    ],
    providerLines: dropNotice ? [dropNotice] : [],
    blocking: [saveProblem && !saveProblem.modules.length ? saveProblem.line : null, synced.problem && format('sync.problem', {reason: synced.problem})].filter((line): line is string => Boolean(line)),
  });
  // «Task Titles ›», a page of To-Do (#779); a refused mark is never saved, so leaving never asks.
  const titles = titlesPage(
    titleMarksOf(settings ?? defaultSettings()),
    marks => {
      if (settings) {
        change(setTitleMarks(settings, marks));
      }
    },
    undefined,
    // A failed save is said on the Titles pages, which have no module row, never «Saved» (#774).
    saveProblem?.line,
  );
  const modules = settings
    ? moduleRows(settings, synced.probe, synced.runs, withEnded(signIns, synced.lastError, renewed), signOut, removeWritten, connect).map(row => ({...row, live: live[row.id as ModuleId]}))
    : [];
  // A test-only change is made to the settings as they are on disk, so the switch never writes over
  // what an inkctl round set meanwhile, nor a round's restore over it (#768).
  const update = async (apply: (s: BridgeSettings) => BridgeSettings) => {
    const fresh = await loadSettings(folder);
    if (!fresh.ok) {
      setSaveProblem({modules: [], line: format('settings.saveError', {reason: fresh.message})});
      return;
    }
    await change(apply(fresh.value));
  };
  const testMode = useTestMode({settings, update, sync, lastPass: synced.lastPass, modules, log});
  // About and the Developer Tools behind its switch, last (#766), with Test Mode's page (#768).
  const developerSections = useDeveloperTools({
    config: plugin,
    tools: developer,
    // An array, not a fragment, so the group draws the line between the two rows.
    rows: [
      <VerifySyncRow key="verify" sync={sync} save={developer.exportText} plugin={plugin} log={log} />,
      <CopyDiagnosticsRow key="diagnostics" needs={needs} runs={synced.runs} />,
    ],
    pages: [testMode.page],
    onTurnOff: testMode.turnOff,
    log: line => log(`[Bridge] ${line}`),
  });
  return (
    <SettingsShell
      state={state}
      banner={testMode.banner}
      onClose={exit}
      handover={handover}
      sections={onConnect =>
        settings
          ? settingsSections({
              settings,
              onChange: change,
              modules,
              onConnect,
              needs,
              titles,
              developer: developerSections,
            })
          : settingsSections({settings: defaultSettings(), onChange: () => {}, loading: true, developer: developerSections})
      }
    />
  );
}
