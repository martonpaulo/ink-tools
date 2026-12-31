/**
 * The e-ink rules a rendered screen is checked against (brief section 8.4, #80): every target the
 * person taps is at least the touch target on both sides, no text is smaller than the minimum font
 * size (#85), no text runs outside its own box, the boxes around it or the screen, and every
 * target and text stays inside the screen padding, so nothing touches the edge (#97). Content inside
 * a scroll view may run below the screen, as the person scrolls to it; the scroll view itself
 * keeps the padding, so a row lost below the screen and a scrolling list are told apart (#265).
 * The title bar is the one exception: it touches the top, left and right edges, as NOTE's native
 * band does, and what sits in it keeps the bar's own insets instead of the padding (#309), and
 * every full view has one (#311). Raw text, such as a log, shows only in ui-kit's CodeBlock (#405).
 * measure-page.mjs measures the page; contrast is checked in the page by the shared
 * contrast-check.mjs; animation from the host tree (html.ts).
 */

export type Box = {left: number; top: number; right: number; bottom: number};

export type Measured = {
  /** The screen's box. */
  screen: Box;
  /** Every visible element the person can tap; `scroll` is the scroll view it sits in. */
  targets: {
    name: string;
    width: number;
    height: number;
    box: Box;
    scroll?: Box;
    bar?: boolean;
    /** The ui-kit kind, from the component's `nativeID`: a button's level, the bar's action, a row. */
    kind?: string;
    /** True when the target sits inside a list row. */
    inRow?: boolean;
    /** True when the target sits in an open tool popup, over the page (#777). */
    popup?: boolean;
  }[];
  /**
   * Every visible text: its smallest font size in units, the box of its glyphs, and the boxes it
   * must stay inside, up to the scroll view it sits in, if any.
   */
  texts: {
    name: string;
    text: string;
    /** Its contrast against the colour behind it; none for a disabled control's text (#575). */
    contrast?: number;
    fontSize: number;
    glyphs: Box;
    within: {name: string; box: Box}[];
    scroll?: Box;
    /** True inside the title bar. */
    bar?: boolean;
    /** True inside ui-kit's CodeBlock (#405). */
    code?: boolean;
    /** The box of the code block the text sits in (#405). */
    codeBox?: Box;
    /** True when drawn in a monospaced face. */
    monospace?: boolean;
    /** How many lines the text wraps to (#543). */
    lines?: number;
    /** The name of the ui-kit button whose label the text is, if any (#543). */
    button?: string;
  }[];
  /** Every visible scroll view, by its visible box. */
  scrolls: {name: string; box: Box}[];
  /** Every visible title bar, by its box. */
  bars: {name: string; box: Box}[];
  /** Every visible ui-kit list row, by its box (#411). */
  /** `pane`: the right pane of ui-kit's two-pane Settings a row sits in, whose edge its inset starts from (#668). */
  rows: {name: string; box: Box; clip?: Box; pane?: Box; popup?: Box}[];
  /** Every visible section caption's box, ui-kit's `SECTION_CAPTION_ID` (#416). */
  captions: {name: string; box: Box}[];
  /** Every visible list of radio rows, ui-kit's `RADIO_LIST_ID` (#299). */
  radioLists: {name: string; box: Box}[];
  /** Each scroll view whose content runs past its end, outside the code block, with its list rows (#548). */
  scrolled?: {name: string; rows: number}[];
  /** Each image in ui-kit's MediaFrame, with the frame's box (#576). */
  media?: {name: string; box: Box; frame: Box}[];
  /** Each image sized by `aspectRatio`, which the device lays out at the leading edge (#576). */
  looseImages?: {name: string; box: Box}[];
  /**
   * Each visible paged list's page: the room it has for its parts, what they use, the height from
   * its first part's top to the end of its first row, and whether a pager follows (#594).
   */
  pagedPages?: {name: string; room: number; used: number; start: number; paged: boolean; settings?: boolean; sections?: boolean}[];
  /** Each Settings view's title bar texts and the section captions under the bar (#715). */
  settingsTitles?: {bar: string[]; captions: string[]}[];
  /** Each radio's ring, with the box of its list of radio rows (#546). */
  rings?: {name: string; box: Box; list: Box}[];
  /** Each two-pane Settings menu: its pane, whose trailing edge is the divider, and its items' labels (#773). */
  menus?: {pane: Box; labels: string[]}[];
  /** Each open tool popup: its box, its pointer, and the row it opened by (#777). */
  popups?: {box: Box; pointer: Box; anchor: Box}[];
};

