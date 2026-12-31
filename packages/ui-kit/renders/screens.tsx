/**
 * Every screen the renders show, each driven to its state through the real component with
 * synthetic fixture data (#80): the ui-kit views and each plugin's own (#288). Adding a screen is
 * one line in SCREENS.
 */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import type {WindowName} from './html';
import {View} from 'react-native';
import {
  ActionRow,
  Button,
  ErrorView,
  LoadingView,
  Needs,
  Pager,
  RowGroup,
  SearchField,
  shared,
  SwitchRow,
  TitleBar,
  WorkingStrip,
} from '@ink-tools/ui-kit';
import type {Working} from '@ink-tools/ui-kit';
import {ADD_LANGUAGE_TEXT, forgetOpenSections, myLanguagesCheck, MY_LANGUAGES_TEXT, STORAGE_FREED_PLACES, STORAGE_KEPT_PLACES, type MyLanguagesDeps} from '@ink-tools/ui-kit';
import {DEVELOPER_TEXT, NEEDS_COPY, useDeveloperTools, type DeveloperToolsPort} from '@ink-tools/ui-kit';
import {ABOUT_TEXT} from '@ink-tools/ui-kit/controlsCopy';
import {memoryDeveloperTools} from '@ink-tools/ui-kit/developerToolsTest';
import accountSyncPlugin from '../../../plugins/account-sync/PluginConfig.json';
import {languageTag, myLanguagesStore} from '@ink-tools/ink-core/languages';
import type {TitleMarks} from '@ink-tools/sync-core';
import SmartPenSettings from '../../../plugins/smart-pen/App';
import {DEFAULT_PEN_SETTINGS, type PenSettings} from '../../../plugins/smart-pen/src/settings';
import {copy as smartPenCopy} from '../../../plugins/smart-pen/src/copy';
import {checkModules as checkPenModules} from '../../../plugins/smart-pen/src/needs';
import {checkModules as checkLassoModules} from '../../../plugins/lasso-actions/src/needs';
import {copy as lassoActionsCopy} from '../../../plugins/lasso-actions/src/copy';
import {copy as accountSyncCopy, format as accountSyncFormat} from '../../../plugins/account-sync/src/copy';

// Lasso Actions' and Device Link's Storage groups with synthetic sizes (#645).
import {LASSO_STORAGE, LINK_STORAGE} from './kitScreens';
// The component sheet, every component beside its native counterpart (#287).
import {SHEET_SCREENS} from './sheetScreens';

/** Account Sync's Storage group with synthetic sizes, the shared folder's places too (#645). */
const BRIDGE_STORAGE = async () => ({
  items: [
    {label: accountSyncCopy['storage.private'], rebuildable: false, bytes: 6 * 1024},
    // The sync state, kept, and the Todoist cache, which Free removes (#765).
    {label: accountSyncCopy['storage.syncState'], rebuildable: false, bytes: 12 * 1024},
    {label: accountSyncCopy['storage.todoistCache'], rebuildable: true, bytes: 240 * 1024},
    {label: accountSyncCopy['storage.packs'], rebuildable: false, bytes: 0},
    {label: accountSyncCopy['storage.shared'], rebuildable: false, bytes: 1024},
  ],
});

/** Smart Pen's Storage group with synthetic sizes, the shared folder's places too (#645). */
const PEN_STORAGE = async () => ({
  items: [
    {label: smartPenCopy['storage.settings'], rebuildable: false, bytes: 2 * 1024},
    {label: smartPenCopy['storage.recordings'], rebuildable: true, bytes: 186 * 1024},
    {label: smartPenCopy['storage.packs'], rebuildable: false, bytes: 0},
    {label: smartPenCopy['storage.shared'], rebuildable: false, bytes: 1024},
  ],
});
import LassoActionsSettings from '../../../plugins/lasso-actions/App';
import type {PackDeps} from '../../../plugins/lasso-actions/src/ui/PacksGroup';
import {packFileName, serializeCatalog, type RemotePack} from '@ink-tools/pack-store';
import {LANGUAGES} from '@ink-tools/ink-core';
import {fakeHost as fakePackHost} from '../../pack-store/testing/host';
import {ChooseScreen as LassoChoose} from '../../../plugins/lasso-actions/src/ui/ChooseScreen';
import type {ChooseList as LassoChooseList} from '../../../plugins/lasso-actions/src/choose';
import {HeadingScreen as LassoHeadings} from '../../../plugins/lasso-actions/src/ui/HeadingScreen';
import {RestyleScreen as LassoRestyle} from '../../../plugins/lasso-actions/src/ui/RestyleScreen';
import {RESTYLE_TONES} from '../../../plugins/lasso-actions/src/restyle/restyle';
import type {SearchResult} from '@ink-tools/picture-search';
import PluginDiagnostics from '../../../plugins/ink-tools-probe/App';
import {copy as diagnosticsCopy} from '../../../plugins/ink-tools-probe/src/copy';
import type {ProbeOutcome} from '../../../plugins/ink-tools-probe/src/probe';
import {connectProblem as accountSyncConnect, SettingsShell as AccountSyncSettings} from '../../../plugins/account-sync/src/SettingsShell';
import {ConnectForm as AccountSyncConnectForm, ConnectSteps as AccountSyncConnectSteps} from '../../../plugins/account-sync/src/ConnectForm';
import {titlesPage as accountSyncTitles} from '../../../plugins/account-sync/src/TitlesPage';
import {VerifySyncRow as AccountSyncVerifyRow} from '../../../plugins/account-sync/src/VerifySync';
import {CopyDiagnosticsRow as AccountSyncDiagnosticsRow} from '../../../plugins/account-sync/src/developerTools';
import {DEFAULT_TITLE_MARKS} from '@ink-tools/sync-core';
import {SIGN_IN_FORMS as ACCOUNT_SYNC_SIGN_IN_FORMS} from '../../../plugins/account-sync/src/signInForms';
import {settingsSections as accountSyncSections} from '../../../plugins/account-sync/src/SettingsForm';
import {HELPER_FIXES} from '../../../plugins/account-sync/src/needs';
import {lastErrorLine as accountSyncLastError, progressOf as accountSyncProgress} from '../../../plugins/account-sync/src/statusText';
import {moduleLive as accountSyncLive, type ModuleLive as AccountSyncLive} from '../../../plugins/account-sync/src/moduleLive';
import {moduleRows as accountSyncRows} from '../../../plugins/account-sync/App';
import type {BridgeSettings as AccountSyncSettingsValue} from '@ink-tools/sync-core/settings';
import {accountName, addIcsFeed, defaultSettings as accountSyncDefaults, setIcsNames, setModule as accountSyncModule, setProvider as accountSyncProvider, setTestMode as accountSyncTestMode} from '@ink-tools/sync-core/settings';
import {useTestMode as useAccountSyncTestMode} from '../../../plugins/account-sync/src/TestMode';
import {Editor as ImageEditor} from '../../../plugins/lasso-actions/src/image-editing/EditorView';
import type {EditorState as ImageEditorState} from '../../../plugins/lasso-actions/src/image-editing/editor';
import {defaultSettings as imageEditingSettings} from '../../../plugins/lasso-actions/src/image-editing/edits';
import {StylesGrid as ImageStylesGrid} from '../../../plugins/lasso-actions/src/image-editing/StylesGrid';
import {PickView as DeviceLinkPick, SelectionView as DeviceLinkSelection} from '../../../plugins/device-link/src/PickDevice';
import {ReceiveView as DeviceLinkReceive, SettingsForm as DeviceLinkSettings, TextView as DeviceLinkText} from '../../../plugins/device-link/App';
import type {Device as TransferDevice} from '../../../plugins/device-link/src/localsend/protocol';
import {refusedProblem as deviceLinkRefused} from '../../../plugins/device-link/src/permissions';
import {checkReceiveNeeds as deviceLinkReceiveNeeds} from '../../../plugins/device-link/src/needs';
import {sendFailedProblem as deviceLinkSendFailed} from '../../../plugins/device-link/src/run';
import {copy as deviceLinkCopy} from '../../../plugins/device-link/src/copy';
import {PageNumberView as DeviceLinkPageNumber} from '../../../plugins/device-link/src/PageNumberView';
import type {TabletPorts} from '../../../plugins/account-sync/src/handover/handover';
/** The renders show a release build of Account Sync, whose Google page has a client (#788, #791); synthetic values. */
jest.mock('../../../plugins/account-sync/src/handover/googleWebClient', () => ({
  GOOGLE_WEB_CLIENT: {clientId: 'render-client.apps.example', clientSecret: 'render-only'},
}));
import {permissionProblem as lassoActionsPermission, FILE_WRITE as LASSO_FILE_WRITE} from '../../../plugins/lasso-actions/src/buttons';
import {copy as imageEditingCopy} from '../../../plugins/lasso-actions/src/image-editing/copy';
import {copy as smartPenTextCopy} from '../../../plugins/smart-pen/src/modules/text/copy';
import {copy as smartPenGestureCopy} from '../../../plugins/smart-pen/src/modules/gestures/copy';
import {copy as smartPenShapesCopy} from '../../../plugins/smart-pen/src/modules/shapes/copy';
import {copy as smartPenTableCopy} from '../../../plugins/smart-pen/src/modules/table/copy';
import {TableView} from '../../../plugins/smart-pen/src/modules/table/TableView';
import type {Gesture} from '../../../plugins/smart-pen/src/modules/gestures/settings';
import {starBattleCopy} from '../../../plugins/puzzles/src/games/starBattle';
import {playCopy} from '../../../plugins/puzzles/src/play/copy';
import {copy as puzzlesCopy} from '../../../plugins/puzzles/src/copy';
import {PuzzlesView} from '../../../plugins/puzzles/src/PuzzlesView';
import type {Game as PuzzlesGame} from '../../../plugins/puzzles/src/games';
import type {RequirementPorts as PuzzlesPorts} from '../../../plugins/puzzles/src/requirements';
import {MAZE} from '../../../plugins/puzzles/src/games/maze';
import {JIGSAW} from '../../../plugins/puzzles/src/games/jigsaw';
import {FUTOSHIKI} from '../../../plugins/puzzles/src/games/futoshiki';
import {SUDOKU} from '../../../plugins/puzzles/src/games/sudoku';
import {KILLER} from '../../../plugins/puzzles/src/games/killer';
import {CALCUDOKU} from '../../../plugins/puzzles/src/games/calcudoku';
import {KAKURO} from '../../../plugins/puzzles/src/games/kakuro';
import {SLITHERLINK} from '../../../plugins/puzzles/src/games/slitherlink';
import {BRIDGES} from '../../../plugins/puzzles/src/games/bridges';
import {NONOGRAM} from '../../../plugins/puzzles/src/games/nonogram';
import {STAR_BATTLE} from '../../../plugins/puzzles/src/games/starBattle';
import {BINAIRO} from '../../../plugins/puzzles/src/games/binairo';
import {HITORI} from '../../../plugins/puzzles/src/games/hitori';
import {LIGHT_UP} from '../../../plugins/puzzles/src/games/lightUp';
import {WORD_SEARCH} from '../../../plugins/puzzles/src/games/wordSearch';
import {arrowwordClueBanks, CLUE_BANKS, WORD_AVOID, WORD_LISTS} from '@ink-tools/puzzle-core/word-lists';
import {FILL_IN, fillInCopy} from '../../../plugins/puzzles/src/games/fillIn';
import {CODEWORD} from '../../../plugins/puzzles/src/games/codeword';
import {ARROWWORD, arrowwordCopy} from '../../../plugins/puzzles/src/games/arrowword';
import {CROSSWORD, crosswordCopy} from '../../../plugins/puzzles/src/games/crossword';
import {BOARDS} from '../../../plugins/puzzles/src/games/boards';
import {GAMES as PUZZLES_LIST, PUZZLE_GAMES} from '../../../plugins/puzzles/src/games';
import type {PuzzleGame} from '../../../plugins/puzzles/src/play/puzzle';
import {GameView as PuzzlesGameView, puzzleEntry} from '../../../plugins/puzzles/src/play/GameView';
import type {PagePorts as PuzzlesPages} from '../../../plugins/puzzles/src/play/pages';
import {arrowwordAnswers, arrowwordFromCode, drawArrowwordPage, calcudokuFromCode, crosswordAnswers, crosswordFromCode, drawCrosswordPage, codewordAnswers, codewordFromCode, drawCodewordPage, fillInExpected, fillInFromCode, layoutFillInPage, cellCenter, drawCalcudokuPage, drawFutoshikiPage, drawKakuroPage, drawKillerPage, futoshikiFromCode, kakuroAnswers, kakuroFromCode, edgeEnds, slitherlinkEdgeKeys, slitherlinkFromCode, slitherlinkLoop, drawSlitherlinkPage, bridgesAnswers, bridgesFromCode, drawBridgesPage, linkLine, VIEW_LINK_GAP, layoutNonogramPage, nonogramFromCode, layoutStarBattle, starBattleFromCode, BINAIRO_OPEN, binairoFromCode, layoutBinairoPage, hitoriFromCode, hitoriLayout, drawLightUpPage, lightUpFromCode, placedPageCode, jigsawExpected, jigsawFromCode, jigsawLayout, killerFromCode, mazeCellCentre, mazeFromCode, mazeLayout, nextSudokuStep, sudokuExpected, sudokuFromCode, sudokuLayout, type Grid, type InkStroke, wordSearchFromCode, wordSearchLayout, WORD_LANGUAGES} from '@ink-tools/puzzle-core';

export type ScreenRender = {
  name: string;
  render: () => Promise<ReactTestRenderer>;
  /** The windows the screen is not checked at, and why; the run prints the reason (#284). */
  skip?: {windows: WindowName[]; reason: string};
  /** Why the screen is no full view, so it needs no title bar; a full view always has one (#311). */
  notFullView?: string;
  /** Why the screen is a panel docked on the screen's bottom edge, its title bar where it starts (#877). */
  docked?: string;
  /** The raw lines (code, JSON, a log) the screen is fed: each must show in ui-kit's CodeBlock (#405). */
  raw?: readonly string[];
  /** The control pressed while the handwriting keyboard is open, drawn over the screen: it must stay above it (#567). */
  keyboardFor?: string;
};

async function mount(element: React.ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(element);
  });
  return tree;
}

/**
 * A two-pane Settings (#705) with the section named `section` open, pressed in its left pane; the
 * first section without one.
 */
