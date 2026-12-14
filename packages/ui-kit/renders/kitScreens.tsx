/**
 * The ui-kit screens of the screen-layout pieces (owner, 2026-11-28): a long list that pages
 * (#548), a long choice list that pages with its radios at the native end (#546), a fixed part
 * under a paged list (#578) and images centred in their frame (#576). Synthetic data only.
 */
import React, {useState} from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {StyleSheet, View} from 'react-native';
import {Button, ChoiceList, Chevron, HistoryPill, StatusLine, OPTION_CARD_ID, OptionCard, OptionGrid, SegmentedTabs, forgetOpenSections, ListRow, MediaFrame, PagedColumn, PagedList, RowGroup, SETTINGS_ID, shared, SplitSettings, StorageGroup, SwitchRow, TitleBar, PopupAction, PopupGrid, ToolPopup, useAnchor, useStorageGroup, useStorageSection} from '@ink-tools/ui-kit';
import {QrCode} from '@ink-tools/ui-kit/QrCode';
import {DEVELOPER_TEXT} from '@ink-tools/ui-kit/controlsCopy';
import {memoryDeveloperTools} from '@ink-tools/ui-kit/developerToolsTest';
import type {ScreenRender} from './screens';
import {EditsForm as ImageEditsForm} from '../../../plugins/image-editing/src/EditsForm';
import {defaultSettings as imageEditingDefaults} from '../../../plugins/image-editing/src/edits';
import {copy as imageEditingCopy} from '../../../plugins/image-editing/src/copy';
import {copy as lassoCopy} from '../../../plugins/lasso-actions/src/copy';
import {copy as deviceLinkCopy} from '../../../plugins/device-link/src/copy';
import type {SettingsSection, StorageShownItem} from '@ink-tools/ui-kit';

async function mount(element: React.ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(element);
  });
  return tree;
}

const noop = () => {};
const SAMPLES = Array.from({length: 23}, (_, i) => `Sample item ${i + 1}`);
const SIZES = Array.from({length: 16}, (_, i) => `${i + 4} x ${i + 4}`);

/** An image of `width` x `height` units: a framed grey block, so its edges read in the render. */
const picture = (width: number, height: number) =>
  `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'><rect width='${width}' height='${height}' fill='white' stroke='black' stroke-width='8'/><rect x='20%' y='20%' width='60%' height='60%' fill='grey'/></svg>`;

function LongList(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample list" onClose={noop} />
      <PagedList caption="Items">
        {SAMPLES.map(item => (
          <ListRow key={item} title={item} subtitle="A sample subtitle" onPress={noop} />
        ))}
      </PagedList>
    </View>
  );
}

function LongChoices(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample choice" onClose={noop} onBack={noop} />
      <ChoiceList
        paged
        title="Size"
        choices={SIZES.map(label => ({value: label, label}))}
        value={SIZES[1]}
        onChange={noop}
        note="A sample note under the list."
      />
      {/* The fixed part: its own room under the list, never over a row (#578). */}
      <View style={shared.buttons}>
        <Button kind="primary" label="Add Page" onPress={noop} />
      </View>
      <RowGroup caption="This page" note="A sample note about this page." />
    </View>
  );
}

function Picture({width, height}: {width: number; height: number}): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample image" onClose={noop} onBack={noop} />
      <RowGroup note="A sample note over the image." />
      <MediaFrame uri={picture(width, height)} width={width} height={height} accessibilityLabel="A sample image" />
    </View>
  );
}

/**
 * Image Editing's Settings (#719): ui-kit's two panes, with `section` open, the first by default;
 * the Developer Tools shown or hidden (#766).
 */