/** The limits of the screen-layout rules (#548, #575, #576, #578). */
export type LayoutLimits = {textContrast: number};

/** A rendered edge may land a fraction of a unit off; a real break is larger. */
const TOLERANCE = 0.5;

/** The sizes, in layout units, a screen must keep (the tokens of packages/ui-kit). */
export type Limits = {touchTarget: number; minFont: number; screenPadding: number};

/** True when `inner` reaches past `outer` by more than the tolerance. */
const outside = (inner: Box, outer: Box) =>
  inner.left + TOLERANCE < outer.left ||
  inner.top + TOLERANCE < outer.top ||
  inner.right - TOLERANCE > outer.right ||
  inner.bottom - TOLERANCE > outer.bottom;

/** True when `a` and `b` share more than the tolerance on both axes. */
const overlap = (a: Box, b: Box) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE;

const sameBox = (a: Box, b: Box) => !outside(a, b) && !outside(b, a);

/**
 * The pages of one paged list, in order, that leave over half their room empty although the next
 * page's first part, down to its first row, would have fitted on them (#594): the intro left alone
 * on a page of white while the options start on the next. `page` names the screen's page, from 1.
 */
export function emptyPageBreaks(pages: NonNullable<Measured['pagedPages']>[number][]): string[] {
  const found: string[] = [];
  pages.slice(0, -1).forEach((page, index) => {
    const next = pages[index + 1];
    if (page.used < page.room / 2 && next.start <= page.room - page.used + TOLERANCE) {
      found.push(
        `page ${index + 1} of ${page.name} uses ${Math.round(page.used)} of ${Math.round(page.room)} units and the next part, ${Math.round(next.start)} high, would fit on it: page with ui-kit's PagedColumn so it starts there (#594)`,
      );
    }
  });
  return found;
}

/**
 * The break of a Settings page that pages (#715): every page of ui-kit's SplitSettings, the
 * sections list included, fits one screen; a group that does not fit is split into more sidebar
 * sections, named by what they hold, never into pages. The list of sections itself (`sections`)
 * that pages needs the opposite: fewer sections, related ones moved onto pages of one (#738).
 */
export function settingsPagerBreaks(pages: NonNullable<Measured['pagedPages']>): string[] {
  return pages
    .filter(page => page.settings && page.paged)
    .map(page =>
      page.sections
        ? 'the list of Settings sections pages: show fewer sections, moving related ones onto pages of one section (#715, #738)'
        : `the Settings page ${page.name} pages: split its rows into more sidebar sections, named by what they hold (#715)`,
    );
}

/**
 * The breaks of a two-pane Settings menu (#773): its divider, the pane's trailing edge, runs to
 * the bottom of the screen, as the native one does; and no item names a service, such as a
 * provider of Account Sync's adapters (`services`): the menu names what a section does.
 */
export function menuBreaks({screen, menus = []}: Pick<Measured, 'screen' | 'menus'>, services: readonly string[]): string[] {
  const found: string[] = [];
  for (const {pane, labels} of menus) {
    const short = screen.bottom - pane.bottom;
    if (short > TOLERANCE) {
      found.push(`the Settings menu's divider ends ${Math.round(short)} units above the bottom of the screen: it runs to the bottom (#773)`);
    }
    for (const label of labels) {
      // Word by word, so «ICS» never matches inside another word, such as «Physics».
      const words = label.toLowerCase().split(/[^\p{L}\p{N}]+/u);
      const service = services.find(name => words.includes(name.toLowerCase()));
      if (service) {
        found.push(`the Settings menu item «${label}» names the service «${service}»: name what the section does (#773)`);
      }
    }
  }
  return found;
}

/**
 * The breaks of an open tool popup (#777): it stays on the screen, never covers the row that opened
 * it, and its pointer stands between that row and its box, so the person sees which row it belongs to.
 */
