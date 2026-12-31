/**
 * The native title bar (#273, #272): a black band with the × to close at the leading edge, its
 * centre where the native one sits, and the title in the native size and regular weight. With
 * `paneTitle` it has the native two levels, «× Puzzles ‹ My Languages»: the × and the plugin's name
 * (#879) over the left pane, then ‹ and the page's title centred over the rest.
 * Without it, the title is centred on the band's full width, and the × never pushes it (owner, #275).
 * The band runs from edge to edge at the top of the screen, as the native one does (#309): it
 * opens a `shared.screen` and reaches back over that view's padding, which stays on the content
 * below it, so every screen gets the native band with no layout of its own.
 */
import React from 'react';
import {Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle} from 'react-native';
import {BACK_LABEL} from './controlsCopy';
import {BackMark, CloseMark} from './marks';
import {metrics, textStyles} from './metrics';
import {CLOSE_TEXT} from './problem';
import {pluginName} from './toast';
import {shared} from './styles';

export type TitleBarProps = {
  title: string;
  onClose?: () => void;
  onBack?: () => void;
  /** The plugin's name, over the left pane, beside the open page's title (#879). */
  paneTitle?: string;
  /**
   * The screen's own action, as text at the band's trailing edge, where the native title bar puts
   * one (#287, #411): the one place for a screen-level action such as «Sync Now». Without
   * `onPress` it shows a state, such as «Syncing…», and takes no tap.
   */
  action?: BarAction;
  /**
   * A text action at the band's leading edge, in place of the ×, such as «Cancel» that leaves an
   * editor with no change while `action` is «Done» (#719, #672). It takes the trailing action's
   * slot width, so the title stays centred. It takes `onPress`; with it the trailing action is the
   * one primary, in bold.
   */
  cancel?: LeadAction;
};

/**
 * A text action on the band. With `disabled`, as while an editor's edit runs, it takes no tap, its
 * word is the off grey, and the screen reader hears it as a disabled button (interface rule 16, #672).
 */
export type BarAction = {label: string; onPress?: () => void; disabled?: boolean};
type LeadAction = BarAction & {onPress: () => void};

/** The `nativeID` of the bar's action, a screen-level action the render rules read (#411). */
export const BAR_ACTION_ID = 'bar-action';

/** From the band's edge to the ×'s touch target, so the ×'s centre falls where the native one does. */
const CLOSE_INSET = Math.max(0, metrics.closeCentre - metrics.touchTarget / 2);
const CLOSE_SLOT = CLOSE_INSET + metrics.touchTarget;
/** The ‹'s slot: its mark starts at the side margin, in line with the rows' text, as the native one. */
/** The action's slot: a row button's width and the side margin, so «Sync Now» fits on one line. */
const ACTION_SLOT = metrics.rowButtonWidth + metrics.sideMargin;
const BACK_SLOT = Math.max(metrics.touchTarget, metrics.sideMargin + metrics.backMarkHeight / 2);

/** From the ×'s or ‹'s target to the plugin's name, so after the × it starts where the native pane's title does (#272). */
const NAME_GAP = Math.max(0, metrics.paneTitleStart - CLOSE_SLOT);
/**
 * The narrowest window whose band writes the plugin's name (#879): the Manta does. On the Nomad the name
 * fits beside some titles only, so it would come and go between a plugin's pages; there no band writes
 * it. The same width as `SplitSettings`' two panes.
 */
const NAME_MIN_WIDTH = metrics.navPaneWidth * 3;
/** A letter's mean width, in parts of its size. */
const LETTER_WIDTH = 0.52;
/**
 * A text's width from its length: a little over what Helvetica draws for the plugins' names.
 * shortcut: an estimate, not a measure; measure the text when a tablet font draws wider.
 */
const textWidth = (text: string, size: number) => Math.ceil(text.length * size * LETTER_WIDTH);
/** The name's room beside the title: its widest gap, the name, and the side margin that keeps the title off it. */
const nameSlot = (name: string) => metrics.sideMargin + textWidth(name, metrics.fontBody) + metrics.sideMargin;

