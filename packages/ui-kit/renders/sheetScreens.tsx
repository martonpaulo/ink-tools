/**
 * The component sheet (#287): every component of the set in its states (normal, pressed or
 * selected, disabled), each under its name, with its native counterpart under it as
 * `native-catalog.md` records it: the native screen, element and measured sizes. The native side is
 * the catalog's record in words, never a vendor picture or a copy drawn from our own tokens, which
 * would compare our numbers with themselves; the tablet's screencap beside each page is the owner's
 * approval round. Each family is one page, so a page fits the Manta turned; each page's title bar is
 * one of the bar's forms, and a `-pressed` page holds every target of the page pressed. The renders
 * write each page at the small, default and large sizes (`RENDER_EVIDENCE`). Synthetic data only.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {
  ActionRow,
  Button,
  CheckMark,
  ChoiceList,
  Chevron,
  CodeBlock,
  Divider,
  EmptyState,
  IconButton,
  ListRow,
  metrics,
  NavIcon,
  NavList,
  Notice,
  OptionCard,
  OptionGrid,
  Pager,
  ProgressBar,
  RowGroup,
  SearchField,
  SegmentedTabs,
  shared,
  StatusLine,
  SwitchRow,
  TextField,
  TitleBar,
} from '@ink-tools/ui-kit';
import {GlyphButton} from '../src/GlyphButton';
import type {ScreenRender} from './screens';

const noop = () => {};

async function mount(element: React.ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(element);
  });
  return tree;
}

/**
 * One component of the set: its name as the caption, ours in its states as the rows, and the
 * native counterpart from `native-catalog.md` as the note under them.
 */
function Entry({name, native, children}: {name: string; native: string; children?: React.ReactNode}): React.JSX.Element {
  return (
    <RowGroup caption={name} note={`Native: ${native}`}>
      {children}
    </RowGroup>
  );
}

/** One state of a boxed control in its own padded room, so its box never touches the group's lines. */
function Sample({children}: {children: React.ReactNode}): React.JSX.Element {
  return <View style={styles.sample}>{children}</View>;
}

/** The command the code block shows, which the renders find in it (#405). */
const COMMAND = ['inkctl status --json'];

/** The segmented choice's sample tabs. */
const TABS = [
  {key: 'one', label: 'Adjust'},
  {key: 'two', label: 'Crop'},
  {key: 'three', label: 'Style'},
];

/** A sample picture for the image tiles: a framed gray block. */
const PICTURE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='280'><rect width='400' height='280' fill='white' stroke='black' stroke-width='8'/><rect x='20%' y='20%' width='60%' height='60%' fill='grey'/></svg>";

/** Buttons: the one bordered button in each kind and state, the glyph and icon buttons. Bar: × alone. */
function ButtonsPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Buttons" onClose={noop} />
      <Entry
        name="Button"
        native="the bordered button (Settings): 2 px ink outline, label sp_px_30, an ink bar along its bottom while pressed; disabled, a gray outline and label. «Scan» (Wi-Fi), the small filled one, 193 x 79 px. «Uninstall» (a plugin's page), 140 px tall, the only full-width one. To approve: Destructive draws as Plain, only its width differs.">
        <Sample>
          <View style={shared.buttons}>
            <Button label="Plain" onPress={noop} />
            <Button label="Primary" kind="primary" onPress={noop} />
            <Button label="Selected" selected onPress={noop} />
            <Button label="Disabled" disabled onPress={noop} />
          </View>
          <Button label="Destructive" kind="destructive" onPress={noop} />
        </Sample>
      </Entry>
      <Entry name="Glyph and icon buttons" native="Add Keyboard's ⊕, Keyboard's ⊖, Add Language's download arrow, the trash: icons 52 to 60 px, each in a touch target. The ⊕ has no Ink Tools twin yet. To approve: these buttons draw no pressed state (see the pressed page).">
        <View style={shared.row}>
          <GlyphButton glyph="‹" accessibilityLabel="Sample back" onPress={noop} />
          <GlyphButton glyph="›" accessibilityLabel="Sample off" onPress={noop} disabled />
          <IconButton kind="remove" onPress={noop} />
          <IconButton kind="delete" onPress={noop} />
          <IconButton kind="download" onPress={noop} />
        </View>
      </Entry>
      <Entry name="Account row" native="a service row of the Settings standard (#772): the service's name, the account as value, the small filled button at the trailing edge, as Wi-Fi's «Scan».">
        <ActionRow title="Sample Service" value="tester@example.com" action={{label: 'Log Out', onPress: noop}} />
        <ActionRow title="Other Service" action={{label: 'Connect…', onPress: noop, disabled: true}} />
      </Entry>
    </View>
  );
}