async function imageEditingSettings(section?: string, developerShown = false): Promise<ReactTestRenderer> {
  forgetOpenSections();
  const developer = memoryDeveloperTools({show: developerShown, detailed: false});
  const tree = await mount(<ImageEditsForm settings={imageEditingDefaults} onChange={noop} onClose={noop} measureStorage={IMAGE_STORAGE} freeStorage={FREED} ask={NO} developer={developer} />);
  if (section !== undefined) {
    await act(async () => {
      tree.root.find(node => node.props.accessibilityLabel === section && node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function').props.onPress();
    });
  }
  return tree;
}

/** An editor's title bar (#719): Cancel at the leading edge, Done at the trailing one. */
function CancelDone(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Editor" cancel={{label: 'Cancel', onPress: noop}} action={{label: 'Done', onPress: noop}} />
      <MediaFrame uri={picture(1600, 1200)} width={1600} height={1200} accessibilityLabel="A sample image" />
    </View>
  );
}

/** An editor's segmented tabs (#719): Image Editing's four, the second open, under Cancel and Done. */
function Segmented({long = false}: {long?: boolean}): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Editor" cancel={{label: 'Cancel', onPress: noop}} action={{label: 'Done', onPress: noop}} />
      <MediaFrame uri={picture(1600, 1200)} width={1600} height={1200} accessibilityLabel="A sample image" />
      <SegmentedTabs
        items={[
          {key: 'adjust', label: 'Adjust'},
          {key: 'crop', label: 'Crop & Rotate'},
          {key: 'cut', label: 'Cut Out'},
          {key: 'style', label: 'Style'},
          // Six tabs, one label long: it wraps to two lines and the row grows with it (#719).
          ...(long ? [{key: 'remove', label: 'Remove Background'}, {key: 'sticker', label: 'Make Sticker'}] : []),
        ]}
        openKey="crop"
        onOpen={noop}
      />
    </View>
  );
}

/**
 * The editor's tab row (#719): the segmented tabs and the history pill after one edit, so Revert and
 * Undo act and Redo is off, with the status line saying how to take the edit back; `fresh`, before
 * any edit, so all three are off and the status line keeps its empty room.
 */
function TabRow({fresh = false}: {fresh?: boolean}): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Editor" cancel={{label: 'Cancel', onPress: noop}} action={{label: 'Done', onPress: noop}} />
      <MediaFrame uri={picture(1600, 1200)} width={1600} height={1200} accessibilityLabel="A sample image" />
      <StatusLine text={fresh ? undefined : 'Made lighter. Undo puts it back.'} />
      <View style={shared.row}>
        <View style={styles.fill}>
          <SegmentedTabs
            items={[
              {key: 'adjust', label: 'Adjust'},
              {key: 'crop', label: 'Crop & Rotate'},
              {key: 'cut', label: 'Cut Out'},
              {key: 'style', label: 'Style'},
            ]}
            openKey="adjust"
            onOpen={noop}
          />
        </View>
        <HistoryPill onRevert={noop} onUndo={noop} onRedo={noop} canRevert={!fresh} canUndo={!fresh} canRedo={false} />
      </View>
    </View>
  );
}

/** Image Editing's Adjust and Style options (#719): four cards, then seven, each one size. */
const ADJUST = ['Enhance', 'Lighter', 'Darker', 'Invert Colors'];
const STYLES = ['Photo', 'Line Art', 'Black & White', 'Dither', 'Clean Dither', 'Poster', 'All Styles…'];

function Options(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Editor" cancel={{label: 'Cancel', onPress: noop}} action={{label: 'Done', onPress: noop}} />
      <RowGroup caption="Adjust" />
      <OptionGrid>
        {ADJUST.map(label => (
          <OptionCard key={label} label={label} image={picture(400, 280)} onPress={noop} />
        ))}
      </OptionGrid>
      <RowGroup caption="Style" />
      <OptionGrid>
        {STYLES.map(label => (
          <OptionCard key={label} label={label} image={picture(400, 280)} onPress={noop} />
        ))}
      </OptionGrid>
    </View>
  );
}

/**
 * The option cards with the first one held down (#719), so the render shows its press bar inside the
 * rounded corners: the card's touch starts and is never released.
 */