async function settingsAt(element: React.ReactElement, section?: string | string[]): Promise<ReactTestRenderer> {
  forgetOpenSections();
  const tree = await mount(element);
  // A list opens a section, then the sub-pages its rows open, in order (#738).
  for (const label of section === undefined ? [] : [section].flat()) {
    await act(async () => {
      tree.root
        // A sub-page's row says its value after its label (#738).
        .find(node => (node.props.accessibilityLabel === label || String(node.props.accessibilityLabel).startsWith(`${label}, `)) && node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')
        .props.onPress();
    });
  }
  return tree;
}

/** A run that works and never ends, so the «Loading…» box stays on screen (#287). */
const WORKING: Working = {
  run: () => new Promise(() => {}),
  handOver: () => {},
  isWorking: () => true,
  problem: () => null,
  heldState: () => null,
  hold: () => {},
  subscribe: () => () => {},
  dismiss: () => {},
} as unknown as Working;

/**
 * The controls #287 redrew after the vendor library, each in its states, on two screens so each
 * fits the turned window, the shortest (#597): the buttons and fields, then the rows.
 */
function ControlsSheet(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Controls" onClose={() => {}} onBack={() => {}} />
      <View style={shared.buttons}>
        <Button label="Plain" onPress={() => {}} />
        <Button label="Primary" kind="primary" onPress={() => {}} />
        <Button label="Selected" selected onPress={() => {}} />
        <Button label="Disabled" disabled onPress={() => {}} />
      </View>
      <Button label="Destructive" kind="destructive" onPress={() => {}} />
      <SearchField value="" placeholder="Search" onChangeText={() => {}} />
      <Pager page={1} total={12} onPage={() => {}} />
      <Pager page={5} total={12} onPage={() => {}} />
    </View>
  );
}

function ControlRowsSheet(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Control rows" onClose={() => {}} onBack={() => {}} />
      <RowGroup caption="Row actions">
        <ActionRow title="Sample account" value="tester@example.com" action={{label: 'Log Out', onPress: () => {}}} />
        <ActionRow title="Sample confirm" subtitle="Remove the sample?" secondAction={{label: 'Cancel', onPress: () => {}}} action={{label: 'Remove', onPress: () => {}}} />
      </RowGroup>
      <RowGroup caption="Switches">
        <SwitchRow title="Sample on" value onChange={() => {}} />
        <SwitchRow title="Sample off" value={false} onChange={() => {}} />
      </RowGroup>
    </View>
  );
}

/** Nothing outlives a screen: the hook the run calls after each one unmounts. */
export function settle() {}

/** Image Editing's editor on a 960 x 870 picture, every edit on (#279, #278). */
const IMAGE_EDITOR: ImageEditorState = {
  phase: 'ready',
  rect: {left: 100, top: 200, right: 1060, bottom: 1070},
  opened: null,
  preview: '/w/editor-1.png',
  previewKept: false,
  guided: false,
  busy: null,
  draw: null,
  marks: [],
  strokes: [],
  message: null,
  tab: 'adjust',
  steps: {undo: false, redo: false, revert: false},
  opening: null,
  changes: 0,
  names: [],
  ahead: [],
  undoneMarks: [],
};
/** The editor after one edit (#672): Revert and Undo act, Redo is off, the line says how. */
const IMAGE_EDITED: Partial<ImageEditorState> = {
  steps: {undo: true, redo: false, revert: true},
  message: imageEditingCopy['editor.takeBack'](imageEditingCopy['done.lighter']),
};
const noop = () => {};
/** Account Sync with Calendar and ICS on and one synthetic feed, scrolled to its ICS feeds (#30). */
const ICS_FEEDS = setIcsNames(
  addIcsFeed(
    addIcsFeed(
      accountSyncProvider(accountSyncModule(accountSyncDefaults(), 'calendar', true), 'ics', true),
      'webcal://feeds.example.com/private/sample.ics',
    ),
    'https://other.example.org/calendar.ics',
  ),
  // The first feed gave its calendar name at the last pass (#433); the second shows its host.
  {'webcal://feeds.example.com/private/sample.ics': 'Sample holidays'},
);
/** The same with ten more feeds, so the list runs past the keyboard's top (#567). */
const ICS_FEEDS_MANY = Array.from({length: 10}, (_, i) => `https://feeds.example.com/${i}.ics`).reduce(addIcsFeed, ICS_FEEDS);
/** The picture's stage height the renders report: under its floor on the Nomad, the smallest window. */
const STAGE_HEIGHT = 280;
/** The editor, laid out: the picture's stage reports a size, as on the device, so the picture shows. */
async function imageEditor(state: Partial<ImageEditorState> = {}) {
  const tree = await mount(
    <ImageEditor
      state={{...IMAGE_EDITOR, ...state} as ImageEditorState}
      settings={imageEditingSettings}
      onEdit={noop}
      onStyle={noop}
      onTab={noop}
      onMark={noop}
      onRevert={noop}
      onUndo={noop}
      onRedo={noop}
      onDone={noop}
      onCancel={noop}
      onRetry={noop}
      onClose={noop}
    />,
  );
  const stage = tree.root.findAll(
    node => typeof node.type === 'string' && typeof node.props.onLayout === 'function',
  )[0];
  // The stage's size is known only after a layout pass; this one fits the smallest window's stage.
  // An editor still opening has no stage yet.
  if (stage) {
    await act(async () =>
      stage.props.onLayout({nativeEvent: {layout: {x: 0, y: 0, width: 400, height: STAGE_HEIGHT}}}),
    );
  }
  return tree;
}
/** Ink Tools Probe after «Run Probe», ended with this outcome (#257). */
async function diagnostics(outcome: ProbeOutcome): Promise<ReactTestRenderer> {
  const tree = await mount(<PluginDiagnostics close={noop} run={async () => outcome} />);
  const run = tree.root.find(node => node.props.accessibilityLabel === diagnosticsCopy.run && typeof node.props.onPress === 'function');
  await act(async () => run.props.onPress());
  return tree;
}
/** A probe's output for the code block (#405): one line far wider than the screen, then many short ones. */
const PROBE_LINES = [
  `runtime keys: ${Array.from({length: 40}, (_, i) => `sampleKey${i}`).join(',')}`,
  ...Array.from({length: 58}, (_, i) => `native probe step ${i + 1}: {"provider":"sample","rows":${i},"ok":true}`),
  'probe done',
];
/** A stroke across the picture, in page pixels. */
const STROKE = [
  {x: 300, y: 500},
  {x: 600, y: 650},
  {x: 900, y: 600},
];

/** Account Sync with To-Do and Todoist on, before the first sync, signed in to Todoist (#116, #368). */
/** Calendar with Google and iCloud on, for Google's ended sign-in (#933). */
const ENDED_CALENDAR = accountSyncProvider(accountSyncProvider(accountSyncModule(accountSyncDefaults(), 'calendar', true), 'google', true), 'icloud', true);
const SIGNED_IN = accountSyncProvider(accountSyncModule(accountSyncDefaults(), 'todo', true), 'todoist', true);
/** Device Link's receivers (#307): synthetic, two with one alias to show them apart. */
const TRANSFER_DEVICES: TransferDevice[] = [
  {alias: 'Mac', deviceModel: 'MacBook', ip: '10.0.0.2', port: 53317, protocol: 'https', fingerprint: 'aaaaaa111111'},
  {alias: 'iPhone', deviceModel: 'iPhone', ip: '10.0.0.3', port: 53317, protocol: 'https', fingerprint: 'bbbbbb222222'},
  {alias: 'Mac', ip: '10.0.0.4', port: 53317, protocol: 'https', fingerprint: 'cccccc333333'},
];
/** The two receivers saved by their first sends (#670): the Mac and the iPhone, the Mac used last. */
const SAVED_DEVICES = TRANSFER_DEVICES.slice(0, 2);
const SAVED_SETTINGS = {
  fingerprint: 'self',
  pins: {Mac: 'aaaaaa111111', iPhone: 'bbbbbb222222'},
  last: TRANSFER_DEVICES[0],
  saved: SAVED_DEVICES,
  background: true,
  deleteRefused: false,
  insertPicture: true,
  insertPage: true,
  addPageToNote: true,
};

/**
 * Choose Image's list (#673): 14 synthetic tiles, so the pager shows 1 / 3, each a drawn shape
 * inline, as no picture is fetched here.
 */
const CHOOSE_SHAPES = ['<circle cx="50" cy="50" r="34"/>', '<rect x="18" y="18" width="64" height="64"/>', '<path d="M50 12 88 86H12z"/>'];
const CHOOSE_LIST: LassoChooseList = {
  text: null,
  tiles: Array.from({length: 14}, (_, i) => ({
    result: {id: `tile-${i}`, title: `Apple ${i + 1}`, source: 'commons'} as SearchResult,
    uri: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none" stroke="black" stroke-width="4">${CHOOSE_SHAPES[i % 3]}</svg>`)}`,
    contour: false,
  })),
};
/** Sticker strokes for the Illustrations tab (#847): a round fruit with a stem, a star and a house. */
const circlePoints = (cx: number, cy: number, radius: number) =>
  Array.from({length: 25}, (_, i) => ({x: cx + radius * Math.cos((i * Math.PI) / 12), y: cy + radius * Math.sin((i * Math.PI) / 12)}));
const CHOOSE_STROKES = [
  [circlePoints(100, 120, 70), [{x: 100, y: 50}, {x: 110, y: 20}], [{x: 110, y: 35}, {x: 140, y: 25}, {x: 120, y: 45}]],
  [Array.from({length: 11}, (_, i) => ({x: 100 + (i % 2 ? 35 : 90) * Math.sin((i * Math.PI) / 5), y: 100 - (i % 2 ? 35 : 90) * Math.cos((i * Math.PI) / 5)}))],
  [[{x: 20, y: 90}, {x: 100, y: 20}, {x: 180, y: 90}], [{x: 40, y: 75}, {x: 40, y: 180}, {x: 160, y: 180}, {x: 160, y: 75}], [{x: 85, y: 180}, {x: 85, y: 130}, {x: 115, y: 130}, {x: 115, y: 180}]],
];
const lassoChooseStickers = () =>
  mount(
    <LassoChoose
      choice={{word: 'apple', place: null}}
      load={async () => CHOOSE_LIST}
      firstTab="illustration"
      strokesOf={async (_mode, tile) => CHOOSE_STROKES[Number(tile.result.id.slice('tile-'.length)) % CHOOSE_STROKES.length]}
    />,
  );
const CHOOSE_EMPTY: LassoChooseList = {tiles: [], text: lassoActionsCopy['choose.empty.photo']('green apple')};
const lassoChoose = (list: LassoChooseList, word: string) =>
  mount(<LassoChoose choice={{word, place: null}} load={async () => list} />);
/** «Make Heading…»'s screen (#820): strokes show the form tabs, a text box its one line. */
const lassoHeadings = (strokes: boolean) =>
  mount(<LassoHeadings choice={{rect: {left: 600, top: 400, right: 800, bottom: 460}, strokes, form: 'typed'}} make={async () => null} close={() => {}} />);

/** The Restyle panel over the note (#877): its side, and what the lassoed strokes share. */
const lassoRestyle = (side: 'top' | 'bottom', same: boolean) =>
  mount(
    <LassoRestyle
      panel={{selection: {count: same ? 3 : 1, pens: same ? 2 : 1, tone: same ? RESTYLE_TONES[0] : null, width: same ? 400 : null}, side}}
      apply={async () => null}
      close={() => {}}
    />,
  );