/** The width the × and ‹ take at the band's leading edge. */
export const leadSlot = (onClose?: () => void, onBack?: () => void) => (onClose ? CLOSE_SLOT : 0) + (onBack ? BACK_SLOT : 0);

/**
 * The plugin's name where this window's band writes it: not on a narrow window, nor beside a title that
 * already says it or would not fit on one line beside it (#879). `held` is the leading slot.
 */
export function useBandName(title: string, held: number): string | undefined {
  const {width} = useWindowDimensions();
  const name = pluginName();
  if (name === undefined || width < NAME_MIN_WIDTH || title.includes(name)) {
    return undefined;
  }
  const room = width - 2 * (held + nameSlot(name));
  return textWidth(title, textStyles.barTitle.fontSize) <= room ? name : undefined;
}

/** The plugin's name on the band, as text alone: no symbol stands beside it (owner, 2026-12-31, #879). */
function BandName({name, style}: {name: string; style: StyleProp<TextStyle>}): React.JSX.Element {
  return (
    <Text testID="band-name" numberOfLines={1} style={[style, styles.name]}>
      {name}
    </Text>
  );
}

function Close({onClose}: {onClose: () => void}): React.JSX.Element {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={CLOSE_TEXT} style={styles.close} onPress={onClose}>
      <CloseMark />
    </Pressable>
  );
}

function Back({onBack}: {onBack: () => void}): React.JSX.Element {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={BACK_LABEL} style={styles.back} onPress={onBack}>
      <BackMark />
    </Pressable>
  );
}

/** The band's testID, which the renders' edge rule finds the band by (#309). */
export const TITLE_BAR_ID = 'title-bar';

/** The `nativeID` of the bar's leading text action (#719). */
export const BAR_CANCEL_ID = 'bar-cancel';

/**
 * The bar's text action at its trailing edge, or with `leading` at its leading edge; its target
 * the band's full height (#411, #719).
 */