/** Rows: a row's slots, the chevron row and the marks. Bar: × and ‹. */
function RowsPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Rows" onClose={noop} onBack={noop} />
      <Entry name="List row" native="every Settings page: 162 px, title sp_px_34 at 51 px from the edge; two lines in the same height (Add Keyboard); with an icon 176 px (Apps › Plugins). To approve: a row draws no pressed state (see the pressed page).">
        <ListRow title="Title only" onPress={noop} />
        <ListRow title="Title and subtitle" subtitle="A sample subtitle" onPress={noop} />
        <ListRow title="Value row" value="English" trailing={<Chevron />} onPress={noop} />
        <ListRow title="Chevron row" trailing={<Chevron />} onPress={noop} />
      </Entry>
      <Entry name="Check mark" native="the ✓ of a chosen row; the To-Do ring of an open task has no Ink Tools twin yet.">
        <ListRow title="Checked" trailing={<CheckMark checked />} onPress={noop} />
        <ListRow title="Not checked" trailing={<CheckMark checked={false} />} onPress={noop} />
      </Entry>
    </View>
  );
}

/** Choices: the switch and the radio in every state. Bar: the two levels, × and the pane title. */
function ChoicesPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Choices" paneTitle="Sheet" onClose={noop} />
      <Entry name="Switch" native="RattaSwitch (Security & Privacy, a plugin's page): «ON» or «OFF» sp_px_30, 19 px before a 140 x 70 px track with a 4 px outline, a 47 px knob; on, the track black and the knob white.">
        <SwitchRow title="On" value onChange={noop} />
        <SwitchRow title="Off" value={false} onChange={noop} />
        <SwitchRow title="Disabled" value={false} onChange={noop} disabled />
      </Entry>
      <ChoiceList
        title="Radio"
        choices={[
          {value: 'chosen', label: 'Chosen'},
          {value: 'other', label: 'Not chosen'},
          {value: 'off', label: 'Unavailable', unavailable: 'A sample reason'},
        ]}
        value="chosen"
        onChange={noop}
        note="Native: Handwriting Recognition Language: a 54 px ring with a 5 px stroke, a 30 px dot, the ring 79 px from the edge."
      />
    </View>
  );
}

/** The search field and a caption over buttons. Bar: Cancel and Done. */
function SearchPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Search" cancel={{label: 'Cancel', onPress: noop}} action={{label: 'Done', onPress: noop}} />
      <Entry
        name="Search field"
        native="RattaEditText (Add Language «Enter language name»): an underline only, no box, text sp_px_34, a magnifier, a 56 px × that clears. To approve: ours draws a box.">
        <Sample>
          <SearchField value="" placeholder="Search" onChangeText={noop} />
          <SearchField value="Sample" placeholder="Search" onChangeText={noop} />
          <SearchField value="" placeholder="Search" onChangeText={noop} disabled />
        </Sample>
      </Entry>
      <Entry name="Caption over a set of buttons" native="none measured: Settings shows a caption over rows, never over loose buttons; here the caption box over one row of buttons.">
        <Sample>
          <View style={shared.buttons}>
            <Button label="Export" onPress={noop} />
            <Button label="Import" onPress={noop} />
          </View>
        </Sample>
      </Entry>
    </View>
  );
}

