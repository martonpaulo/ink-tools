import React, {useEffect, useState} from 'react';
import {
  ChoiceList,
  knownFailureLine,
  myLanguagesCheck,
  useArmOnRoot,
  useDeveloperTools,
  type DeveloperToolsPort,
  useMyLanguagesSection,
  RowGroup,
  SwitchGroup,
  SwitchRow,
  SplitSettings,
  useStorageSection,
  useWorking,
  WorkingStrip,
  type ConfirmAsk,
  type MyLanguagesDeps,
  type SettingsSection,
  type StorageFree,
  type StorageMeasure,
} from '@ink-tools/ui-kit';
import plugin from './PluginConfig.json';
import {checkLassoNeeds, type ModuleNeeds} from './src/needs';
import nativeModules from './native-modules.json';
import {
  armBackKey,
  closePluginView,
  confirm,
  languageNames,
  probeSharedFolder,
  requestPermission,
} from '@ink-tools/sn-adapter/official';
import {myLanguagesStore} from '@ink-tools/ink-core/languages';
import {copy} from './src/copy';
import {DEVELOPER_TOOLS} from './src/developerTools';
import {askStates, BUTTONS, isListed, isOn, LassoButton, Listed, withSwitch} from './src/buttons';
import {Choice, currentChoice, onChoice} from './src/choose';
import {ChooseScreen} from './src/ui/ChooseScreen';
import {currentHeadingChoice, HeadingChoice, onHeadingChoice} from './src/headings/menu';
import {HeadingScreen} from './src/ui/HeadingScreen';
import {currentRestyle, onRestyle, type RestylePanel} from './src/restyle/run';
import {RestyleScreen} from './src/ui/RestyleScreen';
import {working} from './src/working';
import {getSettings, readText, saveSettings, writeText} from './src/profile';
import {OldFolder, oldFolders} from './src/library';
import {MODULES, moduleStates, modulesChanged} from './src/modules';
import {HEADING_SIZES} from './src/headings/levels';
import {allPlaceLabels, freeAllStorage, measureAllStorage} from './src/storage';
import {BackKey, ImageEditingView, useImageEditingOpen} from './src/image-editing/ImageEditingView';
import {editPages, saveEditInput} from './src/image-editing/EditsForm';
import {currentSettings, rememberSettings, type RetouchSettings} from './src/image-editing/edits';
import {DEVICE as IMAGE_DEVICE} from './src/image-editing/edit';
import {lookupLog} from './src/textBox';
import {PacksGroup, type PackDeps} from './src/ui/PacksGroup';
import {devicePackHost, devicePackNeeds, fetchPackCatalog} from './src/packHost';
import {
  defaultLassoSettings,
  LassoSettings,
  LookupSettings,
  SOURCE_NAMES,
  sourceOn,
  withSource,
} from './src/settings';

/** A source's name as Settings shows it; an unknown adapter shows its own name. */
const sourceLabel = (name: string): string =>
  ((copy as Record<string, unknown>)[`source.${name}`] as string | undefined) ??
  name;

/**
 * Lookup's Settings view: one switch per lasso button, every size and colour from the shared ui-kit
 * (#93), named as its button (#167): «Insert Sticker» (#111), «Choose Image» (its Photos tab first, #754),
 * «Insert Definition» (#115), then one «Translate Español → Português» switch per direction (#174). Each switch
 * registers or removes its button and is saved to the private folder's settings.json (#142, #22). On open, the
 * view asks for each permission a switched-on button still needs: a press with one missing opens it.
 * While «Choose picture» has a word waiting, the view is its Choose screen instead (#156), and while
 * «Make Heading…» has a lasso waiting, its Headings screen (#820), and while «Restyle…» has one, its
 * Restyle panel over the note (#877); while a
 * no-view button works, it is the «Loading…» strip (#103). Settings shows ui-kit's two panes, General
 * with the module switches, a section per module that is on, then Storage and About (#705); it closes by its
 * title bar's ×, as the Choose screen does by its «Close», since Back never reaches the view on the
 * Manta (#204, #266).
 * The Storage group's notes say where the saved images are kept and why, and name the old
 * synced folders that still hold files, with the File Manager step (#23, #645).
 */