function Action({action, leading = false, primary = false}: {action: BarAction; leading?: boolean; primary?: boolean}): React.JSX.Element {
  const edge = leading ? styles.lead : styles.action;
  const label = (
    <Text style={[shared.barAction, leading ? styles.leadText : styles.actionText, primary && styles.primaryText, action.disabled && styles.offText]}>
      {action.label}
    </Text>
  );
  if (action.onPress && action.disabled) {
    return (
      <View accessible accessibilityRole="button" accessibilityLabel={action.label} accessibilityState={{disabled: true}} style={edge}>
        {label}
      </View>
    );
  }
  if (!action.onPress) {
    return (
      <View accessibilityLiveRegion="polite" style={edge}>
        {label}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      nativeID={leading ? BAR_CANCEL_ID : BAR_ACTION_ID}
      style={edge}
      onPress={action.onPress}>
      {label}
    </Pressable>
  );
}

/** A title centred between two slots of the same width, so what sits in either one never pushes it. */
function Centred({
  title,
  lead,
  slot,
  action,
  cancel,
  named = false,
}: {
  title: string;
  lead: React.ReactNode;
  slot: number;
  action?: BarAction;
  cancel?: LeadAction;
  /** The band's one level names the plugin; of two levels, the pane's does. */
  named?: boolean;
}): React.JSX.Element {
  const held = cancel ? Math.max(slot, ACTION_SLOT) : slot;
  const bandName = useBandName(title, held);
  const name = named ? bandName : undefined;
  const own = name === undefined ? 0 : nameSlot(name);
  // A text action, or no way out at all, leaves no space of its own before the name; a target does.
  const gap = cancel || slot === 0 ? metrics.sideMargin : NAME_GAP;
  const width = Math.max(held + own, action ? ACTION_SLOT : 0);
  return (
    <View style={styles.level}>
      <View style={[styles.slot, {width}]}>
        {/* Cancel takes the place of the × and ‹, so the slot holds one way out (#719). */}
        {cancel ? <Action action={cancel} leading /> : lead}
        {name !== undefined && <BandName name={name} style={[shared.heading, {marginLeft: gap}]} />}
      </View>
      {/* Two lines at most, never cut short; the band grows with them (interface rule 9, #275). */}
      <Text accessibilityRole="header" numberOfLines={2} style={[shared.barTitle, styles.main]}>
        {title}
      </Text>
      <View style={[styles.trail, {width}]}>{action && <Action action={action} primary={cancel !== undefined} />}</View>
    </View>
  );
}

export function TitleBar({title, onClose, onBack, paneTitle, action, cancel}: TitleBarProps): React.JSX.Element {
  if (paneTitle !== undefined) {
    return (
      <View style={styles.band} testID={TITLE_BAR_ID}>
        {/* Cancel is the one way out, so the × is not drawn beside it (#719). */}
        <View style={[styles.pane, (!onClose || cancel) && {paddingLeft: metrics.sideMargin}]}>
          {onClose && !cancel && <Close onClose={onClose} />}
          {/* The plugin's name, where the tablet's own bar says «Settings», in that title's size and place (#879, D210). */}
          <BandName name={paneTitle} style={[shared.barTitle, onClose && !cancel && {marginLeft: NAME_GAP}]} />
        </View>
        <Centred
          title={title}
          lead={onBack && <Back onBack={onBack} />}
          slot={onBack ? BACK_SLOT : 0}
          action={action}
          cancel={cancel}
        />
      </View>
    );
  }
  const lead = (
    <>
      {onClose && <Close onClose={onClose} />}
      {onBack && <Back onBack={onBack} />}
    </>
  );
  return (
    <View style={styles.band} testID={TITLE_BAR_ID}>
      <Centred title={title} lead={lead} slot={leadSlot(onClose, onBack)} action={action} cancel={cancel} named />
    </View>
  );
}

const styles = StyleSheet.create({
  // Over the screen's padding on the top and both sides, so the band touches the edges (#309).
  band: {
    flexDirection: 'row',
    minHeight: metrics.titleBarHeight,
    backgroundColor: metrics.ink,
    marginTop: -metrics.screenPadding,
    marginHorizontal: -metrics.screenPadding,
  },
  level: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  slot: {flexDirection: 'row', alignItems: 'center'},
  pane: {width: metrics.navPaneWidth, flexDirection: 'row', alignItems: 'center'},
  name: {color: metrics.paper, flexShrink: 1},
  // The × and ‹ take the band's full height, as the native title bar's back target does (#287).
  close: {
    marginLeft: CLOSE_INSET,
    minWidth: metrics.touchTarget,
    minHeight: metrics.titleBarHeight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  back: {
    minWidth: BACK_SLOT,
    minHeight: metrics.titleBarHeight,
    paddingLeft: metrics.sideMargin,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  main: {flex: 1, textAlign: 'center'},
  trail: {flexDirection: 'row', justifyContent: 'flex-end', alignSelf: 'stretch'},
  // The action's text ends at the side margin, as the rows' controls do (#272).
  action: {
    minWidth: metrics.touchTarget,
    minHeight: metrics.titleBarHeight,
    paddingRight: metrics.sideMargin,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  actionText: {textAlign: 'right'},
  // The leading action's text starts at the side margin, in line with the rows' text (#719).
  lead: {
    minWidth: metrics.touchTarget,
    minHeight: metrics.titleBarHeight,
    paddingLeft: metrics.sideMargin,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  leadText: {textAlign: 'left'},
  // Done beside Cancel: the one primary action, in bold, as the black fill marks it on a button (#719).
  primaryText: {fontWeight: 'bold'},
  // An action that cannot act: the off grey, never the band's white (#672).
  offText: {color: metrics.offOnInk},
});
