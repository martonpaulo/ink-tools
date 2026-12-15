/**
 * Bridge's modules as native Settings draws a page (#40, #411): one `RowGroup` per module under its
 * caption. The module's switch carries its status in one line (`statusLine`); each service is one
 * row, its account and its «Log Out» or «Connect…» at the row's trailing edge (`ServiceRow`, #779),
 * under its provider switch where the module has several services; a module that is off offers
 * «Remove What Account Sync Wrote» as a row action, asked once more (#89). Every control is a ui-kit
 * row, whose switch a screen reader hears as checked or not (#274). A destructive action asks in
 * the host's own confirm dialog (#273, #296). The Calendar module's new-event calendar and ICS
 * feed addresses are pages of its section (#29, #30, #715). The To-Do section ends with the
 * automatic sync's two intervals and their Restore Default Intervals (#764). A provider stays
 * disabled while its module is off, and every change goes through the sync-core rules.
 */
import React from 'react';
import {ActionRow, ChoiceList, ConfirmedRow, knownFailureLine, ModuleRow as ModuleStateRow, RowGroup, StorageGroup, SwitchRow, type SettingsSection, type SettingsSubPage, type StorageMeasure} from '@ink-tools/ui-kit';
import {BRIDGE_PLACE_LABELS, freeBridgeStorage, measureBridgeStorage} from './storage';
import {HelperGroup, helperRowState} from './HelperRow';
import type {ModuleNeeds} from './needs';
import type {Choice} from '@ink-tools/ui-kit';
import {
  BridgeSettings,
  MODULE_PROVIDERS,
  MODULES,
  ModuleId,
  ProviderId,
  READ_ONLY_PROVIDERS,
  restoreTodoIntervals,
  setDefaultCalendar,
  setModule,
  setProvider,
  setTodoIntervals,
  singleProvider,
  TODO_INTERVAL_STEPS,
  todoIntervalsOf,
  TodoIntervals,
  TwoWayModule,
} from '@ink-tools/sync-core/settings';
import {TEST_OBJECT_NAME} from '@ink-tools/sync-core';
import {copy, CopyKey, format, joinNames, plural} from './copy';
import {icsFeeds} from './IcsFeeds';
import {confirm} from '@ink-tools/sn-adapter/official';
import type {Ask, Connect, ModuleRow, ProviderSignIn} from './SettingsShell';
import {statusLine} from './statusText';

const providerNames = (module: ModuleId) =>
  joinNames(MODULE_PROVIDERS[module].map(p => copy[`provider.${p}`]));

/** The providers a tablet-only item can be sent to: never a read-only one, such as ICS. */
const sendTargets = (module: ModuleId) =>
  joinNames(
    MODULE_PROVIDERS[module]
      .filter(p => !READ_ONLY_PROVIDERS.includes(p))
      .map(p => copy[`provider.${p}`]),
  );

const ITEMS: Record<TwoWayModule, 'item.task' | 'item.event'> = {
  todo: 'item.task',
  calendar: 'item.event',
};

const ITEM_NOUNS: Record<TwoWayModule, 'items.task' | 'items.event'> = {
  todo: 'items.task',
  calendar: 'items.event',
};

export type SettingsFormProps = {
  settings: BridgeSettings;
  onChange: (next: BridgeSettings) => void;
  /** Each module's status, sign-ins and remove action, by id (`moduleRows`). */
  modules?: ModuleRow[];
  /** Opens the Needs state of a provider with no connection (#256). */
  onConnect?: Connect;
  /** The time the statuses compare with, so «today» shows only the time; tests pass one. */
  now?: number;
  /** The confirm dialog of a destructive action: the host's, unless a test passes its own. */
  ask?: Ask;
  /**
   * The settings file is not read yet: each module shows only its switch, with the default value,
   * grey and not acting, so a press never writes over a file not yet read (owner D101 A, #528).
   */
  loading?: boolean;
  /** The Storage group's measure (#645): the private folder's, unless a test passes its own. */
  measureStorage?: StorageMeasure;
  /**
   * Each module's needs as Settings last checked them (#778): a failing known need is the status
   * line, and To-Do's Helper need, while not ready, the group's note with its step (#771).
   */
  needs?: ModuleNeeds;
  /** «Task Titles ›» (#681), a page of To-Do before its intervals (#779); without it, no such row. */
  titles?: SettingsSubPage;
  /** About and the Developer Tools behind its switch, ui-kit's `useDeveloperTools`, listed last (#766). */
  developer?: SettingsSection[];
};