/** The owner's tablet state of 2026-11-26 (#411): To-Do, Calendar and their accounts on, Digest off, after a sync. */
const OWNER_AT = new Date(2026, 10, 26, 3, 49).getTime();
const OWNER = accountSyncProvider(accountSyncProvider(accountSyncProvider(accountSyncProvider(accountSyncModule(accountSyncModule(accountSyncDefaults(), 'todo', true), 'calendar', true), 'todoist', true), 'google', true), 'icloud', true), 'ics', true);
const OWNER_RUNS = {
  todo: {module: 'todo' as const, at: OWNER_AT, counts: {added: 0, changed: 0, removed: 0}, errors: [], warnings: [], keptLocal: 233},
  calendar: {module: 'calendar' as const, at: OWNER_AT, counts: {added: 0, changed: 0, removed: 1}, errors: [], warnings: [], keptLocal: 0},
};
/** The owner's runs with the calendars a pass listed, for the new-event calendar page (#29, #715). */
const OWNER_CALENDARS = {
  ...OWNER_RUNS,
  calendar: {
    ...OWNER_RUNS.calendar,
    calendars: [
      {calendarId: 'g1', name: 'Work', provider: 'google' as const},
      {calendarId: 'g2', name: 'Family', provider: 'google' as const},
      {calendarId: 'g3', name: 'Holidays', provider: 'google' as const},
      {calendarId: 'i1', name: 'Home', provider: 'icloud' as const},
    ],
  },
};
const SENDING = {module: 'calendar' as const, action: 'send' as const, provider: 'google' as const, done: 12, total: 40};
/** «Remove What Account Sync Wrote» for the To-Do, part way (#685). */
const REMOVING = {module: 'todo' as const, action: 'remove' as const, done: 120, total: 742};
/** The owner's settings with the To-Do turned off, so its «Remove What Account Sync Wrote» row shows (#685). */
const TODO_OFF = accountSyncModule(OWNER, 'todo', false);
const OWNER_SIGN_INS = {todoist: {state: 'signedIn' as const, account: 'Test User (tester@example.com)'}, google: {state: 'signedIn' as const, account: 'tester@example.com'}, icloud: {state: 'signedIn' as const, account: 'tester@example.org'}};
/** Puzzles' host: every permission granted, none, none and Allow refused, or no answer (#453). */
type PuzzlesHost = 'granted' | 'refused' | 'denied' | 'failing';
const puzzlesPorts = (host: PuzzlesHost): PuzzlesPorts => ({
  has: async () => (host === 'failing' ? {ok: false, code: 118, message: 'no note open'} : {ok: true, value: host === 'granted'}),
  request: async () => ({ok: true, value: host === 'denied' ? 0 : 1}),
  log: noop,
});
/** A page no game made, so the Puzzles view opens on its game list (#601). */
const PUZZLES_BLANK_PAGE = {
  here: async () => ({ok: true as const, value: {notePath: '/storage/emulated/0/Note/Puzzles.note', page: 0, size: {width: 1920, height: 2560}, orientation: 'portrait' as const}}),
  codeOf: async () => ({ok: true as const, value: null}),
  log: noop,
};
/** Two synthetic games, so the list shows rows as a game issue adds them. */
const PUZZLES_GAMES: PuzzlesGame[] = [
  {id: 'sample-grid', title: 'Sample grid', subtitle: 'Fill every row and column once', category: 'logic', View: () => <View />},
  {id: 'sample-words', title: 'Sample words', subtitle: 'Find the hidden words', category: 'words', View: () => <View />},
];
/** Presses the control named `label`, as the person would. */
const pressIn = (tree: ReactTestRenderer, label: string) =>
  act(async () => tree.root.find(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function').props.onPress());
/** The space Puzzles' files used on the Manta, 9 KB (`docs/storage.md`, 2026-11-29), at the list's foot (#541). */
const PUZZLES_SPACE = async () => ({ok: true as const, value: 9 * 1024});
const PUZZLES_SPACE_FAILED = async () => ({ok: false as const, code: 0, message: 'not measured'});
/** The Puzzles view on this host; `steps` presses the first game, then each label after it. */
const puzzles = async (host: PuzzlesHost, games: PuzzlesGame[] = [], steps: string[] = [], space: typeof PUZZLES_SPACE | typeof PUZZLES_SPACE_FAILED = PUZZLES_SPACE, developer: DeveloperToolsPort = DEVELOPER_OFF) => {
  const tree = await mount(<PuzzlesView close={noop} ports={puzzlesPorts(host)} games={games} pages={PUZZLES_BLANK_PAGE} space={space} myLanguages={myLanguagesDeps()} developer={developer} />);
  for (const label of steps) {
    await pressIn(tree, label);
  }
  return tree;
};
const OPEN_GAME = 'Sample grid, Fill every row and column once';
/** A maze page of the player's, with a path that goes one cell off the route (#386). */
const MAZE_CODE = 'MZ-10X13-E-7K2Q9X';
const mazeInk = () => {
  const maze = mazeFromCode(MAZE_CODE);
  const on = new Set(maze.solution);
  const k = maze.walls.findIndex(([a, b], i) => maze.open[i] && on.has(a) !== on.has(b));
  const [from, off] = on.has(maze.walls[k][0]) ? maze.walls[k] : [maze.walls[k][1], maze.walls[k][0]];
  const {grid} = mazeLayout(maze, 'portrait', 'right');
  const cells = [...maze.solution.slice(0, maze.solution.indexOf(from) + 1), off];
  return [{points: cells.map(cell => ({x: mazeCellCentre(maze, grid, cell)[0], y: mazeCellCentre(maze, grid, cell)[1]})), element: {}}];
};
/**
 * A cell game's page of the player's, partly filled: the first `count` open cells hold their digit,
 * but the eighth holds the next one and the thirteenth a mark the tablet cannot read (#397, #390).
 */
const cellInk = (grid: Grid, open: readonly (readonly [number, string])[], count: number, largest: number): InkStroke<object>[] =>
  open.slice(0, count).map(([cell, digit], i) => {
    const [x, y] = cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
    const written = i === 7 ? String((Number(digit) % largest) + 1) : i === 12 ? 'x' : digit;
    return {points: [{x, y: y - grid.cell / 4}, {x, y: y + grid.cell / 4}], element: {digit: written}};
  });
const JIGSAW_CODE = 'JS-9-E-1';
const jigsawInk = () => cellInk(jigsawLayout().grid, [...jigsawExpected(jigsawFromCode(JIGSAW_CODE))], 30, 9);
const FUTOSHIKI_CODE = 'FU-6-M-1';
const futoshikiInk = () => {
  const puzzle = futoshikiFromCode(FUTOSHIKI_CODE);
  const open = puzzle.givens.flatMap((given, cell) => (given === 0 ? [[cell, String(puzzle.solution[cell])] as const] : []));
  return cellInk(drawFutoshikiPage(puzzle, {orientation: 'portrait', hand: 'right'}).layout.grid, open, 16, puzzle.size);
};
const SUDOKU_CODE = 'SU-9-M-1';
/** The largest grid, whose answers are numbers of two digits (#383). */
const SUDOKU_16_CODE = 'SU-16-E-1';
const sudokuInk = (code: string) => () => {
  const puzzle = sudokuFromCode(code);
  return cellInk(sudokuLayout(puzzle, 'portrait', 'right').grid, [...sudokuExpected(puzzle)], 30, Math.min(puzzle.shape.size, 9));
};
const KILLER_CODE = 'KS-9-M-1';
const killerInk = () => {
  const puzzle = killerFromCode(KILLER_CODE);
  const open = puzzle.givens.flatMap((given, cell) => (given === 0 ? [[cell, String(puzzle.solution[cell])] as const] : []));
  return cellInk(drawKillerPage(puzzle, {orientation: 'portrait', hand: 'right'}).layout.grid, open, 30, 9);
};
const CALCUDOKU_CODE = 'CD-6-M-1';
const calcudokuInk = () => {
  const puzzle = calcudokuFromCode(CALCUDOKU_CODE);
  const all = puzzle.solution.map((value, cell) => [cell, String(value)] as const);
  return cellInk(drawCalcudokuPage(puzzle, {orientation: 'portrait', hand: 'right'}).layout.grid, all, 20, puzzle.size);
};
/** The largest kakuro, whose page takes the 10 mm cells (#389). */
const KAKURO_CODE = 'KK-12-M-1';
const kakuroInk = () => {
  const puzzle = kakuroFromCode(KAKURO_CODE);
  return cellInk(drawKakuroPage(puzzle, {orientation: 'portrait', hand: 'right'}).layout.grid, [...kakuroAnswers(puzzle)], 40, 9);
};
/** The largest slitherlink, its loop drawn but for two edges, and one edge drawn off it (#391). */
const SLITHERLINK_CODE = 'SL-10X10-M-1';
const slitherlinkInk = () => {
  const puzzle = slitherlinkFromCode(SLITHERLINK_CODE);
  const text = {game: 'Slitherlink', difficulty: 'Medium', rule: ''};
  const {grid} = drawSlitherlinkPage(puzzle, {orientation: 'portrait', hand: 'right', text}).layout;
  const loop = slitherlinkLoop(puzzle);
  const off = slitherlinkEdgeKeys(puzzle.width, puzzle.height).find(key => !loop.includes(key)) as string;
  return [...loop.slice(2), off].map(key => {
    const [[x0, y0], [x1, y1]] = edgeEnds(grid, key);
    return {points: [{x: x0 + (x1 - x0) / 10, y: y0 + (y1 - y0) / 10}, {x: x1 - (x1 - x0) / 10, y: y1 - (y1 - y0) / 10}], element: {}};
  });
};
/** A Bridges page of 10 x 10, its bridges drawn but one, and one link drawn with a bridge too many (#396). */
const BRIDGES_CODE = 'BR-10X10-M-1';
const bridgesInk = () => {
  const puzzle = bridgesFromCode(BRIDGES_CODE);
  const {grid} = drawBridgesPage(puzzle, 'portrait', 'right').layout;
  const counts = puzzle.solution.slice();
  counts[counts.findIndex(count => count === 2)] = 0;
  counts[counts.findIndex(count => count === 1)] = 2;
  return bridgesAnswers(puzzle).flatMap(({from, to}, e) =>
    Array.from({length: counts[e]}, (_, i) => {
      const [[x0, y0], [x1, y1]] = linkLine(grid, from, to, (i - (counts[e] - 1) / 2) * grid.cell * VIEW_LINK_GAP);
      return {points: [{x: x0, y: y0}, {x: x1, y: y1}], element: {}};
    }),
  );
};
/** The largest nonogram, its picture shaded but for its last two cells, and one cell shaded off it (#384). */
const NONOGRAM_CODE = 'NO-15X15-M-1';
const nonogramInk = () => {
  const puzzle = nonogramFromCode(NONOGRAM_CODE);
  const {grid} = layoutNonogramPage(puzzle, {orientation: 'portrait', hand: 'right'});
  const filled = puzzle.solution.flatMap((on, cell) => (on ? [cell] : []));
  const off = puzzle.solution.findIndex(on => !on);
  return [...filled.slice(0, -2), off].map(cell => {
    const [x, y] = [grid.x + (cell % grid.columns) * grid.cell, grid.y + Math.floor(cell / grid.columns) * grid.cell];
    const rows = Array.from({length: 8}, (_, i) => y + grid.cell * (0.12 + i * 0.11));
    return {points: rows.flatMap(row => [{x: x + grid.cell * 0.12, y: row}, {x: x + grid.cell * 0.88, y: row}]), element: {}};
  });
};
/** The largest star battle with two stars a line, its stars drawn but for its last two, and one star off the answer (#392). */
const STAR_BATTLE_CODE = 'SB-10S2-H-1';
const starBattleInk = () => {
  const puzzle = starBattleFromCode(STAR_BATTLE_CODE);
  const {grid} = layoutStarBattle(puzzle, {orientation: 'portrait', hand: 'right'});
  const stars = puzzle.solution.flatMap((on, cell) => (on ? [cell] : []));
  const off = puzzle.solution.findIndex(on => !on);
  return [...stars.slice(0, -2), off].map(cell => {
    const [cx, cy] = cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
    const points = Array.from({length: 6}, (_, i) => {
      const angle = -Math.PI / 2 + (((2 * i) % 5) * 2 * Math.PI) / 5;
      return {x: cx + 0.35 * grid.cell * Math.cos(angle), y: cy + 0.35 * grid.cell * Math.sin(angle)};
    });
    return {points, element: {}};
  });
};
/**
 * The largest binairo, its open cells shaded for black and dotted for white but for the last two,
 * and one marked the other way (#393); with `unread`, the first cell that should be black dotted
 * instead and one cell holding a slash Check cannot read.
 */
const BINAIRO_CODE = 'BI-12-H-1';
const binairoInk = (unread = false) => () => {
  const puzzle = binairoFromCode(BINAIRO_CODE);
  const {grid} = layoutBinairoPage(puzzle, {orientation: 'portrait', hand: 'right'});
  const open = puzzle.givens.flatMap((given, cell) => (given === BINAIRO_OPEN ? [cell] : []));
  const marked = open.slice(0, -2);
  const wrong = unread ? marked.find(cell => puzzle.solution[cell] === 1)! : marked[0];
  const slashed = unread ? marked.find(cell => cell !== wrong)! : -1;
  const at = (cell: number) => [grid.x + (cell % grid.columns) * grid.cell, grid.y + Math.floor(cell / grid.columns) * grid.cell] as const;
  return marked.map(cell => {
    const [x, y] = at(cell);
    if (cell === slashed) {
      return {points: [{x: x + grid.cell * 0.2, y: y + grid.cell * 0.8}, {x: x + grid.cell * 0.8, y: y + grid.cell * 0.2}], element: {}};
    }
    const value = cell === wrong ? 1 - puzzle.solution[cell] : puzzle.solution[cell];
    if (value === 0) {
      return {points: [{x: x + grid.cell * 0.45, y: y + grid.cell * 0.45}, {x: x + grid.cell * 0.55, y: y + grid.cell * 0.55}], element: {}};
    }
    const rows = Array.from({length: 8}, (_, i) => y + grid.cell * (0.12 + i * 0.11));
    return {points: rows.flatMap(row => [{x: x + grid.cell * 0.12, y: row}, {x: x + grid.cell * 0.88, y: row}]), element: {}};
  });
};
/** A game's pages: the current page holds `code` and `ink`, which the tablet reads back, or the host cannot read it. */
const gamePages = (code: string | null, ink: () => InkStroke<object>[], failing = false, copyOf: number | null = null): PuzzlesPages => ({
  here: async () => (failing ? {ok: false, code: 118, message: 'no note open'} : {ok: true, value: {notePath: '/Note/Puzzles.note', page: 0, size: {width: 1920, height: 2560}, orientation: 'portrait'}}),
  // A page made now: its background's name carries the current page layout (#553).
  codeOf: async () => ({ok: true, value: code === null ? null : placedPageCode(code)}),
  // A page with no puzzle is drawn as empty, so «This Page» shows as a place to pick (#662).
  empty: async () => ({ok: true, value: code === null}),
  // An empty copy of the puzzle on page `copyOf`, which the tablet made when a page was added (#663).
  copyOf: async () => ({ok: true, value: copyOf}),
  blank: async () => ({ok: true, value: true}),
  insert: async () => ({ok: true, value: true}),
  ink: async () => ({ok: true, value: ink()}),
  read: async (_here, elements) => ({ok: true, text: elements.map(element => (element as {digit?: string}).digit ?? '').join(' ').trim() || null}),
  clear: async () => ({ok: true, value: 0}),
  hide: async () => {},
  show: async () => {},
  log: noop,
});
/** A game's view on these pages; `steps` presses each label in turn. */
const puzzlesGame = async (game: PuzzleGame, ink: () => InkStroke<object>[], code: string | null, steps: string[] = [], failing = false) => {
  const tree = await mount(<PuzzlesGameView game={game} pages={gamePages(code, ink, failing)} seed={() => '7K2Q9X'} onBack={noop} onClose={noop} />);
  for (const label of steps) {
    await act(async () => {
      tree.root.find(node => (node.props.accessibilityLabel === label || node.props.children === label) && typeof node.props.onPress === 'function').props.onPress();
      // A frame before a page is drawn and one before its puzzle is made from its code (#595).
      for (let frame = 0; frame < 3; frame++) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    });
  }
  return tree;
};
/** The Puzzles view opened on a page `code` made, which opens on that game's «This Page» (#601). */
const puzzlesOnPage = (code: string, ink: () => InkStroke<object>[], copyOf: number | null = null) => {
  const pages = gamePages(code, ink, false, copyOf);
  const games = PUZZLE_GAMES.map(game => puzzleEntry(game, {pages, seed: () => '7K2Q9X'}));
  return mount(<PuzzlesView close={noop} ports={puzzlesPorts('granted')} games={games} pages={pages} space={PUZZLES_SPACE} />);
};
const puzzlesMaze = (code: string | null, steps: string[] = [], failing = false) => puzzlesGame(MAZE, mazeInk, code, steps, failing);
const puzzlesJigsaw = (code: string | null, steps: string[] = []) => puzzlesGame(JIGSAW, jigsawInk, code, steps);
const puzzlesFutoshiki = (code: string | null, steps: string[] = []) => puzzlesGame(FUTOSHIKI, futoshikiInk, code, steps);
const puzzlesSudoku = (code: string | null, steps: string[] = []) => puzzlesGame(SUDOKU, sudokuInk(code ?? SUDOKU_CODE), code, steps);
/** The first seven entries of the sudoku, all right, so «Hint» finds a step to circle (#661). */
const sudokuRightInk = () => {
  const puzzle = sudokuFromCode(SUDOKU_CODE);
  return cellInk(sudokuLayout(puzzle, 'portrait', 'right').grid, [...sudokuExpected(puzzle)], 7, 9);
};
/** Every open cell of the sudoku written right, with no entry changed, so «Hint» says the page is solved (#661). */
const sudokuSolvedInk = () => {
  const puzzle = sudokuFromCode(SUDOKU_CODE);
  const grid = sudokuLayout(puzzle, 'portrait', 'right').grid;
  return [...sudokuExpected(puzzle)].map(([cell, digit]) => {
    const [x, y] = cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
    return {points: [{x, y: y - grid.cell / 4}, {x, y: y + grid.cell / 4}], element: {digit}};
  });
};
/**
 * The entries a player has after every single of the sudoku is written: the next step only rules a
 * value out, so «Hint» frames the technique's cells, circles the target and names the unit (#661).
 */
const sudokuRuledOutInk = () => {
  const puzzle = sudokuFromCode(SUDOKU_CODE);
  const values = puzzle.givens.slice();
  for (let step = nextSudokuStep(puzzle.shape, values); step && step.placements.length > 0; step = nextSudokuStep(puzzle.shape, values)) {
    for (const {cell, value} of step.placements) {values[cell] = value;}
  }
  const written = [...sudokuExpected(puzzle)].filter(([cell]) => values[cell] !== 0);
  const grid = sudokuLayout(puzzle, 'portrait', 'right').grid;
  return written.map(([cell, digit]) => {
    const [x, y] = cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
    return {points: [{x, y: y - grid.cell / 4}, {x, y: y + grid.cell / 4}], element: {digit}};
  });
};
/**
 * The sudoku whose «Hint» finds no step, which the step solver reaches on no puzzle of the banks, so
 * its note is the real one over the real page, answered by hand here.
 */
const SUDOKU_STUCK: PuzzleGame = {
  ...SUDOKU,
  open: (code, shape) => {
    const puzzle = SUDOKU.open!(code, shape);
    return {...puzzle, hint: async () => ({kind: 'note', picture: puzzle.page, note: playCopy['hint.stuck']})};
  },
};
const puzzlesKiller = (code: string | null, steps: string[] = []) => puzzlesGame(KILLER, killerInk, code, steps);
const puzzlesCalcudoku = (code: string | null, steps: string[] = []) => puzzlesGame(CALCUDOKU, calcudokuInk, code, steps);
const puzzlesKakuro = (code: string | null, steps: string[] = []) => puzzlesGame(KAKURO, kakuroInk, code, steps);
const puzzlesSlitherlink = (code: string | null, steps: string[] = []) => puzzlesGame(SLITHERLINK, slitherlinkInk, code, steps);
const puzzlesBridges = (code: string | null, steps: string[] = []) => puzzlesGame(BRIDGES, bridgesInk, code, steps);
const puzzlesNonogram = (code: string | null, steps: string[] = []) => puzzlesGame(NONOGRAM, nonogramInk, code, steps);
const puzzlesStarBattle = (code: string | null, steps: string[] = []) => puzzlesGame(STAR_BATTLE, starBattleInk, code, steps);
const puzzlesBinairo = (code: string | null, steps: string[] = [], unread = false) => puzzlesGame(BINAIRO, binairoInk(unread), code, steps);
/**
 * The largest hitori, a banked one (#394): every cell to shade hatched but the last, one white cell
 * hatched by mistake, and a circle round the first white cell, as a player keeps it white.
 */
const HITORI_CODE = 'HI-12-H-B0';
const hitoriInk = () => {
  const puzzle = hitoriFromCode(HITORI_CODE);
  const {grid} = hitoriLayout(puzzle, {orientation: 'portrait', hand: 'right'});
  const shaded = puzzle.solution.flatMap((black, cell) => (black ? [cell] : []));
  const white = puzzle.solution.flatMap((black, cell) => (black ? [] : [cell]));
  const at = (cell: number) => [grid.x + (cell % grid.columns) * grid.cell, grid.y + Math.floor(cell / grid.columns) * grid.cell] as const;
  const hatch = (cell: number) => {
    const [x, y] = at(cell);
    const rows = Array.from({length: 8}, (_, i) => y + grid.cell * (0.12 + i * 0.11));
    return {points: rows.flatMap(row => [{x: x + grid.cell * 0.12, y: row}, {x: x + grid.cell * 0.88, y: row}]), element: {}};
  };
  const [cx, cy] = cellCenter(grid, white[0] % grid.columns, Math.floor(white[0] / grid.columns));
  const ring = {points: Array.from({length: 33}, (_, i) => ({x: cx + grid.cell * 0.38 * Math.cos((i / 32) * 2 * Math.PI), y: cy + grid.cell * 0.38 * Math.sin((i / 32) * 2 * Math.PI)})), element: {}};
  return [...shaded.slice(0, -1), white[1]].map(hatch).concat([ring]);
};
const puzzlesHitori = (code: string | null, steps: string[] = []) => puzzlesGame(HITORI, hitoriInk, code, steps);
/**
 * The largest Light Up, a banked one (#395): a circle in every bulb cell but the last, one circle in
 * a cell with no bulb, and a dot in the first cell left without one, as a player marks it.
 */
const LIGHT_UP_CODE = 'LU-12X12-H-B0';
const lightUpInk = () => {
  const puzzle = lightUpFromCode(LIGHT_UP_CODE);
  const {grid} = drawLightUpPage(puzzle, {orientation: 'portrait', hand: 'right'}).layout;
  const bulbs = puzzle.solution.flatMap((bulb, cell) => (bulb ? [cell] : []));
  const empty = puzzle.walls.flatMap((wall, cell) => (wall || puzzle.solution[cell] ? [] : [cell]));
  const centre = (cell: number) => cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
  const ring = (cell: number) => {
    const [cx, cy] = centre(cell);
    return {points: Array.from({length: 25}, (_, i) => ({x: cx + grid.cell * 0.3 * Math.cos((i / 24) * 2 * Math.PI), y: cy + grid.cell * 0.3 * Math.sin((i / 24) * 2 * Math.PI)})), element: {}};
  };
  const [dx, dy] = centre(empty[1]);
  return [...bulbs.slice(0, -1), empty[0]].map(ring).concat([{points: [{x: dx, y: dy}, {x: dx + 3, y: dy + 2}], element: {}}]);
};
const puzzlesLightUp = (code: string | null, steps: string[] = []) => puzzlesGame(LIGHT_UP, lightUpInk, code, steps);
/**
 * The largest word search, a hard Portuguese one (#385): every word struck end to end but the last,
 * and one strike over five cells of the middle row that finds no word.
 */
const WORD_SEARCH_CODE = 'WS-15PT-H-7K2Q9X';
const wordSearchInk = () => {
  const game = wordSearchFromCode(WORD_SEARCH_CODE, Object.fromEntries(WORD_LANGUAGES.map(language => [language, {list: WORD_LISTS[language], avoid: WORD_AVOID[language]}])) as Parameters<typeof wordSearchFromCode>[1]);
  const {grid} = wordSearchLayout(game, {orientation: 'portrait', hand: 'right'});
  const at = (cell: number) => cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
  const strike = (from: number, to: number) => {
    const [[x0, y0], [x1, y1]] = [at(from), at(to)];
    return {points: Array.from({length: 21}, (_, i) => ({x: x0 + ((x1 - x0) * i) / 20, y: y0 + ((y1 - y0) * i) / 20})), element: {}};
  };
  const struck = game.puzzle.words.slice(0, -1).map(({cells}) => strike(cells[0], cells[cells.length - 1]));
  return [...struck, strike(grid.columns * 7, grid.columns * 7 + 4)];
};
const puzzlesWordSearch = (code: string | null, steps: string[] = []) => puzzlesGame(WORD_SEARCH, wordSearchInk, code, steps);
/** The hardest English fill-in (#398): all but six letters written, the eighth one wrong. */
const FILL_IN_CODE = 'FI-EN-H-1';
/** A word game's page written by hand: every open cell but the last six, the eighth one wrong (#398, #399, #400). */
const writtenWords = (grid: Grid, open: readonly (readonly [number, string])[]) =>
  open.slice(0, -6).map(([cell, letter], i) => {
    const [x, y] = cellCenter(grid, cell % grid.columns, Math.floor(cell / grid.columns));
    const written = i === 7 ? (letter === 'E' ? 'A' : 'E') : letter;
    return {points: [{x, y: y - grid.cell / 4}, {x, y: y + grid.cell / 4}], element: {digit: written}};
  });
const fillInInk = () => {
  const puzzle = fillInFromCode(FILL_IN_CODE, WORD_LISTS);
  const {grid} = layoutFillInPage(puzzle, {orientation: 'portrait', hand: 'right'}, fillInCopy.heading).page;
  return writtenWords(grid, [...fillInExpected(puzzle)]);
};
const puzzlesFillIn = (code: string | null, steps: string[] = []) => puzzlesGame(FILL_IN, fillInInk, code, steps);
/** The hardest English codeword (#399): all but six letters written, the eighth one wrong. */
const CODEWORD_CODE = 'CW-13EN-H-1';
const codewordInk = () => {
  const puzzle = codewordFromCode(CODEWORD_CODE, WORD_LISTS);
  return writtenWords(drawCodewordPage(puzzle, {orientation: 'portrait', hand: 'right'}).layout.grid, [...codewordAnswers(puzzle)]);
};
const puzzlesCodeword = (code: string | null, steps: string[] = []) => puzzlesGame(CODEWORD, codewordInk, code, steps);
/** The largest English crossword (#400): all but six letters written, the eighth one wrong. */
const CROSSWORD_CODE = 'CR-9EN-H-1';
const crosswordInk = () => {
  const puzzle = crosswordFromCode(CROSSWORD_CODE, CLUE_BANKS);
  const text = {game: crosswordCopy.title, difficulty: playCopy.bands.hard, rule: crosswordCopy.rule, across: crosswordCopy.across, down: crosswordCopy.down};
  return writtenWords(drawCrosswordPage(puzzle, {orientation: 'portrait', hand: 'right'}, text).layout.grid, [...crosswordAnswers(puzzle)]);
};
const puzzlesCrossword = (code: string | null, steps: string[] = []) => puzzlesGame(CROSSWORD, crosswordInk, code, steps);
/** The hardest German arrowword (#401), from the bank: all but six letters written, the eighth one wrong. */
const ARROWWORD_CODE = 'AW-DE8X8-H-B0';
const arrowwordInk = () => {
  const puzzle = arrowwordFromCode(ARROWWORD_CODE, arrowwordClueBanks());
  const text = {game: arrowwordCopy.title, difficulty: playCopy.bands.hard, rule: arrowwordCopy.rule};
  return writtenWords(drawArrowwordPage(puzzle, {orientation: 'portrait', hand: 'right'}, text).layout.grid, [...arrowwordAnswers(puzzle)]);
};
const puzzlesArrowword = (code: string | null, steps: string[] = []) => puzzlesGame(ARROWWORD, arrowwordInk, code, steps);

const ACCOUNT_SYNC_ICLOUD_FORM = (() => {
  const form = ACCOUNT_SYNC_SIGN_IN_FORMS.icloud;
  if (form?.kind !== 'typed') {
    throw new Error('the iCloud sign-in form is not typed');
  }
  return form;
})();
/** Todoist's Connect page: the steps and the code of its one-time page (#714, #791). */
const ACCOUNT_SYNC_TODOIST_FORM = (() => {
  const form = ACCOUNT_SYNC_SIGN_IN_FORMS.todoist;
  if (form?.kind !== 'phone') {
    throw new Error('the Todoist sign-in form is not sent from the phone');
  }
  return form;
})();
/** Google Calendar's Connect page: the same phone steps and code (#788, #791). */
const ACCOUNT_SYNC_GOOGLE_FORM = (() => {
  const form = ACCOUNT_SYNC_SIGN_IN_FORMS.google;
  if (form?.kind !== 'phone') {
    throw new Error('the Google sign-in form is not sent from the phone');
  }
  return form;
})();
const SYNC = {running: false, onSyncNow: noop};
/** A run log of a few synthetic lines, newest first, as the Developer Tools' Logs page shows it (#766). */
const developerTools = (show: boolean) => {
  const tools = memoryDeveloperTools({show, detailed: false});
  ['+12ms settings: read', '+40ms getPluginDirPath -> ok "/data/plugin" (3 ms)', '+95ms storage: measured 4 places'].forEach(tools.add);
  return tools;
};
/** The two Developer Tools states every plugin's renders take, each made once, as a plugin's own port is (#766). */
const DEVELOPER_OFF = developerTools(false);
const DEVELOPER_ON = developerTools(true);
/** The Developer Tools section, then the sub-page its rows open, as a finger opens them. */
const DEVELOPER_SECTION = [DEVELOPER_TEXT.section];
const DEVELOPER_LOGS = [DEVELOPER_TEXT.section, DEVELOPER_TEXT.logs];
/** Account Sync's Settings with these settings, runs, sign-ins and title marks, as App draws it (#411, #705). */
/** To-Do's Helper need, not ready, with the fix for its state (#778). */
const helperNeeds = (fix: keyof typeof HELPER_FIXES | 'ready'): Parameters<typeof accountSyncSections>[0]['needs'] => ({
  todo: [{id: 'helper', kind: 'hidden', state: fix === 'ready' ? {status: 'ready'} : {status: 'missing', problem: {what: 'Ink Tools Helper', fix: HELPER_FIXES[fix]}}}],
});

function AccountSyncScreen({settings, runs, signIns, sync, marks, needs, developer = DEVELOPER_OFF, lastPass, live = {}, ask}: {settings: AccountSyncSettingsValue; runs: object; signIns: object; sync: AccountSyncSync; marks: TitleMarks; needs?: Parameters<typeof accountSyncSections>[0]['needs']; developer?: DeveloperToolsPort; lastPass?: AccountSyncLastPass; live?: Partial<Record<string, AccountSyncLive>>; ask?: Parameters<typeof accountSyncSections>[0]['ask']}) {
  const titles = accountSyncTitles(marks, noop);
  const modules = accountSyncRows(settings, {todo: [], calendar: []}, runs, signIns, noop, noop);
  // Test Mode's rows and banner (#768), with a runner that does nothing.
  const testMode = useAccountSyncTestMode({settings, update: async () => {}, sync: ACCOUNT_SYNC_TEST_RUNNER, lastPass, modules, log: noop});
  const rows = [
    <AccountSyncVerifyRow key="verify" sync={ACCOUNT_SYNC_VERIFY_RUNNER} save={ACCOUNT_SYNC_VERIFY_SAVE} plugin={accountSyncPlugin} log={noop} />,
    <AccountSyncDiagnosticsRow key="diagnostics" needs={needs ?? {}} runs={runs as Parameters<typeof AccountSyncDiagnosticsRow>[0]['runs']} copyText={noop} />,
  ];
  const developerSections = useDeveloperTools({config: accountSyncPlugin, tools: developer, rows, pages: [testMode.page]});
  return (
    <AccountSyncSettings
      state={{kind: 'ready', sync}}
      banner={testMode.banner}
      sections={onConnect => accountSyncSections({settings, onChange: noop, modules: modules.map(row => ({...row, live: live[row.id]})), onConnect, now: OWNER_AT, measureStorage: BRIDGE_STORAGE, titles, needs, developer: developerSections, ask})}
      onClose={noop}
    />
  );
}
type AccountSyncLastPass = NonNullable<Parameters<typeof useAccountSyncTestMode>[0]['lastPass']>;
/** Verify Sync's synthetic counts (#790): a long line, with a duplicate, an item missing on each side and two kinds that differ. */
const ACCOUNT_SYNC_VERIFY_RUNNER = {
  verify: async () => ({
    service: 42, tablet: 43, matched: 40, duplicates: 1, missingOnTablet: 2, missingOnService: 1, unread: 0,
    mismatches: {title: 0, completed: 0, parent: 0, list: 1, dueDate: 2, dueTime: 0, recurrence: 0},
  }),
};
const ACCOUNT_SYNC_VERIFY_SAVE = async () => ({ok: true as const, value: '/storage/emulated/0/EXPORT/account-sync-verify-20261210-091500.txt'});
const ACCOUNT_SYNC_TEST_RUNNER = {testProject: async () => ({done: 0, errors: []}), forgetState: async () => 'test' as const};
/** One synthetic Test Mode pass (#768): 20 tasks pulled, one failed, in 4.2 s and 6 requests. */
const ACCOUNT_SYNC_TEST_PASS: AccountSyncLastPass = {
  mode: 'test',
  ms: 4200,
  todoistRequests: 6,
  runs: [{module: 'todo', at: OWNER_AT, counts: {added: 20, changed: 0, removed: 0}, errors: ['create Test task 21: refused'], warnings: [], keptLocal: 2}],
};
const ACCOUNT_SYNC_TEST_MODE = accountSyncTestMode(SIGNED_IN, true);
type AccountSyncSync = typeof SYNC & {running: boolean; removal?: 'running'};
/** Each module row's live line and count, as App routes them (#774). */
const accountSyncLines = (settings: AccountSyncSettingsValue, input: Omit<Parameters<typeof accountSyncLive>[0], 'on'>) => accountSyncLive({on: settings.modules, ...input});
const accountSync = (settings: AccountSyncSettingsValue, runs = {}, signIns = {}, sync: AccountSyncSync = SYNC, section?: string | string[], marks: TitleMarks = DEFAULT_TITLE_MARKS, live = {}) =>
  settingsAt(<AccountSyncScreen settings={settings} runs={runs} signIns={signIns} sync={sync} marks={marks} live={live} />, section);
/** «Task Titles ›», a page of To-Do (#779), then one of its marks' pages. */
const TITLES = [accountSyncCopy['module.todo'], accountSyncCopy['titles.title']];
const titleMark = (...labels: string[]) => [...TITLES, ...labels];
/** Smart Pen's Settings, read and every module on, with `section` open (#705). */
/** A gesture's Settings page: the «Gestures» section, then the gesture's row (#715, #738). */
const gestureSection = (gesture: Gesture) => [smartPenGestureCopy['settings.title'], smartPenGestureCopy[`gesture.${gesture}`]];
/** Smart Pen's Table view (#876), after `presses`; `failing` makes «Insert» fail with a synthetic reason. */
const smartPenTable = (presses: string[] = [], failing = false) =>
  settingsAt(<TableView insert={async () => (failing ? smartPenTableCopy['error.refused'] : null)} onClose={noop} />, presses);
const MORE_ROWS = smartPenTableCopy['more.label'].replace('{what}', 'rows');
const smartPen = (section?: string | string[], developer: DeveloperToolsPort = DEVELOPER_OFF, settings: PenSettings = DEFAULT_PEN_SETTINGS, granted: (permission: string) => boolean = () => true) =>
  settingsAt(<SmartPenSettings checkNeeds={() => checkPenModules({granted: async permission => granted(permission)})} measureStorage={PEN_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} close={noop} load={async () => settings} save={async () => {}} apply={async () => {}} checkGestures={async () => ({kind: 'met'})} developer={developer} />, section);
/** Lasso Actions' Language Packs (#728): the first registry language installed, the others offered, synthetic sizes. */
const LASSO_PACK = (language: string, version: string, megabytes: number, hash: string): RemotePack => ({
  language, version, size: Math.round(megabytes * 1024 * 1024), sha256: hash.repeat(64), licence: 'CC BY-SA 4.0', url: `https://example.test/${language}.pack`,
});
const LASSO_PACKS: RemotePack[] = [LASSO_PACK(LANGUAGES[0], '2', 14, 'a'), LASSO_PACK(LANGUAGES[1], '1', 12, 'b'), LASSO_PACK(LANGUAGES[2], '1', 3.4, 'c')];
const LASSO_PACK_DEPS: PackDeps = {
  catalog: async () => ({ok: true, value: LASSO_PACKS}),
  host: {
    ...fakePackHost({}),
    readText: async () => ({ok: true, value: serializeCatalog({packs: [{...LASSO_PACKS[0], file: packFileName(LASSO_PACKS[0])}]})}),
  },
  needs: {online: async () => true, metered: async () => false, sharedFolder: async () => true, freeBytes: async () => 2 ** 30},
  ask: async () => ({ok: true, value: false}),
};
/** My Languages over a synthetic file of three languages, the shared folder ready, or a permission missing (#726). */
const myLanguagesDeps = (missing = false, languages: readonly string[] = LANGUAGES): MyLanguagesDeps => ({
  ...myLanguagesStore({
    readText: async () => ({ok: true, value: JSON.stringify({languages: [...languages]})}),
    writeText: async () => ({ok: true, value: null}),
  }),
  check: myLanguagesCheck(async () => ({ok: true, value: missing ? {status: 'needs', missing: ['plugin.permission.FILE:WRITE']} : {status: 'ready'}}), async () => {}),
});
/** Account Sync's one-time page (#714, #770, #791): open at a synthetic LAN address with the service's sign-in code, or no Wi-Fi. */
const handoverPorts = (wifi: boolean, token?: {sent?: (token: string) => void}): TabletPorts => ({
  start: async () => (wifi ? {ok: true, value: {url: 'http://192.0.2.23:41234/6f1c2a9d4e8b7c3f5a0d2e9b8c7a6f51', verifier: 'synthetic-verifier', challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'}} : {ok: false, code: -2, message: 'no Wi-Fi', moduleCode: 'NO_WIFI'}),
  stop: async () => ({ok: true, value: true}),
  onToken: listener => {
    if (token) {
      token.sent = listener;
    }
    return () => {};
  },
  onCallback: () => () => {},
  answer: async () => ({ok: true, value: true}),
  onEnded: () => () => {},
  fetch: async () => ({ok: false, status: 503, json: async () => ({})}),
  now: () => 0,
  log: () => {},
});
/** Todoist's Connect page after a token from the phone, saved by `onConnect` or refused by it (#791). */
const connectAfterToken = async (onConnect: (secret: string) => Promise<void>) => {
  const phone: {sent?: (token: string) => void} = {};
  const tree = await mount(<AccountSyncConnectSteps provider={{id: 'todoist', name: 'Todoist', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect}} form={ACCOUNT_SYNC_TODOIST_FORM} ports={handoverPorts(true, phone)} onClose={noop} />);
  await act(async () => phone.sent?.('render-token-0000'));
  return tree;
};
/** Lasso Actions' Settings with `section` open (#705). */
const lassoActions = (section?: string | string[], languages = myLanguagesDeps(), developer: DeveloperToolsPort = DEVELOPER_OFF, granted: (permission: string) => boolean = () => true) =>
  settingsAt(<LassoActionsSettings checkNeeds={() => checkLassoModules({granted: async permission => granted(permission)})} close={noop} measureStorage={LASSO_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} packs={LASSO_PACK_DEPS} myLanguages={languages} developer={developer} />, section);
/** Device Link's Settings with its saved devices and `section` open. */
const deviceLink = (section: string | string[], developer: DeveloperToolsPort = DEVELOPER_OFF) =>
  settingsAt(<DeviceLinkSettings settings={SAVED_SETTINGS} devices={TRANSFER_DEVICES} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} developer={developer} />, section);

// One line per screen, so adding one is one line.
// prettier-ignore
export const SCREENS: ScreenRender[] = [
  {name: 'ui-kit-needs', render: () => mount(<Needs problem={{what: 'Sample access is off', reason: 'The sample tool reads the sample folder to show your pictures.', fix: {label: 'Turn it on', run: () => {}}}} onClose={() => {}} />)},
  {name: 'ui-kit-needs-steps', render: () => mount(<Needs problem={{what: 'Sample setting is off', reason: 'Only you can turn it on.', fix: {steps: ['Open Settings on the tablet.', 'Turn on Sample setting.']}}} onClose={() => {}} />)},
  {name: 'ui-kit-error', render: () => mount(<ErrorView problem={{what: 'Unable to Reach the Device', reason: 'The sample device did not answer.'}} onRetry={() => {}} onClose={() => {}} />)},
  {name: 'puzzles', render: () => puzzles('granted')},
  {name: 'puzzles-games', render: () => puzzles('granted', PUZZLES_GAMES)},
  {name: 'puzzles-games-space-failed', render: () => puzzles('granted', PUZZLES_GAMES, [], PUZZLES_SPACE_FAILED)},
  {name: 'puzzles-needs', render: () => puzzles('refused', PUZZLES_GAMES, [OPEN_GAME])},
  {name: 'puzzles-needs-steps', render: () => puzzles('denied', PUZZLES_GAMES, [OPEN_GAME, 'Allow'])},
  {name: 'puzzles-error', render: () => puzzles('failing', PUZZLES_GAMES, [OPEN_GAME])},
  {name: 'puzzles-settings', render: () => puzzles('granted', PUZZLES_GAMES, [puzzlesCopy.settings])},
  {name: 'puzzles-maze', render: () => puzzlesMaze(null)},
  {name: 'puzzles-maze-page', render: () => puzzlesMaze(MAZE_CODE)},
  {name: 'puzzles-maze-check', render: () => puzzlesMaze(MAZE_CODE, ['Check'])},
  {name: 'puzzles-maze-solution', render: () => puzzlesMaze(MAZE_CODE, ['Show Solution'])},
  {name: 'puzzles-maze-error', render: () => puzzlesMaze(null, [], true)},
  {name: 'puzzles-list', render: () => puzzles('granted', [...PUZZLES_LIST])},
  {name: 'puzzles-list-words', render: () => puzzles('granted', [...PUZZLES_LIST], ['Words'])},
  {name: 'puzzles-list-mazes', render: () => puzzles('granted', [...PUZZLES_LIST], ['Mazes'])},
  {name: 'puzzles-list-two-players', render: () => puzzles('granted', [...PUZZLES_LIST], ['Two players'])},
  {name: 'puzzles-open-sudoku-page', render: () => puzzlesOnPage(SUDOKU_CODE, sudokuInk(SUDOKU_CODE))},
  {name: 'puzzles-open-futoshiki-page', render: () => puzzlesOnPage(FUTOSHIKI_CODE, futoshikiInk)},
  {name: 'puzzles-open-empty-copy', render: () => puzzlesOnPage(MAZE_CODE, () => [], 2)},
  {name: 'puzzles-jigsaw', render: () => puzzlesJigsaw(null)},
  {name: 'puzzles-jigsaw-page', render: () => puzzlesJigsaw(JIGSAW_CODE)},
  {name: 'puzzles-jigsaw-check', render: () => puzzlesJigsaw(JIGSAW_CODE, ['Check'])},
  {name: 'puzzles-jigsaw-solution', render: () => puzzlesJigsaw(JIGSAW_CODE, ['Show Solution'])},
  {name: 'puzzles-sudoku', render: () => puzzlesSudoku(null)},
  {name: 'puzzles-sudoku-page', render: () => puzzlesSudoku(SUDOKU_CODE)},
  {name: 'puzzles-sudoku-check', render: () => puzzlesSudoku(SUDOKU_CODE, ['Check'])},
  {name: 'puzzles-sudoku-solution', render: () => puzzlesSudoku(SUDOKU_CODE, ['Show Solution'])},
  {name: 'puzzles-sudoku-hint', render: () => puzzlesGame(SUDOKU, sudokuRightInk, SUDOKU_CODE, ['Hint'])},
  {name: 'puzzles-sudoku-hint-ruled-out', render: () => puzzlesGame(SUDOKU, sudokuRuledOutInk, SUDOKU_CODE, ['Hint'])},
  {name: 'puzzles-sudoku-hint-solved', render: () => puzzlesGame(SUDOKU, sudokuSolvedInk, SUDOKU_CODE, ['Hint'])},
  /** The solved screen after «Check» (#753), beside puzzles-sudoku-check, the unsolved verdict. */
  {name: 'puzzles-sudoku-check-solved', render: () => puzzlesGame(SUDOKU, sudokuSolvedInk, SUDOKU_CODE, ['Check'])},
  {name: 'puzzles-sudoku-hint-stuck', render: () => puzzlesGame(SUDOKU_STUCK, sudokuRightInk, SUDOKU_CODE, ['Hint'])},
  {name: 'puzzles-sudoku-hint-mistakes', render: () => puzzlesSudoku(SUDOKU_CODE, ['Hint'])},
  {name: 'puzzles-sudoku-16-solution', render: () => puzzlesSudoku(SUDOKU_16_CODE, ['Show Solution'])},
  {name: 'puzzles-killer', render: () => puzzlesKiller(null)},
  {name: 'puzzles-killer-page', render: () => puzzlesKiller(KILLER_CODE)},
  {name: 'puzzles-killer-check', render: () => puzzlesKiller(KILLER_CODE, ['Check'])},
  {name: 'puzzles-killer-solution', render: () => puzzlesKiller(KILLER_CODE, ['Show Solution'])},
  {name: 'puzzles-calcudoku', render: () => puzzlesCalcudoku(null)},
  {name: 'puzzles-calcudoku-page', render: () => puzzlesCalcudoku(CALCUDOKU_CODE)},
  {name: 'puzzles-calcudoku-check', render: () => puzzlesCalcudoku(CALCUDOKU_CODE, ['Check'])},
  {name: 'puzzles-calcudoku-solution', render: () => puzzlesCalcudoku(CALCUDOKU_CODE, ['Show Solution'])},
  {name: 'puzzles-futoshiki', render: () => puzzlesFutoshiki(null)},
  {name: 'puzzles-futoshiki-page', render: () => puzzlesFutoshiki(FUTOSHIKI_CODE)},
  {name: 'puzzles-futoshiki-check', render: () => puzzlesFutoshiki(FUTOSHIKI_CODE, ['Check'])},
  {name: 'puzzles-futoshiki-solution', render: () => puzzlesFutoshiki(FUTOSHIKI_CODE, ['Show Solution'])},
  // What a first press shows while the page's puzzle is made again from its code (#595).
  {name: 'puzzles-futoshiki-preparing', render: () => mount(<LoadingView title={FUTOSHIKI.title} text={playCopy['here.preparing']} onClose={noop} />)},
  {name: 'puzzles-kakuro', render: () => puzzlesKakuro(null)},
  {name: 'puzzles-kakuro-page', render: () => puzzlesKakuro(KAKURO_CODE)},
  {name: 'puzzles-kakuro-check', render: () => puzzlesKakuro(KAKURO_CODE, ['Check'])},
  {name: 'puzzles-kakuro-solution', render: () => puzzlesKakuro(KAKURO_CODE, ['Show Solution'])},
  {name: 'puzzles-slitherlink', render: () => puzzlesSlitherlink(null)},
  {name: 'puzzles-slitherlink-page', render: () => puzzlesSlitherlink(SLITHERLINK_CODE)},
  {name: 'puzzles-slitherlink-check', render: () => puzzlesSlitherlink(SLITHERLINK_CODE, ['Check'])},
  {name: 'puzzles-slitherlink-solution', render: () => puzzlesSlitherlink(SLITHERLINK_CODE, ['Show Solution'])},
  {name: 'puzzles-bridges', render: () => puzzlesBridges(null)},
  {name: 'puzzles-bridges-page', render: () => puzzlesBridges(BRIDGES_CODE)},
  {name: 'puzzles-bridges-check', render: () => puzzlesBridges(BRIDGES_CODE, ['Check'])},
  {name: 'puzzles-bridges-solution', render: () => puzzlesBridges(BRIDGES_CODE, ['Show Solution'])},
  {name: 'puzzles-nonogram', render: () => puzzlesNonogram(null)},
  {name: 'puzzles-nonogram-page', render: () => puzzlesNonogram(NONOGRAM_CODE)},
  {name: 'puzzles-nonogram-check', render: () => puzzlesNonogram(NONOGRAM_CODE, ['Check'])},
  {name: 'puzzles-nonogram-solution', render: () => puzzlesNonogram(NONOGRAM_CODE, ['Show Solution'])},
  {name: 'puzzles-star-battle', render: () => puzzlesStarBattle(null)},
  {name: 'puzzles-star-battle-page', render: () => puzzlesStarBattle(STAR_BATTLE_CODE)},
  {name: 'puzzles-star-battle-two', render: () => puzzlesStarBattle(null, [`${playCopy.size}: 10 x 10`, `${starBattleCopy.stars}: ${starBattleCopy.starsLabel(2)}`])},
  {name: 'puzzles-star-battle-check', render: () => puzzlesStarBattle(STAR_BATTLE_CODE, ['Check'])},
  {name: 'puzzles-star-battle-solution', render: () => puzzlesStarBattle(STAR_BATTLE_CODE, ['Show Solution'])},
  {name: 'puzzles-binairo', render: () => puzzlesBinairo(null)},
  {name: 'puzzles-binairo-page', render: () => puzzlesBinairo(BINAIRO_CODE)},
  {name: 'puzzles-binairo-check', render: () => puzzlesBinairo(BINAIRO_CODE, ['Check'])},
  {name: 'puzzles-binairo-check-unread', render: () => puzzlesBinairo(BINAIRO_CODE, ['Check'], true)},
  {name: 'puzzles-binairo-solution', render: () => puzzlesBinairo(BINAIRO_CODE, ['Show Solution'])},
  {name: 'puzzles-hitori', render: () => puzzlesHitori(null)},
  {name: 'puzzles-hitori-page', render: () => puzzlesHitori(HITORI_CODE)},
  {name: 'puzzles-hitori-check', render: () => puzzlesHitori(HITORI_CODE, ['Check'])},
  {name: 'puzzles-hitori-solution', render: () => puzzlesHitori(HITORI_CODE, ['Show Solution'])},
  {name: 'puzzles-light-up', render: () => puzzlesLightUp(null)},
  {name: 'puzzles-light-up-page', render: () => puzzlesLightUp(LIGHT_UP_CODE)},
  {name: 'puzzles-light-up-check', render: () => puzzlesLightUp(LIGHT_UP_CODE, ['Check'])},
  {name: 'puzzles-light-up-solution', render: () => puzzlesLightUp(LIGHT_UP_CODE, ['Show Solution'])},
  {name: 'puzzles-word-search', render: () => puzzlesWordSearch(null)},
  {name: 'puzzles-word-search-page', render: () => puzzlesWordSearch(WORD_SEARCH_CODE)},
  {name: 'puzzles-word-search-check', render: () => puzzlesWordSearch(WORD_SEARCH_CODE, ['Check'])},
  {name: 'puzzles-word-search-solution', render: () => puzzlesWordSearch(WORD_SEARCH_CODE, ['Show Solution'])},
  {name: 'puzzles-fill-in', render: () => puzzlesFillIn(null)},
  {name: 'puzzles-fill-in-page', render: () => puzzlesFillIn(FILL_IN_CODE)},
  {name: 'puzzles-fill-in-check', render: () => puzzlesFillIn(FILL_IN_CODE, ['Check'])},
  {name: 'puzzles-fill-in-solution', render: () => puzzlesFillIn(FILL_IN_CODE, ['Show Solution'])},
  {name: 'puzzles-codeword', render: () => puzzlesCodeword(null)},
  {name: 'puzzles-codeword-page', render: () => puzzlesCodeword(CODEWORD_CODE)},
  {name: 'puzzles-codeword-check', render: () => puzzlesCodeword(CODEWORD_CODE, ['Check'])},
  {name: 'puzzles-codeword-solution', render: () => puzzlesCodeword(CODEWORD_CODE, ['Show Solution'])},
  {name: 'puzzles-crossword', render: () => puzzlesCrossword(null)},
  {name: 'puzzles-crossword-page', render: () => puzzlesCrossword(CROSSWORD_CODE)},
  {name: 'puzzles-crossword-check', render: () => puzzlesCrossword(CROSSWORD_CODE, ['Check'])},
  {name: 'puzzles-crossword-solution', render: () => puzzlesCrossword(CROSSWORD_CODE, ['Show Solution'])},
  {name: 'puzzles-arrowword', render: () => puzzlesArrowword(null)},
  {name: 'puzzles-arrowword-page', render: () => puzzlesArrowword(ARROWWORD_CODE)},
  {name: 'puzzles-arrowword-check', render: () => puzzlesArrowword(ARROWWORD_CODE, ['Check'])},
  {name: 'puzzles-arrowword-solution', render: () => puzzlesArrowword(ARROWWORD_CODE, ['Show Solution'])},
  {name: 'puzzles-board', render: () => puzzlesGame(BOARDS[1], () => [], null)},
  {name: 'smart-pen-settings', render: () => smartPen()},
  // Modify Files not allowed: each module that writes to the note says so as its status line (#866).
  {name: 'smart-pen-settings-needs', render: () => smartPen(undefined, DEVELOPER_OFF, DEFAULT_PEN_SETTINGS, permission => !permission.endsWith('FILE:WRITE'))},
  // The Table view (#876): its first size, the most rows (+ disabled), and a refused insert.
  {name: 'smart-pen-table', render: () => smartPenTable()},
  {name: 'smart-pen-table-most', render: () => smartPenTable(Array(7).fill(MORE_ROWS))},
  {name: 'smart-pen-table-error', render: () => smartPenTable([smartPenTableCopy.insert], true)},
  // One render per section of the two panes (#705).
  {name: 'smart-pen-text', render: () => smartPen(smartPenCopy['module.text'])},
  {name: 'smart-pen-shapes', render: () => smartPen(smartPenCopy['module.shapes'])},
  // Each shape's row opens its popup with its switch and size (#850): the first row and the last.
  {name: 'smart-pen-shapes-triangle', render: () => smartPen([smartPenCopy['module.shapes'], `${smartPenShapesCopy['shape.triangle']}, 16 mm`])},
  {name: 'smart-pen-shapes-arrow', render: () => smartPen([smartPenCopy['module.shapes'], `${smartPenShapesCopy['shape.arrow']}, 16 mm`])},
  // A shape turned off: its row reads Off and its popup holds only the switch (#850).
  {name: 'smart-pen-shapes-off', render: () => smartPen([smartPenCopy['module.shapes'], `${smartPenShapesCopy['shape.circle']}, ${smartPenShapesCopy['value.off']}`], DEVELOPER_OFF, {...DEFAULT_PEN_SETTINGS, shapes: {...DEFAULT_PEN_SETTINGS.shapes, shapes: {...DEFAULT_PEN_SETTINGS.shapes.shapes, circle: false}}})},
  // One page per gesture, opened from the Gestures section's rows (#715, #738).
  {name: 'smart-pen-gestures-section', render: () => smartPen(smartPenGestureCopy['settings.title'])},
  {name: 'smart-pen-gestures', render: () => smartPen(gestureSection('doubleTap'))},
  {name: 'smart-pen-gestures-triple', render: () => smartPen(gestureSection('tripleTap'))},
  {name: 'smart-pen-gestures-two-finger', render: () => smartPen(gestureSection('twoFingerTap'))},
  {name: 'smart-pen-storage', render: () => smartPen(smartPenCopy['settings.storage'])},
  // Gestures unmet: the reason, its step and the grey tool values; Go to Last Page stays choosable and chosen (#270, #862).
  // Only Gestures on, so its group is on the first page.
  // Before its settings file is read: the module switches with their defaults, grey (owner D101 A, #528).
  {name: 'smart-pen-loading', render: () => settingsAt(<SmartPenSettings measureStorage={PEN_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} close={() => {}} load={() => new Promise(() => {})} save={async () => {}} apply={async () => {}} checkGestures={async () => ({kind: 'met'})} />)},
  {name: 'smart-pen-gestures-unmet', render: () => settingsAt(<SmartPenSettings measureStorage={PEN_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} close={() => {}} load={async () => ({...DEFAULT_PEN_SETTINGS, modules: {text: false, shapes: false, gestures: true, table: false}, gestures: {...DEFAULT_PEN_SETTINGS.gestures, threeFingerTap: 'lastPage'}})} save={async () => {}} apply={async () => {}} checkGestures={async () => ({kind: 'unmet', missing: [{kind: 'service', app: 'Handwriting Language', readyFile: '/shared/ready'}]})} />, gestureSection('threeFingerTap'))},
  {name: 'smart-pen-error', render: () => mount(<ErrorView problem={{what: smartPenTextCopy['toast.undoFailed'], reason: smartPenTextCopy['error.again']}} onClose={noop} />)},
  {name: 'lasso-actions-settings', render: () => lassoActions()},
  // Modify Files refused: Image Editing, which is on, says so as its status line (#866).
  {name: 'lasso-actions-settings-needs', render: () => lassoActions(undefined, myLanguagesDeps(), DEVELOPER_OFF, permission => !permission.endsWith('FILE:WRITE'))},
  // One render per section of the two panes (#705).
  {name: 'lasso-actions-lookup', render: () => lassoActions(lassoActionsCopy['module.lookup'])},
  {name: 'lasso-actions-translate', render: () => lassoActions([lassoActionsCopy['module.lookup'], lassoActionsCopy['settings.translate']])},
  // My Languages lists two languages of one pair, then one language: only that pair's directions, then none, each with its note (#726).
  {name: 'lasso-actions-translate-listed', render: () => lassoActions([lassoActionsCopy['module.lookup'], lassoActionsCopy['settings.translate']], myLanguagesDeps(false, [languageTag(LANGUAGES[0]), languageTag(LANGUAGES[1])]))},
  {name: 'lasso-actions-translate-none', render: () => lassoActions([lassoActionsCopy['module.lookup'], lassoActionsCopy['settings.translate']], myLanguagesDeps(false, [languageTag(LANGUAGES[0])]))},
  {name: 'lasso-actions-images', render: () => lassoActions([lassoActionsCopy['module.lookup'], lassoActionsCopy['settings.sources']])},
  // The longest failure title: the band leaves the plugin's name out, so no word is cut (#879).
  {name: 'lasso-actions-heading-error', render: () => mount(<ErrorView problem={{what: lassoActionsCopy['heading.notMoved']}} onClose={noop} />)},
  {name: 'lasso-actions-headings', render: () => lassoActions(lassoActionsCopy['module.headings'])},
  // The Image Editing module's sections, one per editor tab, then the history pill's (#672, #717).
  {name: 'lasso-actions-image-editing', render: () => lassoActions(lassoActionsCopy['module.imageEditing'])},
  {name: 'lasso-actions-image-adjust', render: () => lassoActions([lassoActionsCopy['module.imageEditing'], imageEditingCopy['settings.adjust']])},
  {name: 'lasso-actions-image-crop', render: () => lassoActions([lassoActionsCopy['module.imageEditing'], imageEditingCopy['settings.crop']])},
  {name: 'lasso-actions-image-cut', render: () => lassoActions([lassoActionsCopy['module.imageEditing'], imageEditingCopy['settings.cut']])},
  {name: 'lasso-actions-image-style', render: () => lassoActions([lassoActionsCopy['module.imageEditing'], imageEditingCopy['settings.style']])},
  {name: 'lasso-actions-image-history', render: () => lassoActions([lassoActionsCopy['module.imageEditing'], imageEditingCopy['settings.history']])},
  {name: 'lasso-actions-storage', render: () => lassoActions(lassoActionsCopy['settings.storage'])},
  // The places open as pages of their own (#715, #738).
  {name: 'lasso-actions-storage-freed', render: () => lassoActions([lassoActionsCopy['settings.storage'], STORAGE_FREED_PLACES])},
  {name: 'lasso-actions-storage-kept', render: () => lassoActions([lassoActionsCopy['settings.storage'], STORAGE_KEPT_PLACES])},
  {name: 'lasso-actions-packs', render: () => lassoActions(lassoActionsCopy['settings.packs'])},
  {name: 'lasso-actions-my-languages', render: () => lassoActions(MY_LANGUAGES_TEXT)},
  {name: 'lasso-actions-add-language', render: () => lassoActions([MY_LANGUAGES_TEXT, ADD_LANGUAGE_TEXT])},
  {name: 'lasso-actions-my-languages-needs', render: () => lassoActions(MY_LANGUAGES_TEXT, myLanguagesDeps(true))},
  {name: 'lasso-actions-choose', render: () => lassoChoose(CHOOSE_LIST, 'apple')},
  {name: 'lasso-actions-choose-stickers', render: lassoChooseStickers},
  {name: 'lasso-actions-choose-empty', render: () => lassoChoose(CHOOSE_EMPTY, 'green apple')},
  {name: 'lasso-actions-heading-menu', render: () => lassoHeadings(true)},
  {name: 'lasso-actions-heading-menu-text', render: () => lassoHeadings(false)},
  // The panel takes the half away from the lasso; strokes that differ open with no cell chosen (#877).
  {name: 'lasso-actions-restyle', render: () => lassoRestyle('bottom', true), docked: 'the panel leaves the lassoed drawing above it in view'},
  {name: 'lasso-actions-restyle-top-mixed', render: () => lassoRestyle('top', false)},
  {name: 'ink-tools-probe', render: () => mount(<PluginDiagnostics close={noop} run={async () => ({lines: [], status: 'done'})} />)},
  {name: 'ink-tools-probe-done', render: () => diagnostics({lines: PROBE_LINES, status: 'done'}), raw: PROBE_LINES},
  {name: 'ink-tools-probe-needs', render: () => diagnostics({lines: [], status: 'needs', need: diagnosticsCopy['needs.native']}), raw: [diagnosticsCopy['needs.native'].command]},
  {name: 'ink-tools-probe-failed', render: () => diagnostics({lines: [], status: 'failed', reason: 'digest query DENIED SecurityException'})},
  {name: 'account-sync-owner', render: () => accountSync(OWNER, OWNER_RUNS, OWNER_SIGN_INS)},
  // One render per section of the two panes (#705).
  // A pass that changed lists names them apart from the task counts (#857).
  {name: 'account-sync-lists-changed', render: () => accountSync(OWNER, {...OWNER_RUNS, todo: {...OWNER_RUNS.todo, counts: {added: 2, changed: 0, removed: 0}, lists: [{change: 'renamed' as const, name: 'Work'}, {change: 'removed' as const, name: 'Travel', tasks: 4}]}}, OWNER_SIGN_INS)},
  {name: 'account-sync-owner-calendar', render: () => accountSync(OWNER, OWNER_RUNS, OWNER_SIGN_INS, SYNC, accountSyncCopy['module.calendar'])},
  // The new-event calendar and the ICS feeds open as pages of Calendar (#715).
  {name: 'account-sync-owner-calendar-choice', render: () => accountSync(OWNER, OWNER_CALENDARS, OWNER_SIGN_INS, SYNC, [accountSyncCopy['module.calendar'], accountSyncCopy['defaultCalendar.title']])},
  {name: 'account-sync-owner-digest', render: () => accountSync(OWNER, OWNER_RUNS, OWNER_SIGN_INS, SYNC, accountSyncCopy['module.digest'])},
  // Digest on with Telegram not connected: its one row offers «Connect…» (#42).
  {name: 'account-sync-digest-not-connected', render: () => accountSync(accountSyncModule(accountSyncDefaults(), 'digest', true), {}, {telegram: {state: 'signedOut'}}, SYNC, accountSyncCopy['module.digest'])},
  {name: 'account-sync-owner-storage', render: () => accountSync(OWNER, OWNER_RUNS, OWNER_SIGN_INS, SYNC, accountSyncCopy['settings.storage'])},
  {name: 'account-sync-settings', render: () => accountSync(accountSyncDefaults())},
  /** A pass sending tablet edits, with its step, count and bar, and the error the pass before left (#675). */
  {name: 'account-sync-removing', render: () => accountSync(TODO_OFF, OWNER_RUNS, OWNER_SIGN_INS, {running: true, removal: 'running', onSyncNow: noop}, undefined, DEFAULT_TITLE_MARKS, accountSyncLines(TODO_OFF, {progress: accountSyncProgress(REMOVING, {state: 'running', module: 'todo'})}))},
  {name: 'account-sync-removal-waiting', render: () => accountSync(TODO_OFF, OWNER_RUNS, OWNER_SIGN_INS, {running: true, onSyncNow: noop}, accountSyncCopy['module.calendar'], DEFAULT_TITLE_MARKS, accountSyncLines(TODO_OFF, {progress: accountSyncProgress(SENDING, {state: 'waiting', module: 'todo'}), removal: {state: 'waiting', module: 'todo'}}))},
  {name: 'account-sync-syncing', render: () => accountSync(OWNER, OWNER_RUNS, OWNER_SIGN_INS, {running: true, onSyncNow: noop}, accountSyncCopy['module.calendar'], DEFAULT_TITLE_MARKS, accountSyncLines(OWNER, {progress: accountSyncProgress(SENDING), lastError: {module: 'todo', line: accountSyncLastError({at: OWNER_AT, module: 'todo', place: {module: 'todo', action: 'read', provider: 'todoist'}}, OWNER_AT)}}))},
  // A pass that did not start blocks every module that is on: each row says why (#774).
  {name: 'account-sync-not-started', render: () => accountSync(OWNER, OWNER_RUNS, OWNER_SIGN_INS, SYNC, undefined, DEFAULT_TITLE_MARKS, accountSyncLines(OWNER, {blocking: [accountSyncFormat('sync.problem', {reason: 'no internet connection'})]}))},
  {name: 'account-sync-last-error', render: () => accountSync(OWNER, {...OWNER_RUNS, todo: {...OWNER_RUNS.todo, errors: ['Todoist did not take 2 tasks']}}, OWNER_SIGN_INS, SYNC, undefined, DEFAULT_TITLE_MARKS, accountSyncLines(OWNER, {lastError: {module: 'todo', line: accountSyncLastError({at: OWNER_AT, module: 'todo', place: {module: 'todo', action: 'send', provider: 'todoist'}}, OWNER_AT)}}))},
  {name: 'account-sync-signed-in', render: () => accountSync(SIGNED_IN, {}, {todoist: {state: 'signedIn', account: 'tester@example.com'}})},
  // An ended sign-in (#933): «Sign-in ended» and one Connect Again, and the line names the cause, with no Sync Now.
  {name: 'account-sync-sign-in-ended', render: () => accountSync(SIGNED_IN, {}, {todoist: {state: 'ended'}}, SYNC, undefined, DEFAULT_TITLE_MARKS, accountSyncLines(SIGNED_IN, {lastError: {module: 'todo', line: accountSyncLastError({at: OWNER_AT, module: 'todo', place: {module: 'todo', action: 'read', provider: 'todoist'}, reason: 'signedOut'}, OWNER_AT)}}))},
  {name: 'account-sync-sign-in-ended-calendar', render: () => accountSync(ENDED_CALENDAR, {}, {google: {state: 'ended'}, icloud: {state: 'signedIn', account: 'tester@example.org'}}, SYNC, accountSyncCopy['module.calendar'], DEFAULT_TITLE_MARKS, accountSyncLines(ENDED_CALENDAR, {lastError: {module: 'calendar', line: accountSyncLastError({at: OWNER_AT, module: 'calendar', place: {module: 'calendar', action: 'read', provider: 'google'}, reason: 'signedOut'}, OWNER_AT)}}))},
  // A pasted Todoist token's note under its row, shown only to the person who pasted one (#933).
  {name: 'account-sync-signed-in-pasted', render: () => accountSync(SIGNED_IN, {}, {todoist: {state: 'signedIn', account: 'tester@example.com', pasted: true}})},
  // Log Out's question, asked in the row when the host dialog fails; the question takes the row's
  // subtitle there, so the pasted token's note shows only above the host dialog (#933).
  {name: 'account-sync-sign-out-question', render: async () => { const tree = await settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com', pasted: true}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} ask={async () => ({ok: false as const, code: 0, message: 'no dialog'})} />, accountSyncCopy['module.todo']); await pressIn(tree, 'Log out of Todoist'); return tree; }},
  // To-Do on with Todoist not connected: its one row offers «Connect…», with no «Not connected» value (#779).
  {name: 'account-sync-todo-not-connected', render: () => accountSync(SIGNED_IN, {}, {todoist: {state: 'signedOut'}})},
  // Log Out whose revoke Todoist refused: the To-Do row says where to end the access (#770, #789, #774).
  {name: 'account-sync-signed-out-not-revoked', render: () => accountSync(SIGNED_IN, {}, {todoist: {state: 'signedOut'}}, SYNC, undefined, DEFAULT_TITLE_MARKS, accountSyncLines(SIGNED_IN, {moduleLines: [{module: 'todo', line: accountSyncFormat('signOut.notRevoked', {provider: 'Todoist'})}]}))},
  // The same for Google, whose access ends at its own connections page (#788).
  {name: 'account-sync-signed-out-not-revoked-google', render: () => accountSync(accountSyncModule(accountSyncDefaults(), 'calendar', true), {}, {google: {state: 'signedOut'}, icloud: {state: 'signedOut'}}, SYNC, accountSyncCopy['module.calendar'], DEFAULT_TITLE_MARKS, accountSyncLines(accountSyncModule(accountSyncDefaults(), 'calendar', true), {moduleLines: [{module: 'calendar', line: accountSyncCopy['signOut.notRevoked.google']}]}))},
  /** To-Do on without Ink Tools Helper: its row on the To-Do page reads «Install…» (#771, #778). */
  // Ink Tools Helper not ready (#771, #778): missing says install, off says turn on.
  {name: 'account-sync-needs-helper', render: () => settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com'}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} needs={helperNeeds('install')} />)},
  {name: 'account-sync-helper-off', render: () => settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com'}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} needs={helperNeeds('turnOn')} />)},
  // Its button shows the steps under the row (#778); ready reads «Installed» with no action.
  {name: 'account-sync-helper-steps', render: async () => { const tree = await settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com'}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} needs={helperNeeds('install')} />, accountSyncCopy['module.todo']); await pressIn(tree, `Install ${accountSyncCopy['helper.title']}`); return tree; }},
  {name: 'account-sync-helper-off-steps', render: async () => { const tree = await settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com'}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} needs={helperNeeds('turnOn')} />, accountSyncCopy['module.todo']); await pressIn(tree, `Turn On ${accountSyncCopy['helper.title']}`); return tree; }},
  {name: 'account-sync-helper-ready', render: () => settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com'}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} needs={helperNeeds('ready')} />)},
  // A known need that fails, the internet, as the To-Do status line (#778).
  {name: 'account-sync-offline', render: () => settingsAt(<AccountSyncScreen settings={SIGNED_IN} runs={{}} signIns={{todoist: {state: 'signedIn', account: 'tester@example.com'}}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} needs={{todo: [{id: 'internet', kind: 'known', state: {status: 'missing', problem: {what: NEEDS_COPY.noInternet}}}]}} />)},
  {name: 'account-sync-signed-in-long', render: () => accountSync(OWNER, {}, {todoist: {state: 'signedIn', account: accountName(`Sample Tester With A Very Long Given Name (${'sample.tester.with.a.long.address'.repeat(2)}@example.com)`)}, google: {state: 'signedIn'}, icloud: {state: 'signedIn', account: 'tester@example.org'}})},
  {name: 'account-sync-connect', render: () => accountSync(accountSyncModule(accountSyncDefaults(), 'calendar', true), {}, {google: {state: 'signedOut'}, icloud: {state: 'signedOut'}}, SYNC, accountSyncCopy['module.calendar'])},
  {name: 'account-sync-ics-feeds', render: () => accountSync(ICS_FEEDS, {}, {}, SYNC, [accountSyncCopy['module.calendar'], accountSyncCopy['ics.caption']])},
  // Many feeds and the keyboard open: «Add Feed» stays above it (#567).
  {name: 'account-sync-ics-feeds-keyboard', keyboardFor: accountSyncCopy['ics.add'], render: () => accountSync(ICS_FEEDS_MANY, {}, {}, SYNC, [accountSyncCopy['module.calendar'], accountSyncCopy['ics.caption']])},
  {name: 'account-sync-loading', render: () => settingsAt(<AccountSyncSettings state={{kind: 'loading'}} sections={() => accountSyncSections({settings: accountSyncDefaults(), onChange: noop, loading: true})} onClose={noop} />)},
  {name: 'account-sync-error', render: () => mount(<AccountSyncSettings state={{kind: 'error', reason: 'The plugin folder did not answer.', onRetry: noop}} onClose={noop} />)},
  {name: 'account-sync-needs-connect', render: () => mount(<Needs problem={accountSyncConnect({id: 'google', name: 'Google', signIn: {state: 'signedOut'}, onSignOut: noop})} onClose={noop} />)},
  {name: 'account-sync-needs-connect-telegram', render: () => mount(<Needs problem={accountSyncConnect({id: 'telegram', name: 'Telegram', signIn: {state: 'signedOut'}, onSignOut: noop})} onClose={noop} />)},
  {name: 'account-sync-titles', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, TITLES)},
  // Each mark opens its own page (#779, owner D190 A); Priority shows its three levels.
  {name: 'account-sync-titles-priority', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.priority']))},
  // A level's row opens its grid in a popup by the row (owner D195 A): the top, middle and bottom rows.
  {name: 'account-sync-titles-priority-popup', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.priority'], accountSyncCopy['titles.field.p1']))},
  {name: 'account-sync-titles-priority-popup-medium', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.priority'], accountSyncCopy['titles.field.p2']))},
  {name: 'account-sync-titles-priority-popup-low', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.priority'], accountSyncCopy['titles.field.p3']))},
  {name: 'account-sync-titles-comments', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.comments']))},
  {name: 'account-sync-titles-subtasks', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.parent']))},
  {name: 'account-sync-titles-separator', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.parent'], accountSyncCopy['titles.field.separator']))},
  {name: 'account-sync-titles-length', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.parent'], accountSyncCopy['titles.field.parentLength']))},
  {name: 'account-sync-titles-time', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.time']), {...DEFAULT_TITLE_MARKS, time: {show: true, format: '24h'}})},
  // Every mark on, the time in 12 hours, and a repeat mark the keyboard types, so its warning shows (#681).
  {name: 'account-sync-titles-all', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.repeat']), {...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '~'}, time: {show: true, format: '12h'}, labels: {show: true, text: '#'}})},
  // A saved set with two marks the same: the page names the fields, and the clashing choices are off (#681).
  {name: 'account-sync-titles-refused', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, titleMark(accountSyncCopy['titles.comments']), {...DEFAULT_TITLE_MARKS, comments: {...DEFAULT_TITLE_MARKS.comments, text: '🔁'}})},
  // The automatic sync's two intervals, pages of the To-Do section (#764).
  {name: 'account-sync-interval-background', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, [accountSyncCopy['module.todo'], accountSyncCopy['interval.background']])},
  {name: 'account-sync-interval-open', render: () => accountSync(SIGNED_IN, {}, {}, SYNC, [accountSyncCopy['module.todo'], accountSyncCopy['interval.open']])},
  // Connect from the phone (#714, #770, #788, #791): the sign-in code open, the token route, and no Wi-Fi.
  {name: 'account-sync-connect-phone', render: () => mount(<AccountSyncConnectSteps provider={{id: 'todoist', name: 'Todoist', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect: async () => {}}} form={ACCOUNT_SYNC_TODOIST_FORM} ports={handoverPorts(true)} onClose={noop} />)},
  {name: 'account-sync-connect-phone-token', render: async () => { const tree = await mount(<AccountSyncConnectSteps provider={{id: 'todoist', name: 'Todoist', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect: async () => {}}} form={ACCOUNT_SYNC_TODOIST_FORM} ports={handoverPorts(true)} onClose={noop} />); await pressIn(tree, accountSyncCopy['handover.useToken']); return tree; }},
  {name: 'account-sync-connect-phone-no-wifi', render: () => mount(<AccountSyncConnectSteps provider={{id: 'todoist', name: 'Todoist', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect: async () => {}}} form={ACCOUNT_SYNC_TODOIST_FORM} ports={handoverPorts(false)} onClose={noop} />)},
  {name: 'account-sync-connect-phone-google', render: () => mount(<AccountSyncConnectSteps provider={{id: 'google', name: 'Google', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect: async () => {}}} form={ACCOUNT_SYNC_GOOGLE_FORM} ports={handoverPorts(true)} onClose={noop} />)},
  {name: 'account-sync-connect-phone-google-unavailable', render: () => mount(<AccountSyncConnectSteps provider={{id: 'google', name: 'Google', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect: async () => {}}} form={ACCOUNT_SYNC_GOOGLE_FORM} ports={handoverPorts(true)} available={false} onClose={noop} />)},
  {name: 'account-sync-connect-phone-sent', render: () => connectAfterToken(async () => {})},
  {name: 'account-sync-connect-phone-write-failed', render: () => connectAfterToken(async () => { throw new Error('the todoist sign-in was not saved: disk full'); })},
  {name: 'account-sync-connect-form', render: () => mount(<AccountSyncConnectForm provider={{id: 'icloud', name: 'iCloud', signIn: {state: 'signedOut'}, onSignOut: noop, onConnect: async () => {}}} form={ACCOUNT_SYNC_ICLOUD_FORM} onClose={noop} />)},
  {name: 'ui-kit-loading', render: () => mount(<LoadingView title="Account Sync" onClose={() => {}} />)},
  {name: 'ui-kit-working', render: () => mount(<WorkingStrip working={WORKING} />), notFullView: 'the «Loading…» box sits over the note, as the native loading box does'},
  {name: 'ui-kit-controls', render: () => mount(<ControlsSheet />)},
  {name: 'ui-kit-control-rows', render: () => mount(<ControlRowsSheet />)},
  ...SHEET_SCREENS,
  {name: 'image-editing-editor', render: () => imageEditor()},
  {name: 'image-editing-adjust', render: () => imageEditor(IMAGE_EDITED)},
  {name: 'image-editing-crop-rotate', render: () => imageEditor({...IMAGE_EDITED, tab: 'crop'})},
  {name: 'image-editing-cut-out', render: () => imageEditor({...IMAGE_EDITED, tab: 'cut'})},
  {name: 'image-editing-style', render: () => imageEditor({...IMAGE_EDITED, tab: 'style'})},
  {name: 'image-editing-undone', render: () => imageEditor({steps: {undo: false, redo: true, revert: false}, message: imageEditingCopy['editor.undone'](imageEditingCopy['edit.lighter'])})},
  {name: 'image-editing-working', render: () => imageEditor({...IMAGE_EDITED, busy: 'enhance'})},
  {name: 'image-editing-editor-failed', render: () => imageEditor({phase: 'failed', message: imageEditingCopy['editor.noPreview']} as Partial<ImageEditorState>)},
  {name: 'image-editing-erase', render: () => imageEditor({tab: 'cut', draw: 'erase', message: imageEditingCopy['editor.drawErase']})},
  {name: 'image-editing-erase-stroked', render: () => imageEditor({tab: 'cut', draw: 'erase', marks: [STROKE], strokes: ['/w/101-stroke.png'], message: imageEditingCopy['editor.drawErase']})},
  {name: 'device-link-pick', render: () => mount(<DeviceLinkPick title="Send Page" devices={TRANSFER_DEVICES} onPick={noop} onClose={noop} />)},
  // The saved devices at once, then «Other Devices…», which searches (#670).
  {name: 'device-link-pick-saved', render: () => mount(<DeviceLinkPick title="Send Page" devices={SAVED_DEVICES} onPick={noop} onOthers={noop} onClose={noop} />)},
  // «Other Devices…» found no other device: back on the saved list, with the line (#670).
  {name: 'device-link-pick-no-others', render: () => mount(<DeviceLinkPick title="Send Page" devices={SAVED_DEVICES} onPick={noop} onOthers={noop} noOthers onClose={noop} />)},
  // «Send File…»'s list, after the tablet's picker (#761).
  {name: 'device-link-pick-file', render: () => mount(<DeviceLinkPick title={deviceLinkCopy.sendFile} caption={deviceLinkCopy.sendFileTo('Plan.pdf')} devices={SAVED_DEVICES} onPick={noop} onOthers={noop} onClose={noop} />)},
  {name: 'device-link-pick-searching', render: () => mount(<DeviceLinkPick title="Send Page" devices={[]} searching onPick={noop} onClose={noop} />)},
  {name: 'device-link-selection-text', render: () => mount(<DeviceLinkSelection device={TRANSFER_DEVICES[0]} kind="text" text="Buy milk and bread" onKind={noop} onText={noop} onSend={noop} onCancel={noop} />)},
  {name: 'device-link-selection-image', render: () => mount(<DeviceLinkSelection device={TRANSFER_DEVICES[0]} kind="image" text="" onKind={noop} onText={noop} onSend={noop} onCancel={noop} />)},
  {name: 'device-link-text', render: () => mount(<DeviceLinkText state={{phase: 'ready', text: 'Buy milk and bread', devices: SAVED_DEVICES, saved: true}} onSend={noop} onOthers={noop} onCancel={noop} />)},
  // «Insert PDF Page…»'s page question (#710): a synthetic file name.
  {name: 'device-link-page-number', render: () => mount(<DeviceLinkPageNumber name="Reading list.pdf" count={24} onInsert={noop} onCancel={noop} />)},
  {name: 'device-link-receive', render: () => mount(<DeviceLinkReceive state="ready" address="192.168.1.20" onStop={noop} onClose={noop} />)},
  // A pairing's code stays in the view until the pairing ends or the code is no longer valid (#977).
  {name: 'device-link-receive-no-wifi', render: () => mount(<DeviceLinkReceive state="ready" address={false} onStop={noop} onClose={noop} />)},
  {name: 'device-link-receive-pairing', render: () => mount(<DeviceLinkReceive state="ready" pairing={{phase: 'code', text: deviceLinkCopy.browserCode('042917')}} address="192.168.1.20" onStop={noop} onClose={noop} />)},
  {name: 'device-link-receive-paired', render: () => mount(<DeviceLinkReceive state="ready" pairing={{phase: 'ended', text: deviceLinkCopy.browserPaired}} address="192.168.1.20" onStop={noop} onClose={noop} />)},
  {name: 'device-link-settings', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={SAVED_SETTINGS} devices={TRANSFER_DEVICES} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} />, deviceLinkCopy.devicesSection)},
  // Every other section of its two panes, each one screen (#715, #710).
  {name: 'device-link-settings-receiving', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={SAVED_SETTINGS} devices={TRANSFER_DEVICES} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} />, deviceLinkCopy.receiveSection)},
  // File write refused while «Receive in the Background» is on: its switch says so (#866).
  {name: 'device-link-settings-receiving-needs', render: async () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={{...SAVED_SETTINGS, background: true}} devices={TRANSFER_DEVICES} receiveNeeds={await deviceLinkReceiveNeeds({granted: async permission => !permission.endsWith('FILE:WRITE')})} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} />, deviceLinkCopy.receiveSection)},
  {name: 'device-link-settings-buttons', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={SAVED_SETTINGS} devices={TRANSFER_DEVICES} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} />, deviceLinkCopy.insertHeading)},
  // An insert switch that could not be turned keeps its reason in its row (#861).
  {name: 'device-link-settings-buttons-failed', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={SAVED_SETTINGS} devices={TRANSFER_DEVICES} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} insertProblems={{insertPage: deviceLinkCopy.insertSwitchFailed(deviceLinkCopy.insertPageButton, true)}} onClose={noop} />, deviceLinkCopy.insertHeading)},
  {name: 'device-link-settings-storage', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={SAVED_SETTINGS} devices={TRANSFER_DEVICES} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} ask={async () => ({ok: true, value: false})} />, deviceLinkCopy.storageSection)},
  {name: 'device-link-settings-about', render: () => deviceLink(ABOUT_TEXT)},
  // The Developer Tools in each plugin's Settings, behind About's switch (#766).
  {name: 'device-link-developer-tools', render: () => deviceLink(DEVELOPER_SECTION, DEVELOPER_ON)},
  {name: 'lasso-actions-settings-about-on', render: () => lassoActions(ABOUT_TEXT, myLanguagesDeps(), DEVELOPER_ON)},
  {name: 'lasso-actions-developer-tools', render: () => lassoActions(DEVELOPER_SECTION, myLanguagesDeps(), DEVELOPER_ON)},
  {name: 'smart-pen-developer-tools', render: () => smartPen(DEVELOPER_SECTION, DEVELOPER_ON)},
  {name: 'smart-pen-developer-logs', render: () => smartPen(DEVELOPER_LOGS, DEVELOPER_ON)},
  {name: 'account-sync-developer-tools', render: () => settingsAt(<AccountSyncScreen settings={accountSyncDefaults()} runs={{}} signIns={{}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} developer={DEVELOPER_ON} />, DEVELOPER_SECTION)},
  // Test Mode on (#768): its page, opened from the Developer Tools, with the last pass, and the banner over another page.
  {name: 'account-sync-verify-sync', render: async () => { const tree = await settingsAt(<AccountSyncScreen settings={accountSyncDefaults()} runs={{}} signIns={{}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} developer={DEVELOPER_ON} />, DEVELOPER_SECTION); await pressIn(tree, accountSyncCopy['verify.title']); return tree; }},
  {name: 'account-sync-test-mode', render: () => settingsAt(<AccountSyncScreen settings={ACCOUNT_SYNC_TEST_MODE} runs={{}} signIns={{}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} developer={DEVELOPER_ON} lastPass={ACCOUNT_SYNC_TEST_PASS} />, [DEVELOPER_TEXT.section, accountSyncCopy['test.mode']])},
  {name: 'account-sync-test-mode-banner', render: () => settingsAt(<AccountSyncScreen settings={ACCOUNT_SYNC_TEST_MODE} runs={{}} signIns={{}} sync={SYNC} marks={DEFAULT_TITLE_MARKS} developer={DEVELOPER_ON} />, accountSyncCopy['module.todo'])},
  {name: 'puzzles-developer-tools', render: () => puzzles('granted', PUZZLES_GAMES, [puzzlesCopy.settings, DEVELOPER_TEXT.section], PUZZLES_SPACE, DEVELOPER_ON)},
  // A send that found no receiver while the background receive runs (#636): nothing was sent (#638).
  {name: 'device-link-settings-no-device', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={{fingerprint: 'self', pins: {}, last: null, saved: [], background: true, deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: false}} devices={[]} nothingSent onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} />)},
  {name: 'device-link-settings-searching', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={{fingerprint: 'self', pins: {}, last: null, saved: [], background: false, deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: true}} devices={null} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} />, deviceLinkCopy.devicesSection)},
  // The settings file not read yet: the switch with its default, grey (owner D152 A, #528).
  {name: 'device-link-settings-loading', render: () => settingsAt(<DeviceLinkSettings developer={DEVELOPER_OFF} settings={null} devices={null} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} measureStorage={LINK_STORAGE} freeStorage={async () => ({ok: true, value: {freedBytes: 0}})} />)},
  {name: 'device-link-needs-permission', render: () => mount(<Needs problem={deviceLinkRefused('plugin.permission.FILE:READ')} onClose={noop} />)},
  {name: 'device-link-error', render: () => mount(<ErrorView problem={deviceLinkSendFailed({kind: 'failed', failure: deviceLinkCopy.noImage})} onClose={noop} />)},
  {name: 'lasso-actions-needs-permission', render: () => mount(<Needs problem={lassoActionsPermission([LASSO_FILE_WRITE], noop)} onClose={noop} />)},
  {name: 'image-editing-error', render: () => mount(<ErrorView problem={{what: imageEditingCopy['press.failedTitle']('Enhance'), reason: imageEditingCopy['press.failedReason']}} onClose={noop} />)},
  {name: 'image-editing-crop', render: () => imageEditor({tab: 'crop', draw: 'crop', marks: [STROKE], message: imageEditingCopy['editor.drawCrop']})},
  {name: 'image-editing-opening', render: () => imageEditor({phase: 'opening'})},
  {name: 'image-editing-styles-failed', render: () => mount(<ImageStylesGrid state={{phase: 'failed', reason: 'render', enabled: ['photo']}} onPick={noop} onToggle={noop} onRetry={noop} onClose={noop} />)},
];
