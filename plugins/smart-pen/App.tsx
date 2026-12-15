import React, {useEffect, useRef, useState} from 'react';
import {Text, View} from 'react-native';
import {
  Chevron,
  Choice,
  useDeveloperTools,
  type DeveloperToolsPort,
  ChoiceList,
  knownFailureLine,
  ListRow,
  ModuleRow,
  PopupGrid,
  RowGroup,
  shared,
  SwitchRow,
  SplitSettings,
  ToolPopup,
  useAnchor,
  useArmOnRoot,
  useStorageGroup,
  useWorking,
  WorkingStrip,
  type ConfirmAsk,
  type SettingsSection,
  type StorageFree,
  type StorageMeasure,
  type Working,
} from '@ink-tools/ui-kit';
import plugin from './PluginConfig.json';
import {armBackKey, closePluginView, confirm} from '@ink-tools/sn-adapter/official';
import {copy} from './src/copy';
import {changedModule, MODULES, type ModuleId} from './src/modules';
import {copy as textCopy} from './src/modules/text/copy';
import type {Spacing, Wait} from './src/modules/text/settings';
import {copy as shapesCopy} from './src/modules/shapes/copy';
import type {ShapeKind} from './src/modules/shapes/recognize';
import {MIN_SIZE_CHOICES_MM} from './src/modules/shapes/settings';
import {getSettings, saveSettings} from './src/profile';
import {DEVELOPER_TOOLS} from './src/developerTools';
import {applySettings} from './src/runtime';
import {DEFAULT_PEN_SETTINGS, type PenSettings} from './src/settings';
import {copy as gestureCopy} from './src/modules/gestures/copy';
import {
  ACTIONS,
  GESTURES,
  isToolAction,
  type Action,
} from './src/modules/gestures/settings';
import {describeCheck, type GestureCheck} from './src/modules/gestures/requirement';
import {checkForSettings} from './src/modules/gestures/live';
import {checkPenNeeds, type ModuleNeeds} from './src/needs';
import {penLog, working as deviceWorking} from './src/working';
import {freePenStorage, measurePenStorage, PEN_PLACE_LABELS} from './src/storage';
import {openView, useOpenedView} from './src/view';
import {TableView} from './src/modules/table/TableView';
import {insertTable} from './src/modules/table/insert';
import {DEVICE as TABLE_DEVICE} from './src/modules/table/device';

const SPACINGS: Choice<Spacing>[] = [
  {value: 'tight', label: textCopy['value.tight']},
  {value: 'normal', label: textCopy['value.normal']},
  {value: 'wide', label: textCopy['value.wide']},
];
const WAITS: Choice<Wait>[] = [
  {value: 'short', label: textCopy['value.short']},
  {value: 'normal', label: textCopy['value.normal']},
  {value: 'long', label: textCopy['value.long']},
];
/** The five shapes in the order #253 names them. */
const SHAPES: ShapeKind[] = ['triangle', 'circle', 'square', 'rect', 'arrow'];
const sizeText = (mm: number) => shapesCopy['value.mm'].replace('{mm}', String(mm));
/** The size choices of a shape's popup: the number in its cell, the size spoken (#850). */
const SIZES = MIN_SIZE_CHOICES_MM.map(mm => ({
  key: String(mm),
  label: String(mm),
  accessibilityLabel: `${shapesCopy['settings.minSize']}: ${sizeText(mm)}`,
}));

/**
 * One shape's row (#850): its smallest size, or Off, and a popup anchored to it with the shape's
 * switch and, while it is on, its size, so both are set in one place (#772).
 */
function ShapeRow({
  kind,
  on,
  sizeMm,
  open,
  onOpen,
  onClose,
  onTurn,
  onSize,
}: {
  kind: ShapeKind;
  on: boolean;
  sizeMm: number;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onTurn: (on: boolean) => void;
  onSize: (mm: number) => void;
}): React.JSX.Element {
  const anchor = useAnchor();
  const title = shapesCopy[`shape.${kind}`];
  return (
    <View ref={anchor.ref} onLayout={anchor.onLayout} collapsable={false}>
      <ListRow
        title={title}
        value={on ? sizeText(sizeMm) : shapesCopy['value.off']}
        trailing={<Chevron />}
        onPress={onOpen}
      />
      {open && (
        <ToolPopup title={title} anchor={anchor} onClose={onClose}>
          <SwitchRow title={shapesCopy['settings.recognize']} value={on} onChange={onTurn} />
          {on && <Text style={shared.heading}>{shapesCopy['settings.minSize']}</Text>}
          {on && (
            <PopupGrid choices={SIZES} value={String(sizeMm)} onChoose={key => onSize(Number(key))} />
          )}
        </ToolPopup>
      )}
    </View>
  );
}