export function popupBreaks({screen, popups = []}: Pick<Measured, 'screen' | 'popups'>): string[] {
  const found: string[] = [];
  for (const {box, pointer, anchor} of popups) {
    if (outside(box, screen)) {
      found.push('the tool popup runs off the screen (#777)');
    }
    if (overlap(box, anchor)) {
      found.push('the tool popup covers the row that opened it (#777)');
    }
    const between: Box =
      box.top >= anchor.bottom
        ? {left: anchor.left, right: anchor.right, top: anchor.bottom, bottom: box.top}
        : {left: anchor.left, right: anchor.right, top: box.bottom, bottom: anchor.top};
    if (outside(pointer, between)) {
      found.push("the tool popup's pointer does not stand between its row and its box (#777)");
    }
  }
  return found;
}

/**
 * A title's meaning for the repeated-title check: case, spaces and a plural left out («Entries» is
 * «Entry», «Styles» is «Style»). shortcut: English plurals in «ies» and «s» only; upgrade when a
 * caption repeats its title through another plural («Boxes»).
 */
export const meaningOf = (title: string) =>
  title.trim().toLowerCase().replace(/\s+/g, ' ').replace(/ies$/, 'y').replace(/s$/, '');

/**
 * The breaks of a Settings page that repeats its title (#715): when the title bar already names
 * the page, such as «Style», no section caption under it says the same, such as «Styles», as the
 * tablet's own Settings shows; a caption names one of two or more real groups.
 */
export function repeatedTitleBreaks(views: NonNullable<Measured['settingsTitles']>): string[] {
  return views.flatMap(({bar, captions}) => {
    const titles = new Set(bar.map(meaningOf));
    return captions
      .filter(caption => titles.has(meaningOf(caption)))
      .map(caption => `the Settings caption «${caption}» repeats the title bar: drop it (#715)`);
  });
}

/**
 * The scroll breaks of a screen measured with every scroll view at its end (#279): the last
 * target of each scroll view shows wholly inside it, so scrolling reaches it, and no target
 * outside a scroll view, such as a «Close» row, lies over it.
 */
export function scrollBreaks(measured: Measured): string[] {
  const found: string[] = [];
  for (const scroll of measured.scrolls) {
    const inside = measured.targets.filter(t => t.scroll && sameBox(t.scroll, scroll.box));
    const last = inside.reduce<(typeof inside)[number] | null>(
      (lowest, t) => (lowest && lowest.box.bottom >= t.box.bottom ? lowest : t),
      null,
    );
    if (last && outside(last.box, scroll.box)) {
      found.push(`«${last.name}», the last target of ${scroll.name}, stays hidden at its end`);
    }
    for (const target of measured.targets) {
      if (!target.scroll && overlap(target.box, scroll.box)) {
        found.push(`«${target.name}» lies over ${scroll.name}`);
      }
    }
  }
  return found;
}

/**
 * The title bars that do not touch the screen's top, left and right edges (#309). A `docked` panel,
 * which stands on the screen's bottom edge with the note above it (Lasso Actions' Restyle panel,
 * #877), opens with its bar where the panel starts: its bar is held to the left and right edges.
 */
export function barBreaks({screen, bars}: Pick<Measured, 'screen' | 'bars'>, docked = false): string[] {
  const edges = docked ? (['left', 'right'] as const) : (['top', 'left', 'right'] as const);
  return bars.flatMap(({name, box}) => {
    const off = edges.filter(edge => Math.abs(box[edge] - screen[edge]) > TOLERANCE);
    return off.length ? [`${name} does not touch the screen's ${off.join(', ')} edge`] : [];
  });
}

/**
 * A full view with no title bar (#311): every plugin full view opens with ui-kit's TitleBar, as
 * NOTE's native screens do. A screen that is no full view, such as the working strip, says so in
 * its render line instead.
 */
export function missingBarBreaks({bars}: Pick<Measured, 'bars'>): string[] {
  return bars.length ? [] : ["has no title bar: a full view opens with ui-kit's TitleBar"];
}

/**
 * Raw text shown outside ui-kit's CodeBlock (#405): every line of `raw`, the code, JSON or log the
 * screen was fed, must show inside the block, and only the block draws a monospaced face.
 */