async function pressedOptions(): Promise<ReactTestRenderer> {
  const tree = await mount(<Options />);
  const [card] = tree.root.findAll(node => node.type === View && node.props.nativeID === OPTION_CARD_ID && typeof node.props.onResponderGrant === 'function');
  const touch = {timestamp: 0, pageX: 0, pageY: 0, locationX: 0, locationY: 0, touches: [], changedTouches: []};
  await act(async () => {
    card.props.onResponderGrant({nativeEvent: touch, persist: noop, currentTarget: {measure: noop}});
    // Past the press-in delay, so the pressed state is drawn.
    await new Promise(resolve => setTimeout(resolve, 200));
  });
  return tree;
}

/**
 * Crop's pen mode (#719): the tabs off with Crop & Rotate open, Revert off while Undo acts on the
 * pen's strokes, Crop's card black and the other cards off, and the hint in the status line.
 */
const CROP_ROTATE = ['Crop', 'Trim Margins', 'Rotate 90°', 'Flip ↔', 'Flip ↕', 'Scan Page'];

function PenMode(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Editor" cancel={{label: 'Cancel', onPress: noop}} action={{label: 'Apply', onPress: noop}} />
      <MediaFrame uri={picture(1600, 1200)} width={1600} height={1200} accessibilityLabel="A sample image" />
      <StatusLine text="Draw a rectangle with the pen, then press Apply to crop." />
      <View style={shared.row}>
        <View style={styles.fill}>
          <SegmentedTabs
            items={[
              {key: 'adjust', label: 'Adjust'},
              {key: 'crop', label: 'Crop & Rotate'},
              {key: 'cut', label: 'Cut Out'},
              {key: 'style', label: 'Style'},
            ]}
            openKey="crop"
            onOpen={noop}
            disabled
          />
        </View>
        <HistoryPill onRevert={noop} onUndo={noop} onRedo={noop} canRevert={false} canUndo canRedo={false} />
      </View>
      <OptionGrid>
        {CROP_ROTATE.map(label => (
          <OptionCard key={label} label={label} image={picture(400, 280)} onPress={noop} active={label === 'Crop'} disabled={label !== 'Crop'} />
        ))}
      </OptionGrid>
    </View>
  );
}

/** The Storage group alone (#645): a read place, an unread one, and the Free row. */
function Storage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Tool" onClose={noop} />
      <StorageGroup
        tool="Sample Tool"
        measure={async () => ({
          items: [
            {label: 'Settings', rebuildable: false, bytes: 2 * 1024},
            {label: 'Downloads', rebuildable: true, bytes: 12.4 * 1024 * 1024},
            {label: 'Thumbnails', rebuildable: true, failure: 'IO: denied'},
          ],
        })}
        free={async () => ({ok: true, value: {freedBytes: 0}})}
        ask={async () => ({ok: true, value: false})}
        log={noop}
      />
    </View>
  );
}

/**
 * Sample Settings of four sections (#668): each fits one screen, as every Settings page must, but the
 * list the person grows, which may page (#715). Synthetic data only.
 */
const SPLIT_SECTIONS: SettingsSection[] = [
  {
    key: 'general',
    label: 'General',
    icon: 'general',
    content: (
      <RowGroup caption="Modules">
        <SwitchRow title="Sample module" subtitle="A sample subtitle" value onChange={noop} />
        <SwitchRow title="Another module" value={false} onChange={noop} />
      </RowGroup>
    ),
  },
  {
    key: 'choices',
    label: 'Sample choices',
    icon: 'adjust',
    content: (
      <>
        <ChoiceList title="Size" choices={SIZES.slice(0, 4).map(label => ({value: label, label}))} value={SIZES[1]} onChange={noop} />
        <RowGroup caption="Items">
          {SAMPLES.slice(0, 3).map(item => (
            <SwitchRow key={item} title={item} value={false} onChange={noop} />
          ))}
        </RowGroup>
      </>
    ),
  },
  {
    key: 'list',
    label: 'Sample list',
    icon: 'titles',
    grows: true,
    content: (
      <RowGroup>
        {SAMPLES.slice(0, 12).map(item => (
          <SwitchRow key={item} title={item} value={false} onChange={noop} />
        ))}
      </RowGroup>
    ),
  },
  {key: 'about', label: 'About', icon: 'about', content: <RowGroup note="A sample note about this tool." />},
];