/**
 * A gesture's values. Until the check is met a tool action is greyed, with no reason of its own,
 * as the note over the list says it; «Go to Last Page» and «Nothing» stay choosable (#862).
 */
const gestureChoices = (toolsOn: boolean): Choice<Action>[] =>
  ACTIONS.map(action => ({
    value: action,
    label: gestureCopy[`action.${action}`],
    ...(toolsOn || !isToolAction(action) ? {} : {unavailable: ''}),
  }));

/** A button's failure holds the view on ui-kit's Error state until Close (#257); else Settings. */
/** sn-adapter's Back key module, as `SmartPenFilesPackage.java` registers it (#300). */
export const BACK_MODULE = 'SmartPenBack';

/** The Table view's insert on the tablet (#876). */
const deviceInsertTable = (rows: number, columns: number) => insertTable(TABLE_DEVICE, rows, columns);

export default function App(props: SettingsProps & {working?: Working; insertTable?: typeof deviceInsertTable}) {
  const {working = deviceWorking, insertTable: insert = deviceInsertTable, ...settings} = props;
  // Back stays in the view and never reaches the note behind it (#300).
  useArmOnRoot(rootTag => armBackKey(BACK_MODULE, rootTag));
  const view = useOpenedView();
  if (useWorking(working)) {
    return <WorkingStrip working={working} />;
  }
  if (view === 'table') {
    const close = settings.close ?? (() => closePluginView());
    return (
      <TableView
        insert={insert}
        onClose={() => {
          // The next open from Supernote's Settings shows Settings again.
          openView('settings');
          close();
        }}
      />
    );
  }
  return <Settings {...settings} />;
}

type SettingsProps = {
  /** Closes the plugin view; tests pass a fake. */
  close?: () => void;
  /** The settings store and the runtime; tests pass fakes. */
  load?: () => Promise<PenSettings>;
  save?: (next: PenSettings) => Promise<void>;
  apply?: (next: PenSettings) => Promise<void>;
  /** What Gestures need, checked as the view opens; tests pass a fake. */
  checkGestures?: () => Promise<GestureCheck>;
  /** Each module's needs (#866), checked as the view opens; tests and renders pass a fake. */
  checkNeeds?: () => Promise<ModuleNeeds>;
  /** The Storage group's measure, free and confirm dialog (#645); tests pass fakes. */
  measureStorage?: StorageMeasure;
  freeStorage?: StorageFree;
  ask?: ConfirmAsk;
  /** The Developer Tools' store, log and export (#766); tests and renders pass ui-kit's in-memory one. */
  developer?: DeveloperToolsPort;
};

/**
 * Smart Pen's Settings view (#305), every size and colour from the shared ui-kit (#93): one switch
 * per module, then the settings of each module that is on. A switch starts or stops its module at
 * once and is written to the settings file, so it survives a restart; a change that fails to start
 * or to save is put back and said under the switches, and a settings file that cannot be read shows
 * the defaults with a note. The view is ui-kit's two panes: General with the module switches, a
 * section per module that is on, then Storage and About (#705). The title bar's × closes the view, since Back
 * never reaches it on the Manta (#204, #266); Back still closes it on a host that sends the key.
 */