export function rawBreaks({texts}: Pick<Measured, 'texts'>, raw: readonly string[] = []): string[] {
  const lines = new Set(raw.map(line => line.trim()));
  return texts.flatMap(({text, code, codeBox, glyphs, monospace}) => {
    if (code) {
      // The block scrolls up and down only: a long line wraps inside its sides (owner, #405).
      const past = codeBox && (glyphs.left + TOLERANCE < codeBox.left || glyphs.right - TOLERANCE > codeBox.right);
      return past ? [`code line «${text.slice(0, 60)}» runs past the code block's side: its lines wrap`] : [];
    }
    if (lines.has(text)) {
      return [`raw text «${text.slice(0, 60)}» shows outside ui-kit's CodeBlock`];
    }
    return monospace ? [`text «${text.slice(0, 60)}» is monospaced outside ui-kit's CodeBlock`] : [];
  });
}

/** Every rule break of one measured screen, as one readable line each. */
export function breaksOf(
  measured: Measured,
  {touchTarget, minFont, screenPadding}: Limits,
  docked = false,
): string[] {
  const found: string[] = [];
  const {screen} = measured;
  const inside: Box = {
    left: screen.left + screenPadding,
    top: screen.top + screenPadding,
    right: screen.right - screenPadding,
    bottom: screen.bottom - screenPadding,
  };
  // Scrolled content is held to the padding on its sides only: it scrolls up into view. The title
  // bar and what sits in it are held to the edges instead, which barBreaks checks.
  const reach = ({box, scroll, bar}: {box: Box; scroll?: Box; bar?: boolean}) =>
    !bar && outside(box, scroll ? {...inside, top: box.top, bottom: box.bottom} : inside);
  // A target and the text inside it are named once.
  const intruders = new Set(
    [
      ...measured.scrolls,
      ...measured.targets,
      ...measured.texts.map(({text, glyphs, scroll, bar}) => ({
        name: text.slice(0, 60),
        box: glyphs,
        scroll,
        bar,
      })),
    ]
      .filter(reach)
      .map(({name}) => name),
  );
  found.push(...barBreaks(measured, docked));
  for (const name of intruders) {
    found.push(`«${name}» reaches into the screen padding`);
  }
  for (const target of measured.targets) {
    if (target.width + TOLERANCE < touchTarget || target.height + TOLERANCE < touchTarget) {
      found.push(
        `target «${target.name}» is ${Math.round(target.width)} x ${Math.round(
          target.height,
        )} units, under ${touchTarget}`,
      );
    }
  }
  for (const text of measured.texts) {
    if (text.fontSize + TOLERANCE < minFont) {
      found.push(
        `text «${text.text.slice(0, 60)}» is ${text.fontSize} units, under ${minFont}`,
      );
    }
    const around = text.within.find(({box}) => outside(text.glyphs, box));
    if (around) {
      found.push(`text «${text.text.slice(0, 60)}» runs outside ${around.name}`);
    }
  }
  return found;
}

/** ui-kit `MODULE_ROW_ID`: a module's row, whose height is fixed (#774). */
const MODULE_ROW_ID = 'module-row';

/** The native sizes a screen keeps to (#272, #411): the text roles' sizes, the row's height and inset. */
export type Native = {
  /** Every font size a native text role has; a text of another size breaks the type scale. */
  textSizes: number[];
  rowHeight: number;
  screenPadding: number;
  /** On a list of radio rows, from its end to the screen's other edge (#299). */
  radioListTrailingMargin: number;
  /** From a tool popup's edge to a row's text in it, the native popup's inset (#777). */
  popupInset?: number;
  /** The height two screen-level actions stay within, so they read as one place. */
  actionSpread: number;
};

/** The button levels (ui-kit `buttonId`) and the bar's action (`BAR_ACTION_ID`). */
const SCREEN_ACTIONS = ['button-primary', 'button-destructive', 'bar-action'];

/**
 * The native Settings rules a screen keeps (#411): one button hierarchy, where only a destructive
 * button spans the width, a row action sits in a row and a row holds no other button; the
 * screen-level actions in one place; text only in a native role's size; each list row at the
 * native height, starting at the native inset; a list of radio rows ending at the native radio
 * list's trailing margin (#299); and a caption that is the first part under the title
 * bar starts its box at the bar's bottom line (#416).
 */