/** The plain text field: empty, with text, and disabled with text. */
function TextFieldPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Text Field" onClose={noop} />
      <Entry name="Text field" native="RattaEditText with no icon: an underline only, no box, text sp_px_34; disabled, ours adds the kit's dashed outline.">
        <Sample>
          <TextField value="" placeholder="Feed address" onChangeText={noop} />
          <TextField value="https://example.com/feed.ics" placeholder="Feed address" onChangeText={noop} />
          <TextField value="https://example.com/feed.ics" placeholder="Feed address" onChangeText={noop} disabled />
        </Sample>
      </Entry>
    </View>
  );
}

/** Feedback: the status line, the inline notice and error, progress and the toast. */
function FeedbackPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Feedback" onClose={noop} onBack={noop} />
      <Entry name="Status line" native="none in Settings; our own (#719): two lines of room, kept when empty.">
        <StatusLine text="Made lighter. Undo puts it back." />
      </Entry>
      <Entry name="Notice and error" native="the ⓘ of the loading box (LoadingDialog), 75 px, 24 px before its words sp_px_34. To approve: the error shows the same ⓘ, told apart by its bold «Error:».">
        <Notice text="Sync runs every hour while the tablet is awake." />
        <Notice text="The sample feed did not load." error />
      </Entry>
      <Entry name="Progress" native="the plugin install dialog: a bar 32 px high with round ends, a 1 px outline filling black.">
        <ProgressBar label="Sample task" step="Copying" done={3} total={8} />
      </Entry>
      <Entry name="Toast" native="the system's own toast, drawn by the tablet (showToast): nothing for Ink Tools to draw." />
    </View>
  );
}

/** One line kind under its name, with room around it, so it reads apart from the group's own lines. */
function LineSample({label, children}: {label: string; children: React.ReactNode}): React.JSX.Element {
  return (
    <View style={styles.lineSample}>
      <Text style={shared.subtitle}>{label}</Text>
      {children}
    </View>
  );
}

/** Lists and lines: the navigation list, the lines and the image tiles. */
function ListsPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Lists" onClose={noop} />
      <Entry name="Navigation list" native="Settings' left list: items 147 px, a 64 px icon 30 px from the edge, the label at 140 px, the open item marked by a 9 px ink bar.">
        <View style={styles.navPane}>
          <NavList
            items={[
              {key: 'general', label: 'General', icon: <NavIcon name="general" />},
              {key: 'about', label: 'About', icon: <NavIcon name="about" />},
            ]}
            openKey="general"
            onOpen={noop}
          />
        </View>
      </Entry>
      <Entry name="Lines" native="solid 2 px after a group and under a menu's title; light dotted 1 px between two rows; the sidebar's short centered 62 x 1 px divider has no Ink Tools twin yet: its width needs a measured token.">
        <View>
          <LineSample label="Solid">
            <Divider />
          </LineSample>
          <LineSample label="Light">
            <Divider kind="light" />
          </LineSample>
        </View>
      </Entry>
      <Entry name="Image tiles" native="Manage Pages' thumbnails: the current one in the selection border, 5 px stroke, 12 px inset. To approve: our selected tile is a black card, not that border.">
        <OptionGrid>
          <OptionCard label="Normal" image={PICTURE} onPress={noop} />
          <OptionCard label="Selected" image={PICTURE} onPress={noop} active />
          <OptionCard label="Disabled" image={PICTURE} onPress={noop} disabled />
        </OptionGrid>
      </Entry>
    </View>
  );
}