/**
 * The two-pane Settings (#668): two panes on the Manta and the Manta turned, the list of sections on
 * the Nomad; `opens` presses a section first, so a narrow window shows that section's page.
 */
async function splitSettings(opens?: string): Promise<ReactTestRenderer> {
  forgetOpenSections();
  const tree = await mount(<SplitSettings title="Sample Tool" sections={SPLIT_SECTIONS} onClose={noop} />);
  if (opens) {
    await act(async () => {
      tree.root.find(node => node.props.accessibilityLabel === opens && typeof node.props.onPress === 'function').props.onPress();
    });
  }
  return tree;
}

/** The sample marks of the popup's grid: twelve, three rows of four (#777). */
const POPUP_MARKS = ['!!!', '!!', '!', '↻', '✎', '@', '#', '★', '☆', '✓', '→', '§'];
/** The sample page's rows, each opening the popup: the renders open a top, a middle and a bottom one (#777). */
const POPUP_ROWS = ['High Priority', 'Medium Priority', 'Low Priority', 'Repeats', 'Comments', 'Attachments', 'Labels', 'Due Date', 'Subtasks'];

/** A row that opens the sample popup, anchored to it (#777). */
function PopupRow({title, open, onOpen, onClose}: {title: string; open: boolean; onOpen: () => void; onClose: () => void}): React.JSX.Element {
  const anchor = useAnchor();
  const [mark, setMark] = useState(POPUP_MARKS[3]);
  const [shown, setShown] = useState(true);
  return (
    <View ref={anchor.ref} onLayout={anchor.onLayout} collapsable={false}>
      <ListRow title={title} subtitle={shown ? mark : 'Off'} trailing={<Chevron />} onPress={onOpen} />
      {open && (
        <ToolPopup title={title} anchor={anchor} onClose={onClose}>
          <SwitchRow title="Show Mark" value={shown} onChange={setShown} />
          <PopupGrid
            choices={POPUP_MARKS.map(symbol => ({key: symbol, label: symbol, disabled: symbol === '#' ? 'The mark of Labels' : undefined}))}
            value={mark}
            onChoose={setMark}
          />
          <PopupAction label="Restore Default" onPress={() => setMark(POPUP_MARKS[3])} />
        </ToolPopup>
      )}
    </View>
  );
}

function PopupPage({opens}: {opens: string}): React.JSX.Element {
  const [open, setOpen] = useState<string | null>(opens);
  return (
    <RowGroup>
      {POPUP_ROWS.map(title => (
        <PopupRow key={title} title={title} open={open === title} onOpen={() => setOpen(title)} onClose={() => setOpen(null)} />
      ))}
    </RowGroup>
  );
}

/** Settings with the tool popup open on one of its rows (#777); on the Nomad its section shows first. */
async function toolPopup(opens: string): Promise<ReactTestRenderer> {
  forgetOpenSections();
  return mount(
    <SplitSettings
      title="Sample Tool"
      initial="marks"
      sections={[
        {key: 'marks', label: 'Sample marks', icon: 'marks', content: <PopupPage opens={opens} />},
        {key: 'about', label: 'About', icon: 'about', content: <RowGroup note="A sample note about this tool." />},
      ]}
      onClose={noop}
    />,
  );
}

const FREED = async () => ({ok: true as const, value: {freedBytes: 0}});
const NO = async () => ({ok: true as const, value: false});
const KB = 1024;

/** Image Editing's places with synthetic sizes (#645). */
const IMAGE_ITEMS: StorageShownItem[] = [
  {label: imageEditingCopy['storage.history'], rebuildable: false, bytes: 1.6 * KB * KB},
  {label: imageEditingCopy['storage.styles'], rebuildable: false, bytes: 1 * KB},
  {label: imageEditingCopy['storage.previews'], rebuildable: true, bytes: 640 * KB},
  {label: imageEditingCopy['storage.debug'], rebuildable: true, bytes: 149 * KB},
  {label: imageEditingCopy['storage.packs'], rebuildable: false, bytes: 0},
  {label: imageEditingCopy['storage.shared'], rebuildable: false, bytes: 1 * KB},
];
const IMAGE_STORAGE = async () => ({items: IMAGE_ITEMS});