export function nativeBreaks(measured: Measured, native: Native): string[] {
  const found: string[] = [];
  const {screen} = measured;
  const content = screen.right - screen.left - 2 * native.screenPadding;
  for (const target of measured.targets) {
    const {kind, name} = target;
    if (!kind?.startsWith('button-')) {
      continue;
    }
    if (kind !== 'button-destructive' && target.width + TOLERANCE >= content) {
      found.push(`button «${name}» spans the width: only a destructive button does; a row's action is an ActionRow`);
    }
    if (kind === 'button-row' && !target.inRow) {
      found.push(`row action «${name}» stands outside a list row`);
    }
    if (kind !== 'button-row' && target.inRow) {
      found.push(`button «${name}» sits in a list row: a row's action is kind «row»`);
    }
  }
  const actions = measured.targets.filter(t => t.kind && SCREEN_ACTIONS.includes(t.kind));
  for (const a of actions) {
    for (const b of actions) {
      if (a !== b && a.box.top < b.box.top && b.box.top - a.box.bottom > native.actionSpread) {
        found.push(`screen actions «${a.name}» and «${b.name}» stand apart: put them in one place`);
      }
    }
  }
  const sizes = native.textSizes.map(size => size.toFixed(1));
  for (const text of measured.texts) {
    if (!native.textSizes.some(size => Math.abs(size - text.fontSize) <= TOLERANCE)) {
      found.push(
        `text «${text.text.slice(0, 60)}» is ${text.fontSize} units, no native text role (${sizes.join(', ')})`,
      );
    }
  }
  for (const row of measured.rows) {
    if (row.box.bottom - row.box.top + TOLERANCE < native.rowHeight) {
      found.push(`row «${row.name.slice(0, 40)}» is under the native row height ${native.rowHeight}`);
    }
    // A module's row keeps one fixed height in every state, so a pass never moves the page (#774).
    if (row.name === MODULE_ROW_ID && row.box.bottom - row.box.top > native.rowHeight + TOLERANCE) {
      found.push(`module row is ${Math.round(row.box.bottom - row.box.top)} units, over its fixed height ${native.rowHeight}`);
    }
    const inset = row.popup ? (native.popupInset ?? native.screenPadding) : native.screenPadding;
    if (Math.abs(row.box.left - ((row.popup ?? row.pane ?? screen).left + inset)) > TOLERANCE) {
      found.push(`row «${row.name.slice(0, 40)}» starts off the native inset ${inset}`);
    }
  }
  for (const list of measured.radioLists) {
    const margin = screen.right - list.box.right;
    if (Math.abs(margin - native.radioListTrailingMargin) > TOLERANCE) {
      found.push(
        `radio list «${list.name.slice(0, 40)}» ends ${margin} from the edge, not the native ${native.radioListTrailingMargin}`,
      );
    }
  }
  found.push(...firstCaptionBreaks(measured));
  return found;
}

/**
 * A caption that is the first part under a title bar, with no row or text between them, whose box
 * does not start at the bar's bottom line, as the native Settings caption does (#416).
 */
export function firstCaptionBreaks({bars, captions, rows, texts}: Measured): string[] {
  return bars.flatMap(bar => {
    const first = captions
      .filter(caption => caption.box.bottom > bar.box.bottom + TOLERANCE)
      .sort((a, b) => a.box.top - b.box.top)[0];
    if (!first) {
      return [];
    }
    // The caption's own text lies inside its box, so it never counts as a part above it.
    const between = [...rows.map(row => row.box), ...texts.filter(text => !text.bar).map(text => text.glyphs)].some(
      part => part.top + TOLERANCE >= bar.box.bottom && part.bottom - TOLERANCE <= first.box.top,
    );
    const off = Math.abs(first.box.top - bar.box.bottom);
    return !between && off > TOLERANCE
      ? [`caption «${first.name}» starts ${Math.round(off)} units off the title bar's bottom: its box starts at the bar`]
      : [];
  });
}