/** sn-adapter's Back key module, as `LookupFilesPackage.java` registers it (#300). */
export const BACK_MODULE = 'LassoActionsBack';

/** The Storage group's places, held while it measures (#645), the Image Editing module's last (#717). */
const PLACES = allPlaceLabels();

/** The Storage group's measure, free and confirm dialog (#645); tests pass fakes. */
type StorageProps = {
  measureStorage?: StorageMeasure;
  freeStorage?: StorageFree;
  ask?: ConfirmAsk;
  /** The Language Packs section's catalog, store and checks (#728); tests and renders pass fakes. */
  packs?: PackDeps;
  /** The My Languages section's file and check (#726); tests and renders pass fakes. */
  myLanguages?: MyLanguagesDeps;
  /** The Developer Tools' store, log and export (#766); tests and renders pass ui-kit's in-memory one. */
  developer?: DeveloperToolsPort;
  /** The native side of Image Editing's «Save Edit Input» (#134); tests pass a fake. */
  imageDebug?: Pick<typeof IMAGE_DEVICE, 'native' | 'log'>;
  /** Each module's needs (#866), checked as the view opens; tests and renders pass a fake. */
  checkNeeds?: () => Promise<ModuleNeeds>;
};

/**
 * The tablet's own name of each language (#500), from sn-adapter's language facts module; on a
 * failure, logged, ink-core's table names them, so the screen still lists every language.
 */
export function platformLanguageNames(
  tags: readonly string[],
  modules?: Record<string, unknown>,
  log: (line: string) => void = line => console.log(line),
): Readonly<Record<string, string>> {
  const names = languageNames(nativeModules.languages, tags, modules);
  if (names.ok) {
    return names.value;
  }
  log(`INKTOOLS ${nativeModules.languages}: language names: ${names.message}`);
  return {};
}

/** The tablet's My Languages file, through Lookup's files module, and the shared folder's probe (#726). */
const deviceMyLanguages = (): MyLanguagesDeps => ({
  ...myLanguagesStore({readText, writeText}, tags => platformLanguageNames(tags)),
  check: myLanguagesCheck(probeSharedFolder, permission => requestPermission(permission)),
});

/** The tablet's catalog, store and checks, made once the section first shows. */
const devicePacks = (ask: ConfirmAsk): PackDeps => ({
  catalog: () => fetchPackCatalog(),
  host: devicePackHost(),
  needs: devicePackNeeds(),
  ask,
});

export default function App({
  close = () => closePluginView(),
  ...storage
}: {
  /** Closes the plugin view; tests pass a fake. */
  close?: () => void;
} & StorageProps) {
  // Back stays in the view and never reaches the note behind it (#300).
  useArmOnRoot(rootTag => armBackKey(BACK_MODULE, rootTag));
  const [choice, setChoice] = useState<Choice | null>(currentChoice());
  useEffect(() => onChoice(setChoice), []);
  const [heading, setHeading] = useState<HeadingChoice | null>(currentHeadingChoice());
  useEffect(() => onHeadingChoice(setHeading), []);
  const [restyle, setRestyle] = useState<RestylePanel | null>(currentRestyle());
  useEffect(() => onRestyle(setRestyle), []);
  const editing = useImageEditingOpen();
  if (useWorking(working)) {
    return (
      <>
        {/* The press ends by itself, with its toast (#204). */}
        <BackKey onBack={() => {}} />
        <WorkingStrip working={working} />
      </>
    );
  }
  // The Image Editing module's editor or Styles grid (#717), open even when the module was just
  // turned off, so it still closes as its «Close» does.
  if (editing) {
    return <ImageEditingView close={close} />;
  }
  if (choice) {
    return <ChooseScreen choice={choice} />;
  }
  if (heading) {
    return <HeadingScreen choice={heading} />;
  }
  if (restyle) {
    return <RestyleScreen panel={restyle} />;
  }
  return <SettingsScreen close={close} {...storage} />;
}