/** Lasso Actions' places with synthetic sizes (#645). */
const LASSO_ITEMS: StorageShownItem[] = [
  {label: lassoCopy['storage.settings'], rebuildable: false, bytes: 3 * KB},
  {label: lassoCopy['settings.pictures'], rebuildable: true, bytes: 2.4 * KB * KB},
  {label: lassoCopy['storage.downloads'], rebuildable: true, bytes: 0},
  {label: lassoCopy['storage.thumbnails'], rebuildable: true, bytes: 8.7 * KB * KB},
  {label: lassoCopy['storage.searchCache'], rebuildable: true, bytes: 96 * KB},
  {label: lassoCopy['storage.stickers'], rebuildable: false, bytes: 48 * KB},
  {label: lassoCopy['storage.requests'], rebuildable: true, bytes: 1 * KB},
  {label: lassoCopy['storage.packs'], rebuildable: false, bytes: 42 * KB * KB},
  {label: lassoCopy['storage.shared'], rebuildable: false, bytes: 1 * KB},
];
export const LASSO_STORAGE = async () => ({items: LASSO_ITEMS});

/** Device Link's places with synthetic sizes, one not measured (#645). */
const LINK_ITEMS: StorageShownItem[] = [
  {label: deviceLinkCopy.storageSettings, rebuildable: false, bytes: 5 * KB},
  {label: deviceLinkCopy.storageReceived, rebuildable: false, failure: 'IO: denied'},
  {label: deviceLinkCopy.storageEditor, rebuildable: true, bytes: 312 * KB},
  {label: deviceLinkCopy.storagePacks, rebuildable: false, bytes: 42 * KB * KB},
  {label: deviceLinkCopy.storageShared, rebuildable: false, bytes: 1 * KB},
];
export const LINK_STORAGE = async () => ({items: LINK_ITEMS});

/**
 * One plugin's Storage group alone, in the paged column its Settings put it in, so its rows split
 * over pages on a short window as they do there (#645); `measuring` holds it in its «Measuring…»
 * state, each place's row kept.
 */
function PluginStorage({tool, items, measuring = false, removed}: {tool: string; items: StorageShownItem[]; measuring?: boolean; removed?: string}): React.JSX.Element {
  const storage = useStorageGroup({
    tool,
    measure: measuring ? () => new Promise(noop) : async () => ({items}),
    free: FREED,
    ask: NO,
    places: items.map(({label, rebuildable}) => ({label, rebuildable})),
    removed,
    log: noop,
  });
  // A plugin's Storage section, so the renders hold it to one screen as Settings (#715).
  return (
    <View nativeID={SETTINGS_ID} style={shared.screen}>
      <TitleBar title={tool} onClose={noop} />
      <PagedColumn>{storage}</PagedColumn>
    </View>
  );
}

/**
 * Lasso Actions' Storage section, whose places open as their own page (#715, #738): the section
 * page, with the total, the notes and the Free row.
 */
function SectionStorage({tool, items, measuring = false, removed}: {tool: string; items: StorageShownItem[]; measuring?: boolean; removed?: string}): React.JSX.Element {
  const storage = useStorageSection({
    tool,
    measure: measuring ? () => new Promise(noop) : async () => ({items}),
    free: FREED,
    ask: NO,
    places: items.map(({label, rebuildable}) => ({label, rebuildable})),
    removed,
    log: noop,
  });
  return <SplitSettings title={tool} sections={[{key: 'storage', label: lassoCopy['settings.storage'], icon: 'storage', ...storage}]} onClose={noop} />;
}

/**
 * A QR code under a title bar (#714): the one-time address of a page the tablet serves, the code a
 * phone scans and the address as text under it; `long`, an address twice as long, so a larger code
 * still fits each window.
 */