/** The WCAG contrast of two colours, `#rrggbb` or `rgb(r, g, b)`, rounded to two places (#575). */
export function contrastRatio(first: string, second: string): number {
  const channels = (colour: string) =>
    colour.startsWith('#')
      ? [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16))
      : (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const luminance = (colour: string) => {
    const [r, g, b] = channels(colour).map(v => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [luminance(first), luminance(second)].sort((x, y) => y - x);
  return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
}

/**
 * The screen-layout rules (owner, 2026-11-28): a list of rows pages and never ends inside a row
 * (#548), a control fixed under a list never lies over a row (#578), an image sits centred in its
 * ui-kit MediaFrame and none is sized by aspectRatio (#576), a choice row's radio ends at its list's end
 * as the native one does (owner D112, #546), no text falls under the contrast floor (#575), and no
 * button's label wraps to a second line (#543).
 * Measured before any scroll: a scroll view's rows are judged as the person first sees them.
 */
export function layoutBreaks(measured: Measured, {textContrast}: LayoutLimits): string[] {
  const found: string[] = [];
  for (const row of measured.rows) {
    if (row.clip && overlap(row.box, row.clip) && outside(row.box, row.clip)) {
      found.push(`list ends inside row «${row.name.slice(0, 40)}»: page the list with ui-kit's PagedList (#548)`);
    }
  }
  for (const scroll of measured.scrolled ?? []) {
    if (scroll.rows > 0) {
      found.push(`${scroll.name} scrolls past its end, holding ${scroll.rows} rows: page them with ui-kit's PagedList or PagedColumn (#548)`);
    }
  }
  for (const target of measured.targets) {
    // An open popup's targets stand over the page's rows by design (#777).
    if (target.bar || target.inRow || target.popup || target.kind === 'list-row') {
      continue;
    }
    const under = measured.rows.find(row => overlap(target.box, row.box) && !sameBox(target.box, row.box));
    if (under) {
      found.push(`«${target.name}» lies over row «${under.name.slice(0, 40)}»: keep fixed controls under the list (#578)`);
    }
  }
  for (const {name, box, frame} of measured.media ?? []) {
    const across = Math.abs(box.left - frame.left - (frame.right - box.right));
    const down = Math.abs(box.top - frame.top - (frame.bottom - box.bottom));
    if (across > 2 * TOLERANCE || down > 2 * TOLERANCE) {
      found.push(`image «${name}» sits off-centre in its frame, ${Math.round(across)} across and ${Math.round(down)} down (#576)`);
    }
  }
  for (const image of measured.looseImages ?? []) {
    found.push(`image «${image.name}» sizes its box by aspectRatio, which the device lays out at the leading edge: show it in ui-kit's MediaFrame (#576)`);
  }
  for (const ring of measured.rings ?? []) {
    const off = ring.list.right - ring.box.right;
    if (Math.abs(off) > TOLERANCE) {
      found.push(`radio of «${ring.name.slice(0, 40)}» ends ${Math.round(off)} units before its list's end (#546)`);
    }
  }
  for (const text of measured.texts) {
    if (text.contrast !== undefined && text.contrast + 0.005 < textContrast) {
      found.push(`text «${text.text.slice(0, 60)}» is ${text.contrast}:1, under the floor ${textContrast}:1 (#575)`);
    }
  }
  for (const text of measured.texts) {
    if (text.button && (text.lines ?? 1) > 1) {
      found.push(`button «${text.button.slice(0, 40)}» wraps its label to ${text.lines} lines: widen the button or shorten the label (#543)`);
    }
  }
  return found;
}

/**
 * The pages of one screen the renders turn to, at most: a safety cap only, high above any screen's
 * pages, so every page is checked; a screen that still has a next page there breaks, never stops
 * unchecked (#645, when a cap of 6 left Smart Pen's pages 7 to 9 unseen).
 */
export const MAX_PAGES = 20;

/** The break of a screen whose next arrow still acts on page `shown`, the cap: none below it. */
export function pageCapBreaks(shown: number, nextRemains: boolean, cap = MAX_PAGES): string[] {
  return shown >= cap && nextRemains ? [`pages go on past page ${cap}, the most the renders turn to: page them shorter or raise MAX_PAGES`] : [];
}

/**
 * A control the person presses while typing stays above the keyboard (#567): the target named
 * `name` must be on the screen and end over the `keyboard` height at its bottom.
 */
export function keyboardBreaks(measured: Pick<Measured, 'screen' | 'targets'>, name: string, keyboard: number): string[] {
  const found = measured.targets.filter(target => target.name === name);
  if (!found.length) {
    return [`«${name}» is not on the screen, so the keyboard check proves nothing (#567)`];
  }
  const top = measured.screen.bottom - keyboard;
  return found.some(target => target.box.bottom > top) ? [`«${name}» is under the keyboard (#567)`] : [];
}