export function settingsSections({
  settings,
  onChange,
  modules = [],
  onConnect = () => {},
  now,
  ask = confirm,
  loading = false,
  measureStorage = measureBridgeStorage,
  needs = {},
  titles,
  developer = [],
}: SettingsFormProps): SettingsSection[] {
  const moduleSections = MODULES.map((module): SettingsSection => {
    const on = settings.modules[module];
    const name = copy[`module.${module}`];
    const row = modules.find(m => m.id === module);
    const signIns = row?.signIns ?? [];
    if (loading) {
      return {key: module, label: name, icon: module, content: (
        <RowGroup>
          <ModuleStateRow
            title={format('module.switch', {module: name})}
            status={format(`about.${module}`, {providers: providerNames(module)})}
            value={on}
            disabled
            onChange={() => {}}
          />
        </RowGroup>
      )};
    }
    // The calendars and the ICS feeds are lists the person grows, so each opens as a page (#715).
    const intervals = intervalRows(settings, onChange);
    const pages =
      module === 'todo'
        ? {...intervals, pages: [...(titles ? [titles] : []), ...(intervals.pages ?? [])]}
        : module === 'calendar'
          ? calendarPages(settings, onChange, row)
          : {};
    return {key: module, label: name, icon: module, ...pages, content: (
      <>
        <RowGroup>
          {/* The module's state in its own row, a running pass's count too (#774). */}
          <ModuleStateRow
            title={format('module.switch', {module: name})}
            status={
              row?.live?.line ??
              (on ? knownFailureLine(needs[module] ?? []) : null) ??
              (row
                ? statusLine(row.status, format(`about.${module}`, {providers: providerNames(module)}), now)
                : format(`about.${module}`, {providers: providerNames(module)}))
            }
            progress={row?.live?.progress}
            value={on}
            onChange={next => onChange(setModule(settings, module, next))}
          />
          {MODULE_PROVIDERS[module].flatMap(provider => {
            const signIn = signIns.find(s => s.id === provider);
            return [
              // A module with one provider has no switch for it: the provider follows the module (#779).
              !singleProvider(module) && <SwitchRow
                key={provider}
                title={copy[`provider.${provider}`]}
                value={settings.providers[provider]}
                disabled={!on}
                onChange={next =>
                  onChange(setProvider(settings, provider as ProviderId, next))
                }
              />,
              signIn && (
                <ServiceRow
                  key={`${provider}-account`}
                  provider={signIn}
                  underSwitch={!singleProvider(module)}
                  onConnect={onConnect}
                  ask={ask}
                />
              ),
            ];
          })}
          {/* «Send Tablet-Only Items» lives in Test Mode (#768): outside it a module always sends them. */}
          {!on && row?.onRemoveWritten && (
            <RemoveRow
              module={name}
              onConfirm={row.onRemoveWritten}
              ask={ask}
              test={settings.testMode ? (module === 'calendar' ? 'refused' : 'scoped') : undefined}
            />
          )}
        </RowGroup>
        {/* Ink Tools Helper, a need of its own row while To-Do is on (#778). */}
        {module === 'todo' && on && helperRowState(needs.todo) !== null && <HelperGroup results={needs.todo} />}
      </>
    )};
  });
  return [
    ...moduleSections,
    // Measured only once the settings are read, as before (#645); the bar says «Storage» (#705).
    ...(loading
      ? []
      : [
          {
            key: 'storage',
            label: copy['settings.storage'],
            icon: 'storage' as const,
            content: (
              <StorageGroup
                tool={copy.title}
                measure={measureStorage}
                free={freeBridgeStorage}
                removed={copy['storage.removed']}
                ask={ask}
                places={BRIDGE_PLACE_LABELS}
                log={line => console.log(`[Bridge] ${line}`)}
                captioned={false}
              />
            ),
          },
        ]),
    ...developer,
  ];
}

/** An interval in words: «5 minutes», «20 seconds». */
export function intervalText(key: keyof TodoIntervals, value: number): string {
  return plural(key === 'backgroundMinutes' ? 'interval.minutes' : 'interval.seconds', value);
}

const INTERVAL_PAGES: {key: keyof TodoIntervals; label: 'interval.background' | 'interval.open'; note: 'interval.background.note' | 'interval.open.note'}[] = [
  {key: 'backgroundMinutes', label: 'interval.background', note: 'interval.background.note'},
  {key: 'openSeconds', label: 'interval.open', note: 'interval.open.note'},
];

/**
 * The automatic sync's two intervals (#764): a page each, its value under its row, whose pick
 * saves and returns to the section; then Restore Default Intervals. The values offered are
 * sync-core's steps, and a saved value outside them stays a choice, never dropped in silence.
 */
