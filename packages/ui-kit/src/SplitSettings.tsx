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
 * A section may hold sub-pages (#738): its page lists them as rows with a chevron after its own
 * rows, and a row opens its sub-page in the section's place with a ‹ back to the section, as the
 * tablet's own Settings drills into a row. So a section with more than one screen of rows stays one
 * entry of the list, and the list still fits the Nomad.
 *
 * Nothing shows under the panes: a module's state is said in its own row, `ModuleRow` (#774), so
 * the panes reach the bottom of the screen and never shorten while a pass runs.
 *
 * The view owns the Back key: on a sub-page it returns to its section, on a section's page to the
 * list, else it closes, so a plugin that uses this view does not call `useBackKey` itself.
 */
import React, {useRef, useState} from 'react';
import {StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {useBackKey} from './backKey';
import {ListRow} from './ListRow';
import {Chevron} from './marks';
import {metrics} from './metrics';
import {NavIcon, type NavIconName} from './NavIcon';
import {NavList} from './NavList';
import {PagedColumn} from './PagedList';
import {PopupLayer, PopupSlot} from './ToolPopup';
import {RowGroup} from './SettingRows';
import {shared} from './styles';
import {TitleBar, type BarAction} from './TitleBar';

/** A page a section's row opens (#738). */
export type SettingsSubPage = {
  key: string;
  label: string;
  /** The page's rows; a function gets the page's close, for a pick that returns to its section (#726). */
  content: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** What stays above the sub-page's rows, as a section's `fixed`. */
  fixed?: React.ReactNode;
  /** The page's current value, under its row's label, so it shows without opening the page (#738). */
  value?: string;
  /** The page holds a list the person grows, as a section's `grows`, so it may page (#715). */
  grows?: boolean;
  /**
   * Pages this page's rows open, listed after its `content`, as a section's `pages`: Account Sync's
   * Task Titles opens one page per mark (#779). The bar's ‹ goes back one page at a time.
   */
  pages?: SettingsSubPage[];
  /** Rows after the page rows, as a section's `after`. */
  after?: React.ReactNode;
};

export type SettingsSection = {
  key: string;
  /** What the section does, never a service's name (#773). */
  label: string;
  /** The section's icon in the menu, which every menu item has (#773). */
  icon: NavIconName;
  content: React.ReactNode;
  /** What stays above the section's pages on every page, such as a live preview and its state (#705). */
  fixed?: React.ReactNode;
  /**
   * The section holds only a list the person grows, so it may page: the renders leave it out of the
   * rule that a Settings page fits one screen (#715). A list beside other rows goes on a sub-page
   * of its own that grows, as Account Sync's ICS feeds do.
   */
  grows?: boolean;
  /** Pages the section's rows open, listed after its `content` (#738). */
  pages?: SettingsSubPage[];
  /** Rows after the page rows, such as a reset that acts on every page, as the system Settings ends a page with it (#715). */
  after?: React.ReactNode;
  /**
   * The section two panes show when this one leaves the list while open, such as About after
   * «Turn Off Developer Tools» (#766); the first section without one.
   */
  returnTo?: string;
};

export type SplitSettingsProps = {
  /** The plugin's name: the bar's pane title, or its title over the list of sections. */
  title: string;
  sections: SettingsSection[];
  onClose: () => void;
  /** The screen's one action, such as Account Sync's «Sync Now» (#411), in the bar of every layout. */
  action?: BarAction;
  /**
   * One line under the title bar of every layout while a mode changes what the plugin does, such as
   * Account Sync's Test Mode (#768), so no page of the Settings hides it.
   */
  banner?: string;
  /**
   * The section open first, over the one last open, such as Device Link's devices after a send found
   * no receiver (#710); on the Nomad it opens as its own page.
   */
  initial?: string;
  /**
   * Settings opened from a screen of the plugin, such as Puzzles' game list (#726): the ‹ of the
   * sections and Back return there; the × still closes the plugin.
   */
  onBack?: () => void;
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
/** The `nativeID` around a section that grows (`SettingsSection.grows`), which may page (#715). */
export const GROWS_ID = 'settings-grows';
/**
 * The `nativeID` around the list of sections on a narrow window (the Nomad): when it pages, the
 * renders ask for fewer sections, not more (#717, #738).
 */
export const SECTIONS_LIST_ID = 'settings-sections';

/** Marks a page that grows (#715), which the renders let page. */
const Grows = ({grows, children}: {grows?: boolean; children: React.ReactNode}): React.JSX.Element =>
  grows ? (
    <View nativeID={GROWS_ID} style={styles.grows}>
      {children}
    </View>
  ) : (
    <>{children}</>
  );

/** A section's rows, one page after another, marked when the section grows (#715). */
function SectionPages({
  section,
  pageKey,
  onOpenPage,
}: {
  /** A section, or a sub-page that opens pages of its own (#779). */
  section?: Pick<SettingsSection, 'content' | 'pages' | 'after' | 'grows'>;
  pageKey?: string;
  onOpenPage: (key: string) => void;
}): React.JSX.Element {
  const pages = section?.pages ?? [];
  const column = (
    <PagedColumn key={pageKey}>
      {section?.content}
      {pages.length > 0 && (
        <RowGroup>
          {pages.map(page => (
            <ListRow key={page.key} title={page.label} value={page.value} trailing={<Chevron />} onPress={() => onOpenPage(page.key)} />
          ))}
        </RowGroup>
      )}
      {section?.after}
    </PagedColumn>
  );
  return <Grows grows={section?.grows}>{column}</Grows>;
}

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

/** The `nativeID` of the banner line, which tests and the renders find it by. */
export const BANNER_ID = 'settings-banner';

/** `SplitSettings`' banner: its line over a solid rule, as the title bar ends with one. */
function Banner({text}: {text?: string}): React.JSX.Element | null {
  return text ? (
    <View nativeID={BANNER_ID} accessibilityRole="summary" style={styles.banner}>
      <Text style={shared.text}>{text}</Text>
    </View>
  ) : null;
}

/** The Settings root, which holds the view's popups (#777): an open one is drawn last, over the rest. */
function screen(children: React.ReactNode): React.JSX.Element {
  return (
    <PopupLayer>
      <View nativeID={SETTINGS_ID} style={shared.screen}>
        {children}
        <PopupSlot />
      </View>
    </PopupLayer>
  );
}

export function SplitSettings({title, sections, onClose, action, banner, initial, onBack}: SplitSettingsProps): React.JSX.Element {
  const {width} = useWindowDimensions();
  const split = width >= MIN_SPLIT_WIDTH;
  const remembered = lastOpen.get(title);
  const first = sections[0]?.key ?? '';
  const known = (key: string | undefined) => key !== undefined && sections.some(section => section.key === key);
  // Two panes always show a section; the list shows one only after a tap.
  const [openKey, setOpenKey] = useState<string | undefined>(
    known(initial) ? initial : known(remembered) ? remembered : undefined,
  );
  // The open sub-pages of the shown section (#738), each one a page of the one before (#779);
  // opening a section closes them.
  const [subPath, setSubPath] = useState<string[]>([]);
  const open = (key: string) => {
    lastOpen.set(title, key);
    setOpenKey(key);
    setSubPath([]);
  };
  // Where the open section asked to return when it leaves the list (#766), kept while it shows.
  const returnTo = useRef<string | undefined>(undefined);
  const openSection = sections.find(section => section.key === openKey);
  if (openSection) {
    returnTo.current = openSection.returnTo;
  }
  const fallback = known(returnTo.current) ? (returnTo.current as string) : first;
  // The section shown in place of one that left stays shown when that one comes back, as
  // «Show Developer Tools» turned on again in About (#766).
  if (split && openKey !== undefined && !known(openKey) && fallback !== openKey) {
    setOpenKey(fallback);
  }
  const shownKey = known(openKey) ? openKey : split ? fallback : undefined;
  const shown = sections.find(section => section.key === shownKey);
  // The deepest page of the path that still exists; a page that left closes the ones after it.
  const trail: SettingsSubPage[] = [];
  for (const key of subPath) {
    const page = (trail.length ? trail[trail.length - 1].pages : shown?.pages)?.find(p => p.key === key);
    if (!page) {
      break;
    }
    trail.push(page);
  }
  const sub = trail[trail.length - 1];
  const onPage = !split && shown !== undefined;
  const closeSub = () => setSubPath(trail.slice(0, -1).map(page => page.key));
  const openSub = (key: string) => setSubPath([...trail.map(page => page.key), key]);
  useBackKey(sub ? closeSub : onPage ? () => setOpenKey(undefined) : (onBack ?? onClose));
  const subKey = [shownKey, ...trail.map(page => page.key)].join('/');
  const pageBody = sub ? (
    <>
      {sub.fixed}
      <SectionPages
        key={subKey}
        section={{...sub, content: typeof sub.content === 'function' ? sub.content(closeSub) : sub.content}}
        pageKey={subKey}
        onOpenPage={openSub}
      />
    </>
  ) : (
    <>
      {shown?.fixed}
      <SectionPages key={shownKey} section={shown} pageKey={shownKey} onOpenPage={openSub} />
    </>
  );

  if (split) {
    return screen(
      <>
        <TitleBar
          paneTitle={title}
          title={sub?.label ?? shown?.label ?? ''}
          onClose={onClose}
          onBack={sub ? closeSub : onBack}
          action={action}
        />
        <Banner text={banner} />
        <View style={styles.panes}>
          <View nativeID={SECTIONS_PANE_ID} style={styles.left}>
            <NavList
              items={sections.map(({key, label, icon}) => ({key, label, icon: <NavIcon name={icon} />}))}
              openKey={shownKey ?? ''}
              onOpen={open}
            />
          </View>
          <View nativeID={SECTION_PANE_ID} style={styles.right}>
            {pageBody}
          </View>
        </View>
      </>
    );
  }
  if (onPage) {
    return screen(
      <>
        <TitleBar
          title={sub?.label ?? shown.label}
          onClose={onClose}
          onBack={sub ? closeSub : () => setOpenKey(undefined)}
          action={action}
        />
        <Banner text={banner} />
        {pageBody}
      </>
    );
  }
  return screen(
    <>
      <TitleBar title={title} onClose={onClose} onBack={onBack} action={action} />
      <Banner text={banner} />
      <View nativeID={SECTIONS_LIST_ID} style={styles.grows}>
        <PagedColumn>
          <RowGroup>
            {sections.map(section => (
              <ListRow
                key={section.key}
                title={section.label}
                leading={<NavIcon name={section.icon} size={metrics.rowIcon} />}
                trailing={<Chevron />}
                onPress={() => open(section.key)}
              />
            ))}
          </RowGroup>
        </PagedColumn>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  panes: {flex: 1, flexDirection: 'row'},
  // Its text starts where its rule does, as a row's text starts where the row's line does.
  banner: {
    paddingVertical: metrics.rowPadding,
    borderBottomWidth: metrics.separator,
    borderColor: metrics.ink,
  },
  grows: {flex: 1},
  // Under the bar's pane title, the divider where the pane title's part of the bar ends.
  // A column of its own, so the size rules never count its rows as one row of buttons (#705).
  // The divider runs from the line above the panes to the bottom of the screen (#773): the pane
  // takes back the gap above it and the screen padding under it; its list keeps its place.
  left: {
    flexDirection: 'column',
    width: metrics.navPaneWidth - metrics.screenPadding,
    marginTop: -metrics.sectionGap,
    marginBottom: -metrics.screenPadding,
    paddingTop: metrics.sectionGap,
    borderRightWidth: metrics.separator,
    borderColor: metrics.ink,
  },
  right: {flex: 1, flexDirection: 'column', paddingLeft: metrics.screenPadding},
});