function Settings({
  close = () => closePluginView(),
  load = getSettings,
  save = saveSettings,
  apply = applySettings,
  checkGestures: check = checkForSettings,
  checkNeeds = checkPenNeeds,
  measureStorage = measurePenStorage,
  freeStorage = freePenStorage,
  ask = confirm,
  developer = DEVELOPER_TOOLS,
}: SettingsProps) {
  // About and the Developer Tools behind its switch, last (#766).
  const developerSections = useDeveloperTools({config: plugin, tools: developer, log: penLog, detailedLogs: true});
  const [settings, setLocal] = useState<PenSettings | null>(null);
  // A failure in the row of the module it came from (#774); `module` absent: every module's.
  const [problem, setProblem] = useState<{module?: ModuleId; line: string} | undefined>(undefined);
  const [gestureCheck, setGestureCheck] = useState<GestureCheck | null>(null);
  // The shape whose popup is open, if any (#850).
  const [openShape, setOpenShape] = useState<ShapeKind | null>(null);
  // One log line per open once the settings read and the Gestures check have both settled, timed
  // from the view's mount, with each step's own time, so a device round names the slow one (#686).
  const mounted = useRef(Date.now());
  const readyLogged = useRef(false);
  const stepMs = useRef<{load?: number; check?: number}>({});
  useEffect(() => {
    let live = true;
    check().then(
      answer => {
        stepMs.current.check = Date.now() - mounted.current;
        if (live) {
          setGestureCheck(answer);
        }
      },
      error => {
        stepMs.current.check = Date.now() - mounted.current;
        if (live) {
          setGestureCheck({kind: 'failed', reason: String(error)});
        }
      },
    );
    return () => {
      live = false;
    };
  }, [check]);
  const gestureNeeds = describeCheck(gestureCheck);
  // Each module's needs as the view opened (#866): a failing one is the status line of a module that is on.
  const [needs, setNeeds] = useState<ModuleNeeds>({});
  useEffect(() => {
    let live = true;
    checkNeeds().then(
      answer => live && setNeeds(answer),
      error => console.log(`SmartPen: needs: ${String(error)}`),
    );
    return () => {
      live = false;
    };
  }, [checkNeeds]);
  useEffect(() => {
    if (settings !== null && gestureCheck !== null && !readyLogged.current) {
      readyLogged.current = true;
      const {load: loadMs, check: checkMs} = stepMs.current;
      console.log(
        `SmartPen: settings ready in ${Date.now() - mounted.current} ms ` +
          `(settings read ${loadMs} ms, Gestures check ${checkMs} ms)`,
      );
    }
  }, [settings, gestureCheck]);
  useEffect(() => {
    let live = true;
    load().then(
      loaded => {
        stepMs.current.load = Date.now() - mounted.current;
        if (live) {
          setLocal(loaded);
        }
      },
      error => {
        stepMs.current.load = Date.now() - mounted.current;
        console.log(`SmartPen: load: ${String(error)}`);
        if (live) {
          setLocal(DEFAULT_PEN_SETTINGS);
          setProblem({line: copy['settings.loadFailed']});
        }
      },
    );
    return () => {
      live = false;
    };
  }, [load]);
  const change = (next: PenSettings) => {
    const before = settings;
    setLocal(next);
    setProblem(undefined);
    Promise.all([apply(next), save(next)]).catch(error => {
      console.log(`SmartPen: apply or save: ${String(error)}`);
      setLocal(before);
      setProblem({module: before ? changedModule(before, next) : undefined, line: copy['settings.changeFailed']});
    });
  };
  // A RowGroup element, so the column splits its rows over pages (#645).
  const storage = useStorageGroup({
    tool: copy.title,
    measure: measureStorage,
    free: freeStorage,
    ask,
    places: PEN_PLACE_LABELS,
    log: penLog,
    // The section's bar says «Storage» (#705).
    captioned: false,
  });
  // Each module's section follows once the settings file is read and the module is on (#528, #705).
  const on = (id: keyof PenSettings['modules']) => settings !== null && settings.modules[id];
  const sections: SettingsSection[] = [
    {
      key: 'general',
      label: copy['settings.general'],
      icon: 'general',
      content: (
        // Until the settings file is read the switches show their defaults, grey and not acting,
        // so a press never writes over a file not yet read (owner D101 A, #528).
        <RowGroup caption={copy['settings.modules']}>
          {MODULES.map(row => (
            <ModuleRow
              key={row.id}
              title={row.title}
              status={
                (problem && (problem.module ?? row.id) === row.id ? problem.line : null) ??
                (on(row.id) ? knownFailureLine(needs[row.id] ?? []) : null) ??
                row.note
              }
              value={(settings ?? DEFAULT_PEN_SETTINGS).modules[row.id]}
              disabled={settings === null}
              onChange={next =>
                settings &&
                change({
                  ...settings,
                  modules: {...settings.modules, [row.id]: next},
                })
              }
            />
          ))}
        </RowGroup>
      ),
    },
  ];
  if (settings && on('text')) {
    sections.push({
      key: 'text',
      label: copy['module.text'],
      icon: 'text',
      content: (
        <>
          <RowGroup>
            <SwitchRow
              title={textCopy['settings.start']}
              value={settings.text.startOn}
              onChange={startOn => change({...settings, text: {...settings.text, startOn}})}
            />
          </RowGroup>
          <ChoiceList
            title={textCopy['settings.spacing']}
            choices={SPACINGS}
            value={settings.text.spacing}
            onChange={spacing => change({...settings, text: {...settings.text, spacing}})}
          />
          <ChoiceList
            title={textCopy['settings.wait']}
            choices={WAITS}
            value={settings.text.wait}
            onChange={wait => change({...settings, text: {...settings.text, wait}})}
          />
          <RowGroup caption={textCopy['settings.font']} note={textCopy['settings.fontNote']} />
        </>
      ),
    });
  }
  if (settings && on('shapes')) {
    // One row per shape with its size; its popup holds the shape's switch and size (#850, #772).
    const shapes = settings.shapes;
    sections.push({
      key: 'shapes',
      label: copy['module.shapes'],
      icon: 'shapes',
      // The note stands above the rows: a row's popup opens below it and would cover it.
      content: (
        <>
          <RowGroup note={shapesCopy['settings.minSizeNote']} />
          <RowGroup caption={shapesCopy['settings.shapes']}>
          {SHAPES.map(kind => (
            <ShapeRow
              key={kind}
              kind={kind}
              on={shapes.shapes[kind]}
              sizeMm={shapes.minSizeMm[kind]}
              open={openShape === kind}
              onOpen={() => setOpenShape(kind)}
              onClose={() => setOpenShape(null)}
              onTurn={next =>
                change({...settings, shapes: {...shapes, shapes: {...shapes.shapes, [kind]: next}}})
              }
              onSize={mm =>
                change({...settings, shapes: {...shapes, minSizeMm: {...shapes.minSizeMm, [kind]: mm}}})
              }
            />
          ))}
          </RowGroup>
        </>
      ),
    });
  }
  if (settings && on('gestures')) {
    // One «Gestures» section whose rows open a page per gesture, so each page fits one screen and the
    // list of sections fits the Nomad (#715, #738); what Gestures need stands on the section, before
    // first use and as the reason the tool actions are off (#245, #270). A gesture's page holds its ten
    // choices and, only while the tool actions are grey, one short line pointing to that reason (#862).
    // Where that is more than one screen, such as on the Nomad, the page goes on to a second page, as a
    // list that grows does: owner decision D205 A on #862.
    sections.push({
      key: 'gestures',
      label: gestureCopy['settings.title'],
      icon: 'gestures',
      content: <RowGroup note={[gestureNeeds.what, ...gestureNeeds.steps]} />,
      pages: GESTURES.map(gesture => ({
        key: gesture,
        label: gestureCopy[`gesture.${gesture}`],
        value: gestureCopy[`action.${settings.gestures[gesture]}`],
        grows: true,
        content: (
          <>
            {gestureCheck !== null && gestureCheck.kind !== 'met' && <RowGroup note={gestureCopy['settings.toolsOff']} />}
            <ChoiceList
              title={gestureCopy[`gesture.${gesture}`]}
              // The page's bar names the gesture (#715).
              captioned={false}
              // Only a met check lets a tool action be chosen: while it is checked, unmet or
              // failed, those values are grey and do not act (#270).
              choices={gestureChoices(gestureCheck?.kind === 'met')}
              value={settings.gestures[gesture]}
              onChange={action => change({...settings, gestures: {...settings.gestures, [gesture]: action}})}
            />
          </>
        ),
      })),
    });
  }
  sections.push(
    {key: 'storage', label: copy['settings.storage'], icon: 'storage', content: storage},
    ...developerSections,
  );
  // Two panes, as the tablet's own Settings (#668, #705); a change that failed is said in the row
  // of the module it came from (#774).
  return (
    <SplitSettings
      title={copy.title}
      sections={sections}
      onClose={close}
    />
  );
}