export function intervalRows(
  settings: BridgeSettings,
  onChange: (next: BridgeSettings) => void,
): Pick<SettingsSection, 'pages' | 'after'> {
  const intervals = todoIntervalsOf(settings);
  const pages = INTERVAL_PAGES.map(({key, label, note}): SettingsSubPage => {
    const values = [...new Set([...TODO_INTERVAL_STEPS[key], intervals[key]])].sort((a, b) => a - b);
    return {
      key,
      label: copy[label],
      value: intervalText(key, intervals[key]),
      content: close => (
        <ChoiceList
          title={copy[label]}
          captioned={false}
          choices={values.map(value => ({value, label: intervalText(key, value)}))}
          value={intervals[key]}
          onChange={value => {
            onChange(setTodoIntervals(settings, {...intervals, [key]: value}));
            close();
          }}
          note={copy[note]}
        />
      ),
    };
  });
  const defaults = todoIntervalsOf(restoreTodoIntervals(settings));
  return {
    pages,
    after: (
      <RowGroup>
        <ActionRow
          title={copy['interval.restore']}
          subtitle={format('interval.restore.about', {
            background: intervalText('backgroundMinutes', defaults.backgroundMinutes),
            open: intervalText('openSeconds', defaults.openSeconds),
          })}
          action={{
            label: copy['interval.restore.button'],
            accessibilityLabel: copy['interval.restore'],
            disabled: (Object.keys(defaults) as (keyof TodoIntervals)[]).every(k => intervals[k] === defaults[k]),
            onPress: () => onChange(restoreTodoIntervals(settings)),
          }}
        />
      </RowGroup>
    ),
  };
}

/**
 * The Calendar section's pages (#715): «Calendar for New Tablet Events» while Calendar is on, whose
 * pick saves and returns to the section, and «ICS Feeds». Both are lists the person grows, so each
 * page may page, and the section's own rows always fit one screen.
 */
export function calendarPages(
  settings: BridgeSettings,
  onChange: (next: BridgeSettings) => void,
  row?: ModuleRow,
): Pick<SettingsSection, 'pages'> {
  const on = settings.modules.calendar;
  const choices = defaultCalendarChoices(settings, row);
  const value = settings.defaultCalendarId ?? '';
  const feeds = settings.icsFeeds.length;
  const pages: SettingsSubPage[] = [
    ...(on
      ? [{
          key: 'defaultCalendar',
          label: copy['defaultCalendar.title'],
          value: choices.find(choice => choice.value === value)?.label,
          grows: true,
          content: (close: () => void) => (
            <ChoiceList
              title={copy['defaultCalendar.title']}
              captioned={false}
              choices={choices}
              value={value}
              onChange={id => {
                onChange(setDefaultCalendar(settings, id || undefined));
                close();
              }}
              note={defaultCalendarNote(row)}
            />
          ),
        }]
      : []),
    {
      key: 'icsFeeds',
      label: copy['ics.caption'],
      // A page whose controls are all off says so on its row, not only after a tap (interface rule 16).
      value: !(on && settings.providers.ics) ? copy['ics.offValue'] : feeds ? plural('ics.count', feeds) : copy['ics.none'],
      grows: true,
      content: icsFeeds({settings, onChange, enabled: on && settings.providers.ics}),
    },
  ];
  return {pages};
}

/** The calendars the last pass listed from a service that accepts writes, by `ModuleRun.calendars`. */
const listedCalendars = (row?: ModuleRow) =>
  row?.status.state === 'ran' ? row.status.run.calendars : undefined;

/**
 * The choices of the calendar for new tablet events (#29): none, then each calendar the last pass
 * read from Google or iCloud. A saved calendar the last pass did not list stays a choice, named so,
 * never dropped in silence.
 */
export function defaultCalendarChoices(
  settings: BridgeSettings,
  row?: ModuleRow,
): Choice<string>[] {
  const listed = listedCalendars(row) ?? [];
  const choices: Choice<string>[] = [
    {value: '', label: copy['defaultCalendar.none']},
    ...listed.map(c => ({
      value: c.calendarId,
      label: format('defaultCalendar.choice', {name: c.name, provider: copy[`provider.${c.provider as 'google' | 'icloud'}`]}),
    })),
  ];
  const saved = settings.defaultCalendarId;
  if (saved && !listed.some(c => c.calendarId === saved)) {
    choices.push({value: saved, label: copy['defaultCalendar.missing']});
  }
  return choices;
}

/** What the choice does, or, before a pass listed any calendar, how to list them. */
function defaultCalendarNote(row?: ModuleRow): string {
  return listedCalendars(row)?.length ? copy['defaultCalendar.about'] : copy['defaultCalendar.waiting'];
}

/**
 * The tablet-only notice, said once, at its own setting (#411): how many items exist only on the
 * tablet and what the switch does with them, from the module's last run; before a run, or with
 * none left, what the switch sends and to where. Only a pass counts: the tablet alone cannot tell a
 * task the service already holds, so a count read before it was too high (device round 6).
 */