function SettingsScreen({
  close,
  measureStorage = measureAllStorage,
  freeStorage = freeAllStorage,
  ask = confirm,
  packs,
  myLanguages,
  developer = DEVELOPER_TOOLS,
  imageDebug = IMAGE_DEVICE,
  checkNeeds = checkLassoNeeds,
}: {close: () => void} & StorageProps) {
  // Each module's needs as the view opened (#866): a failing one is the status line of a module that is on.
  const [needs, setNeeds] = useState<ModuleNeeds>({});
  useEffect(() => {
    let live = true;
    checkNeeds().then(
      answer => live && setNeeds(answer),
      error => lookupLog(`settings: needs: ${String(error)}`),
    );
    return () => {
      live = false;
    };
  }, [checkNeeds]);
  // Image Editing's switches live in memory until #40's storage, as they did in its own plugin.
  const [images, setImages] = useState<RetouchSettings>(currentSettings());
  const changeImages = (next: RetouchSettings) => {
    setImages(next);
    rememberSettings(next);
  };
  // «Save Edit Input», Image Editing's test option, lives in the Developer Tools and turns off with them (#134, #766).
  const debugSave = saveEditInput(images, changeImages, imageDebug);
  const [packDeps] = useState<PackDeps>(() => packs ?? devicePacks(ask));
  // The list the My Languages section read or wrote last, which the directions follow (#726).
  const [listed, setListed] = useState<Listed>(null);
  const [languageDeps] = useState<MyLanguagesDeps>(() => {
    const base = myLanguages ?? deviceMyLanguages();
    return {
      ...base,
      read: async () => {
        const read = await base.read();
        if (read.ok) {
          setListed(read.value);
        }
        return read;
      },
      write: async next => {
        const written = await base.write(next);
        if (written.ok) {
          setListed(written.value);
        }
        return written;
      },
    };
  });
  const languages = useMyLanguagesSection(languageDeps);
  const [settings, setSettings] = useState<LassoSettings | null>(null);
  const [old, setOld] = useState<OldFolder[]>([]);
  useEffect(() => {
    let open = true;
    getSettings().then(saved => {
      if (open) {
        setSettings(saved);
        askStates(moduleStates(saved));
      }
    });
    oldFolders().then(found => open && setOld(found));
    return () => {
      open = false;
    };
  }, []);
  const all = settings ?? defaultLassoSettings();
  const shown = all.lookup;
  // About and the Developer Tools behind its switch, last (#766).
  const developerSections = useDeveloperTools({
    config: plugin,
    tools: developer,
    log: lookupLog,
    detailedLogs: true,
    rows: all.modules.imageEditing ? debugSave.row : undefined,
    onTurnOff: debugSave.onTurnOff,
  });
  // A change to My Languages adds or removes the directions' buttons at once (#726).
  useEffect(() => {
    if (settings !== null) {
      modulesChanged(settings, undefined, listed);
    }
    // Only the list: a switch change runs its own `modulesChanged` below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listed]);
  const changeAll = (next: LassoSettings) => {
    setSettings(next);
    saveSettings(next);
    modulesChanged(next, undefined, listed);
  };
  const change = (lookup: LookupSettings) => changeAll({...all, lookup});
  // No caption: each group is a section of its own, whose bar names it (#715).
  const group = (buttons: readonly LassoButton[], note?: string) => (
    <RowGroup note={note}>
      {buttons.map(button => (
        <SwitchRow
          key={button.id}
          title={button.name}
          value={isOn(shown, button)}
          disabled={settings === null}
          onChange={on => change(withSwitch(shown, button, on))}
        />
      ))}
    </RowGroup>
  );
  // Ten places, the Free row and the notes pass one screen, so the places open as their own page (#715, #738).
  const storage = useStorageSection({
    tool: copy.title,
    measure: measureStorage,
    free: freeStorage,
    ask,
    places: PLACES,
    removed: copy['storage.removed'],
    // Always shown: the old folders slow every file sync, Lookup on or off.
    notes: [copy['settings.picturesHint'], ...(old.length > 0 ? [copy['settings.oldFiles'](old)] : [])],
    log: lookupLog,
  });
  // The modules' sections follow once the settings file is read, so none flashes in (#705).
  const read = settings !== null;
  const sections: SettingsSection[] = [
    {
      key: 'general',
      label: copy['settings.general'],
      icon: 'general',
      content: (
        // One switch per module (#306); an off module's section leaves the list.
        <RowGroup caption={copy['settings.modules']}>
          {MODULES.map(row => (
            <SwitchRow
              key={row.id}
              title={row.title}
              subtitle={(all.modules[row.id] ? knownFailureLine(needs[row.id] ?? []) : null) ?? row.note}
              value={all.modules[row.id]}
              disabled={!read}
              onChange={on =>
                changeAll({...all, modules: {...all.modules, [row.id]: on}})
              }
            />
          ))}
        </RowGroup>
      ),
    },
    ...(read && all.modules.lookup
      ? [
          // Lookup's buttons, then its translations and images on pages of their own, so each page and
          // the list of sections fit one screen of the Nomad (#715, #738).
          {
            key: 'lookup',
            label: copy['module.lookup'],
            icon: 'lookup' as const,
            content: group(BUTTONS.filter(button => 'key' in button.switch)),
            pages: [
              // Only the directions between two languages of My Languages, and a note saying so (#726);
              // with none, its row says so before it is opened (#717).
              (() => {
                const directions = BUTTONS.filter(button => 'direction' in button.switch);
                const offered = directions.filter(button => isListed(button, listed));
                return {
                  key: 'translate',
                  label: copy['settings.translate'],
                  value: offered.length === 0 ? copy['settings.noDirectionsValue'] : undefined,
                  content: group(
                    offered,
                    offered.length === directions.length
                      ? undefined
                      : offered.length === 0
                        ? copy['settings.noDirections']
                        : copy['settings.listedDirections'],
                  ),
                };
              })(),
              {
                key: 'sources',
                label: copy['settings.sources'],
                content: (
                  <>
                    <RowGroup>
                      {SOURCE_NAMES.map(name => (
                        <SwitchRow
                          key={name}
                          title={sourceLabel(name)}
                          value={sourceOn(shown, name)}
                          onChange={on => change(withSource(shown, name, on))}
                        />
                      ))}
                    </RowGroup>
                    {/* A row of its own, so it never reads as one more source (#275). */}
                    <SwitchGroup
                      title={copy['settings.dataSaver']}
                      subtitle={copy['settings.dataSaverHint']}
                      value={shown.dataSaver}
                      onChange={dataSaver => change({...shown, dataSaver})}
                    />
                  </>
                ),
              },
            ],
          },
        ]
      : []),
    ...(read && all.modules.headings
      ? [
          {
            key: 'headings',
            label: copy['module.headings'],
            icon: 'headings' as const,
            content: (
              <ChoiceList
                title={copy['settings.headingSize']}
                choices={HEADING_SIZES.map(size => ({
                  value: size,
                  label: copy[size === 'own' ? 'settings.headingOwn' : 'settings.headingFull'],
                }))}
                value={all.headings.size}
                onChange={size => changeAll({...all, headings: {...all.headings, size}})}
                note={copy['settings.headingSizeHint']}
              />
            ),
          },
        ]
      : []),
    // One section whose pages are the editor's tabs and history pill, a switch per edit (#136, #672, #717).
    ...(read && all.modules.imageEditing
      ? [{key: 'imageEditing', label: copy['module.imageEditing'], icon: 'sources' as const, content: null, pages: editPages(images, changeImages)}]
      : []),
    // The person's languages, which every tool follows (#726), beside the packs that serve them.
    languages,
    {key: 'packs', label: copy['settings.packs'], icon: 'packs', content: <PacksGroup deps={packDeps} />},
    {key: 'storage', label: copy['settings.storage'], icon: 'storage', ...storage},
    ...developerSections,
  ];
  // Two panes, as the tablet's own Settings (#668, #705); the view owns Back and the ×.
  return <SplitSettings title={copy.title} sections={sections} onClose={close} />;
}
