/**
 * A plugin's Settings in two panes, as the tablet's own Settings shows them (#668): the native
 * `NavList` of sections on the left, under the bar's pane title, and the open section's rows on the
 * right, under its title, the pane divider between them (packages/ui-kit/native-catalog.md ›
 * Navigation list). The right pane is a `PagedColumn`, so a section taller than the window pages.
 *
 * On a window too narrow for two panes (the Nomad) the sections are a list of rows instead, and each
 * opens as its own page with a ‹ back to the list. The width decides alone: both panes page, so a
 * short window, such as the Manta turned, needs no fallback of its own.
 *
 * The view owns the Back key: on a section's page it returns to the list, else it closes, so a
 * plugin that uses this view does not call `useBackKey` itself.
 */
import React, {useState} from 'react';
import {StyleSheet, useWindowDimensions, View} from 'react-native';
import {useBackKey} from './backKey';
import {ListRow} from './ListRow';
import {Chevron} from './marks';
import {metrics} from './metrics';
import {NavList} from './NavList';
import {PagedColumn} from './PagedList';
import {RowGroup} from './SettingRows';
import {shared} from './styles';
import {TitleBar, type BarAction} from './TitleBar';

export type SettingsSection = {
  key: string;
  label: string;
  content: React.ReactNode;
  /** What stays above the section's pages on every page, such as a live preview and its state (#705). */
  fixed?: React.ReactNode;
};

export type SplitSettingsProps = {
  /** The plugin's name: the bar's pane title, or its title over the list of sections. */
  title: string;
  sections: SettingsSection[];
  onClose: () => void;
  /** The screen's one action, such as Account Sync's «Sync Now» (#411), in the bar of every layout. */
  action?: BarAction;
  /**
   * What shows under the panes, the list or a section's page, such as a pass's notices and step
   * (#675). A footer that grows shortens the panes, and their pages split again.
   */
  footer?: React.ReactNode;
};

/**
 * The narrowest window that shows two panes: the right one at least twice the left, so a row keeps
 * its title and its control on one line. The Manta (1024 units) and the Manta turned show two panes;
 * the Nomad (749 units) shows the list.
 */
export const MIN_SPLIT_WIDTH = 3 * metrics.navPaneWidth;

/** The `nativeID` of the left pane, which tests find it by. */
export const SECTIONS_PANE_ID = 'sections-pane';
/**
 * The `nativeID` of the right pane: the renders hold its rows to the native inset from its own
 * leading edge, not the screen's.
 */
export const SECTION_PANE_ID = 'section-pane';
/**
 * The `nativeID` of the whole Settings view in every layout: the renders fail a Settings page that
 * pages there, as every page must fit one screen (#715).
 */
export const SETTINGS_ID = 'split-settings';

/**
 * The last section open in each plugin's Settings, by its title, so the next open shows it again.
 * shortcut: kept while the plugin's JavaScript runs, not across a restart of the tablet or the
 * plugin; upgrade to the plugin's settings file if the owner asks that it survives one.
 */
const lastOpen = new Map<string, string>();

/** Forgets every remembered section; for tests. */
export function forgetOpenSections(): void {
  lastOpen.clear();
}

export function SplitSettings({title, sections, onClose, action, footer}: SplitSettingsProps): React.JSX.Element {
  const {width} = useWindowDimensions();
  const split = width >= MIN_SPLIT_WIDTH;
  const remembered = lastOpen.get(title);
  const first = sections[0]?.key ?? '';
  const known = (key: string | undefined) => key !== undefined && sections.some(section => section.key === key);
  // Two panes always show a section; the list shows one only after a tap.
  const [openKey, setOpenKey] = useState<string | undefined>(known(remembered) ? remembered : undefined);
  const open = (key: string) => {
    lastOpen.set(title, key);
    setOpenKey(key);
  };
  const shownKey = known(openKey) ? openKey : split ? first : undefined;
  const shown = sections.find(section => section.key === shownKey);
  const onPage = !split && shown !== undefined;
  useBackKey(onPage ? () => setOpenKey(undefined) : onClose);

  if (split) {
    return (
      <View nativeID={SETTINGS_ID} style={shared.screen}>
        <TitleBar paneTitle={title} title={shown?.label ?? ''} onClose={onClose} action={action} />
        <View style={styles.panes}>
          <View nativeID={SECTIONS_PANE_ID} style={styles.left}>
            <NavList
              items={sections.map(({key, label}) => ({key, label}))}
              openKey={shownKey ?? ''}
              onOpen={open}
            />
          </View>
          <View nativeID={SECTION_PANE_ID} style={styles.right}>
            {shown?.fixed}
            <PagedColumn key={shownKey}>{shown?.content}</PagedColumn>
          </View>
        </View>
        {footer}
      </View>
    );
  }
  if (onPage) {
    return (
      <View nativeID={SETTINGS_ID} style={shared.screen}>
        <TitleBar title={shown.label} onClose={onClose} onBack={() => setOpenKey(undefined)} action={action} />
        {shown.fixed}
        <PagedColumn key={shownKey}>{shown.content}</PagedColumn>
        {footer}
      </View>
    );
  }
  return (
    <View nativeID={SETTINGS_ID} style={shared.screen}>
      <TitleBar title={title} onClose={onClose} action={action} />
      <PagedColumn>
        <RowGroup>
          {sections.map(section => (
            <ListRow
              key={section.key}
              title={section.label}
              trailing={<Chevron />}
              onPress={() => open(section.key)}
            />
          ))}
        </RowGroup>
      </PagedColumn>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  panes: {flex: 1, flexDirection: 'row'},
  // Under the bar's pane title, the divider where the pane title's part of the bar ends.
  // A column of its own, so the size rules never count its rows as one row of buttons (#705).
  left: {
    flexDirection: 'column',
    width: metrics.navPaneWidth - metrics.screenPadding,
    borderRightWidth: metrics.separator,
    borderColor: metrics.ink,
  },
  right: {flex: 1, flexDirection: 'column', paddingLeft: metrics.screenPadding},
});