export function tabletOnlyNotice(
  module: TwoWayModule,
  settings: BridgeSettings,
  row?: ModuleRow,
): string | undefined {
  if (!settings.modules[module]) {
    return undefined;
  }
  const run = row?.status.state === 'ran' ? row.status.run : undefined;
  const count = run?.keptLocal;
  const providers = sendTargets(module);
  if (!count) {
    return format(settings.sendTabletOnly[module] ? 'sendTabletOnly.aboutOn' : 'sendTabletOnly.about', {
      items: copy[ITEM_NOUNS[module]],
      providers,
    });
  }
  const values = {
    items: plural(ITEMS[module], count),
    providers,
  };
  return settings.sendTabletOnly[module]
    ? plural('sendTabletOnly.sent', count, values)
    : plural('sendTabletOnly.kept', count, values);
}

/**
 * A service as one row (#411, #779): its name, the account it is connected as at the trailing edge
 * («Connected» before a pass read the name), and a small «Log Out», asked once more; while not
 * connected, «Connect…», never a «Not connected» value. An unreadable sign-in says why under its
 * name. Under a provider switch of the same name (Calendar's), the row says «Google Account».
 */
function ServiceRow({
  provider,
  underSwitch,
  onConnect,
  ask,
}: {
  provider: ProviderSignIn;
  underSwitch: boolean;
  onConnect: Connect;
  ask: Ask;
}): React.JSX.Element {
  const title = underSwitch ? format('account.title', {provider: provider.name}) : provider.name;
  const {signIn} = provider;
  if (signIn.state === 'signedOut') {
    return (
      <ActionRow
        title={title}
        action={{
          label: copy['connect.button'],
          accessibilityLabel: format('connect.label', {provider: provider.name}),
          onPress: () => onConnect(provider),
        }}
      />
    );
  }
  // An ended sign-in says so, with one button that connects again over it, never Log Out first (#933).
  if (signIn.state === 'ended') {
    return (
      <ActionRow
        title={title}
        value={copy['signIn.ended']}
        action={{
          label: copy['connect.again'],
          accessibilityLabel: format('connect.again.label', {provider: provider.name}),
          onPress: () => onConnect(provider),
        }}
      />
    );
  }
  // Log Out deletes the sign-in file, an unreadable one too, so it asks first (#296).
  return (
    <ConfirmedRow
      title={title}
      subtitle={
        signIn.state === 'unreadable'
          ? format('signIn.unreadable', {reason: signIn.reason})
          : signIn.pasted
          ? copy['signIn.pasted']
          : undefined
      }
      value={signIn.state === 'signedIn' ? signIn.account ?? copy['signIn.in'] : undefined}
      label={copy['signOut.button']}
      accessibilityLabel={format('signOut.label', {provider: provider.name})}
      question={signOutQuestion(provider)}
      yes={copy['signOut.yes']}
      onConfirm={provider.onSignOut}
      ask={ask}
      onAskFailed={logAskFailed}
    />
  );
}

/** What stops syncing when a provider logs out, as Log Out's question names it (#933). */
const SIGN_OUT_QUESTION: Record<'todoist' | 'google' | 'icloud' | 'telegram', CopyKey> = {
  todoist: 'signOut.confirm.tasks',
  google: 'signOut.confirm.events',
  icloud: 'signOut.confirm.events',
  telegram: 'signOut.confirm.digest',
};

/**
 * Log Out's question, two short sentences (#933): what stops syncing. A pasted Todoist token's
 * note is under its row, shown only to the person who pasted one.
 */
export function signOutQuestion(provider: ProviderSignIn): string {
  return format(SIGN_OUT_QUESTION[provider.id as keyof typeof SIGN_OUT_QUESTION], {provider: provider.name});
}

/** A confirm dialog that could not be shown, in the log; the row then asks itself (#296). */
function logAskFailed(detail: string): void {
  console.log(`[Bridge] confirm: the dialog failed: ${detail}; asked in the view`);
}

/** «Remove What Account Sync Wrote», offered while a module is off (#89). */
function RemoveRow({
  module,
  onConfirm,
  ask,
  test,
}: {
  module: string;
  onConfirm: () => void;
  ask: Ask;
  /**
   * In Test Mode (#768) To-Do removes only the test project's tasks, and the runner refuses the
   * Calendar removal, so its row shows why and does not act.
   */
  test?: 'scoped' | 'refused';
}): React.JSX.Element {
  return (
    <ConfirmedRow
      title={copy['remove.title']}
      subtitle={
        test === 'refused'
          ? copy['remove.testOff']
          : test === 'scoped'
          ? format('remove.aboutTest', {name: TEST_OBJECT_NAME})
          : copy['remove.about']
      }
      disabled={test === 'refused'}
      label={copy['remove.yes']}
      question={format('remove.confirm', {module})}
      yes={copy['remove.yes']}
      onConfirm={onConfirm}
      ask={ask}
      onAskFailed={logAskFailed}
    />
  );
}