function QrScreen({long = false}: {long?: boolean}): React.JSX.Element {
  const path = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
  return (
    <View style={shared.screen}>
      <TitleBar title="Sample Handover" cancel={{label: 'Cancel', onPress: noop}} />
      <StatusLine text="Scan the code with your phone, or type the address in its browser." />
      <QrCode value={`http://192.0.2.23:53318/${long ? path + path : path}`} />
    </View>
  );
}

export const KIT_SCREENS: ScreenRender[] = [
  {name: 'ui-kit-storage', render: () => mount(<Storage />)},
  {name: 'lasso-actions-storage-sizes', render: () => mount(<SectionStorage tool={lassoCopy.title} items={LASSO_ITEMS} removed={lassoCopy['storage.removed']} />)},
  {name: 'lasso-actions-storage-measuring', render: () => mount(<SectionStorage tool={lassoCopy.title} items={LASSO_ITEMS} measuring />)},
  {name: 'image-editing-storage', render: () => mount(<PluginStorage tool={imageEditingCopy.title} items={IMAGE_ITEMS} />)},
  {name: 'device-link-storage', render: () => mount(<PluginStorage tool={deviceLinkCopy.title} items={LINK_ITEMS} />)},
  {name: 'device-link-storage-measuring', render: () => mount(<PluginStorage tool={deviceLinkCopy.title} items={LINK_ITEMS} measuring />)},
  {name: 'image-editing-settings', render: () => imageEditingSettings()},
  {name: 'image-editing-settings-crop', render: () => imageEditingSettings(imageEditingCopy['tab.crop'])},
  {name: 'image-editing-settings-cut', render: () => imageEditingSettings(imageEditingCopy['tab.cut'])},
  {name: 'image-editing-settings-style', render: () => imageEditingSettings(imageEditingCopy['tab.style'])},
  {name: 'image-editing-settings-history', render: () => imageEditingSettings(imageEditingCopy['settings.history'])},
  {name: 'image-editing-developer-tools', render: () => imageEditingSettings(DEVELOPER_TEXT.section, true)},
  {name: 'image-editing-settings-storage', render: () => imageEditingSettings(imageEditingCopy['settings.storage'])},
  {name: 'ui-kit-title-bar-cancel-done', render: () => mount(<CancelDone />)},
  {name: 'ui-kit-segmented-tabs', render: () => mount(<Segmented />)},
  {name: 'ui-kit-segmented-tabs-long', render: () => mount(<Segmented long />)},
  {name: 'ui-kit-tab-row-history', render: () => mount(<TabRow />)},
  {name: 'ui-kit-tab-row-history-off', render: () => mount(<TabRow fresh />)},
  {name: 'ui-kit-option-cards', render: () => mount(<Options />)},
  {name: 'ui-kit-option-cards-pressed', render: pressedOptions},
  {name: 'ui-kit-qr-code', render: () => mount(<QrScreen />)},
  {name: 'ui-kit-qr-code-long', render: () => mount(<QrScreen long />)},
  {name: 'ui-kit-pen-mode', render: () => mount(<PenMode />)},
  {name: 'ui-kit-paged-list', render: () => mount(<LongList />)},
  {name: 'ui-kit-paged-choices', render: () => mount(<LongChoices />)},
  {name: 'ui-kit-media-wide', render: () => mount(<Picture width={1600} height={600} />)},
  {name: 'ui-kit-split-settings', render: () => splitSettings()},
  {name: 'ui-kit-split-settings-open', render: () => splitSettings('Sample choices')},
  // A section that grows pages, the one Settings page allowed to (#715).
  {name: 'ui-kit-split-settings-grows', render: () => splitSettings('Sample list')},
  // A small choice in a popup by its row, at the top, the middle and the bottom of a page (#777).
  {name: 'ui-kit-tool-popup-top', render: () => toolPopup('High Priority')},
  {name: 'ui-kit-tool-popup-middle', render: () => toolPopup('Repeats')},
  {name: 'ui-kit-tool-popup-bottom', render: () => toolPopup('Subtasks')},
  {name: 'ui-kit-media-tall', render: () => mount(<Picture width={1920} height={2560} />)},
];

const styles = StyleSheet.create({fill: {flex: 1}});