/** Paging and code: the pager, the segmented choice and the command block. */
function PagingPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Paging" onClose={noop} />
      <Entry name="Pager" native="TurnPageBar (Add Language): |‹ ‹ 1 / 5 › ›|, arrows 42 px in 88 px targets, 79 px to the number, the current page bold; out of range, the arrows pale.">
        <Pager page={1} total={12} onPage={noop} />
        <Pager page={5} total={12} onPage={noop} disabled />
      </Entry>
      <Entry name="Segmented choice" native="none in Settings; the editors' tabs, our own (#719), the open one black.">
        <Sample>
          <SegmentedTabs items={TABS} openKey="two" onOpen={noop} />
        </Sample>
        <Sample>
          <SegmentedTabs items={TABS} openKey="two" onOpen={noop} disabled />
        </Sample>
      </Entry>
      <Entry name="Command block" native="none: the tablet shows no code; our own box at the minimum size, in the system monospaced face.">
        <Sample>
          <CodeBlock label="Sample command" lines={COMMAND} fit />
        </Sample>
      </Entry>
    </View>
  );
}

/** An empty list: the empty state under its bar. */
function EmptyPage(): React.JSX.Element {
  return (
    <View style={shared.screen}>
      <TitleBar title="Sheet: Empty List" onClose={noop} />
      <RowGroup caption="Empty state" note="Native: Digest's «No Digests Yet»: a large icon, about 90 px, over one bold line, sp_px_30. Ours: the 75 px ⓘ until the icon's size is measured." />
      <EmptyState title="No Feeds Yet" hint="Add a calendar feed by its address." action={{label: 'Add Feed', onPress: noop}} />
    </View>
  );
}

/**
 * A page with every target under its title bar held down, as `ui-kit-option-cards-pressed` holds a
 * card: each touch starts and is never released, so the render shows the pressed state.
 */
async function pressed(element: React.ReactElement): Promise<ReactTestRenderer> {
  const tree = await mount(element);
  const bar = tree.root.findByType(TitleBar);
  const inBar = new Set(bar.findAll(node => typeof node.props.onResponderGrant === 'function'));
  const targets = tree.root.findAll(
    node => typeof node.type === 'string' && typeof node.props.onResponderGrant === 'function' && !inBar.has(node) && !node.props.accessibilityState?.disabled,
  );
  const touch = {timestamp: 0, pageX: 0, pageY: 0, locationX: 0, locationY: 0, touches: [], changedTouches: []};
  await act(async () => {
    targets.forEach(target => target.props.onResponderGrant({nativeEvent: touch, persist: noop, currentTarget: {measure: noop}}));
    // Past the press-in delay, so the pressed state is drawn.
    await new Promise(resolve => setTimeout(resolve, 200));
  });
  return tree;
}

export const SHEET_SCREENS: ScreenRender[] = [
  {name: 'ui-kit-sheet-buttons', render: () => mount(<ButtonsPage />)},
  {name: 'ui-kit-sheet-buttons-pressed', render: () => pressed(<ButtonsPage />)},
  {name: 'ui-kit-sheet-rows', render: () => mount(<RowsPage />)},
  {name: 'ui-kit-sheet-rows-pressed', render: () => pressed(<RowsPage />)},
  {name: 'ui-kit-sheet-choices', render: () => mount(<ChoicesPage />)},
  {name: 'ui-kit-sheet-search', render: () => mount(<SearchPage />)},
  {name: 'ui-kit-sheet-text-field', render: () => mount(<TextFieldPage />)},
  {name: 'ui-kit-sheet-feedback', render: () => mount(<FeedbackPage />)},
  {name: 'ui-kit-sheet-paging', render: () => mount(<PagingPage />), raw: COMMAND},
  {name: 'ui-kit-sheet-lists', render: () => mount(<ListsPage />)},
  {name: 'ui-kit-sheet-empty', render: () => mount(<EmptyPage />)},
];

const styles = StyleSheet.create({
  lineSample: {gap: metrics.controlGap, paddingVertical: metrics.rowPadding},
  // The width of Settings' left pane, as SplitSettings draws it.
  navPane: {width: metrics.navPaneWidth - metrics.screenPadding},
  sample: {gap: metrics.controlGap, paddingVertical: metrics.rowPadding},
});
