/**
 * The screen-layout render rules (owner, 2026-11-28): a list never ends inside a row and never
 * scrolls its rows (#548), no fixed control lies over a row (#578), an image sits centred in its
 * frame and none is sized by aspectRatio (#576), a choice row's radio ends at its list's end
 * (#546), and no text falls under the contrast floor (#575). Fixtures in layout units, so each rule
 * is shown to fail on the break it names and to pass the shape that keeps it.
 */
import {emptyPageBreaks, layoutBreaks, MAX_PAGES, Measured, meaningOf, pageCapBreaks, repeatedTitleBreaks, settingsPagerBreaks} from '../renders/rules';

const LIMITS = {textContrast: 7};
const box = (left: number, top: number, right: number, bottom: number) => ({left, top, right, bottom});
const page = (extra: Partial<Measured>): Measured => ({
  screen: box(0, 0, 1000, 1400),
  targets: [],
  texts: [],
  scrolls: [],
  bars: [],
  rows: [],
  captions: [],
  radioLists: [],
  ...extra,
});
const target = (name: string, b: ReturnType<typeof box>, extra: object = {}) => ({
  name,
  width: b.right - b.left,
  height: b.bottom - b.top,
  box: b,
  ...extra,
});

describe('layoutBreaks', () => {
  it('passes whole rows, a button under them, a centred picture, a radio at its end and dark text', () => {
    expect(
      layoutBreaks(
        page({
          rows: [{name: 'Sudoku', box: box(27, 100, 973, 186), clip: box(0, 60, 1000, 1200)}],
          targets: [target('Add Page', box(27, 1210, 200, 1280))],
          media: [{name: 'grid', box: box(100, 300, 900, 1100), frame: box(0, 200, 1000, 1200)}],
          rings: [{name: '9 x 9', box: box(900, 120, 931, 151), list: box(27, 100, 931, 400)}],
          texts: [{name: 'a', text: 'Sudoku', fontSize: 21, glyphs: box(27, 110, 200, 140), within: [], contrast: 21}],
        }),
        LIMITS,
      ),
    ).toEqual([]);
  });

  it('fails a list that ends inside a row (#548)', () => {
    expect(
      layoutBreaks(page({rows: [{name: 'Difficulty: Hard', box: box(27, 1150, 973, 1236), clip: box(0, 60, 1000, 1200)}]}), LIMITS),
    ).toEqual(["list ends inside row «Difficulty: Hard»: page the list with ui-kit's PagedList (#548)"]);
  });

  it('fails rows that scroll past their view, and passes a scroll view with none (#548)', () => {
    expect(layoutBreaks(page({scrolled: [{name: 'scroll view «Games»', rows: 16}, {name: 'scroll view «log»', rows: 0}]}), LIMITS)).toEqual([
      "scroll view «Games» scrolls past its end, holding 16 rows: page them with ui-kit's PagedList or PagedColumn (#548)",
    ]);
  });

  it('fails a fixed control over a row, and passes the row itself and a button in it (#578)', () => {
    const row = box(27, 1150, 973, 1236);
    expect(
      layoutBreaks(
        page({
          rows: [{name: 'Medium', box: row}],
          targets: [
            target('Add Page', box(27, 1200, 200, 1270)),
            target('Medium', row, {kind: 'list-row'}),
            target('Check', box(800, 1160, 960, 1226), {inRow: true}),
          ],
        }),
        LIMITS,
      ),
    ).toEqual(['«Add Page» lies over row «Medium»: keep fixed controls under the list (#578)']);
  });

  it('fails an image off-centre in its frame and one sized by aspectRatio (#576)', () => {
    expect(
      layoutBreaks(
        page({
          media: [{name: 'grid', box: box(0, 200, 800, 1000), frame: box(0, 200, 1000, 1000)}],
          looseImages: [{name: 'Solution', box: box(0, 200, 800, 1000)}],
        }),
        LIMITS,
      ),
    ).toEqual([
      'image «grid» sits off-centre in its frame, 200 across and 0 down (#576)',
      "image «Solution» sizes its box by aspectRatio, which the device lays out at the leading edge: show it in ui-kit's MediaFrame (#576)",
    ]);
  });

  it('fails a radio that ends before its list ends (#546)', () => {
    expect(
      layoutBreaks(page({rings: [{name: '6 x 6', box: box(868, 120, 899, 151), list: box(27, 100, 931, 400)}]}), LIMITS),
    ).toEqual(['radio of «6 x 6» ends 32 units before its list\'s end (#546)']);
  });

  it('fails a text under the contrast floor and passes a disabled one, which has no contrast (#575)', () => {
    expect(
      layoutBreaks(
        page({
          texts: [
            {name: 'a', text: 'Faded option', fontSize: 19, glyphs: box(27, 110, 200, 140), within: [], contrast: 4.48},
            {name: 'b', text: 'Disabled', fontSize: 19, glyphs: box(27, 150, 200, 180), within: []},
          ],
        }),
        LIMITS,
      ),
    ).toEqual(['text «Faded option» is 4.48:1, under the floor 7:1 (#575)']);
  });

  it('fails a button label that wraps to a second line, and passes one line and a wrapping caption (#543)', () => {
    const label = (text: string, top: number, extra: object) => ({
      name: text,
      text,
      fontSize: 21,
      glyphs: box(27, top, 150, top + 60),
      within: [],
      contrast: 21,
      ...extra,
    });
    const screen = page({
      texts: [
        label('Show Solution', 110, {lines: 2, button: 'Show Solution'}),
        label('Check', 200, {lines: 1, button: 'Check'}),
        label('A long caption that wraps', 300, {lines: 2}),
      ],
    });
    expect(layoutBreaks(screen, LIMITS)).toEqual([
      'button «Show Solution» wraps its label to 2 lines: widen the button or shorten the label (#543)',
    ]);
  });
});

describe('emptyPageBreaks (#594)', () => {
  const at = (used: number, start: number, room = 800) => ({name: 'paged list', room, used, start, paged: true});

  it('fails a page that uses under half its room when the next part would fit on it', () => {
    // The intro alone on a landscape page: 120 of 800 used, the options' first row starts at 260.
    expect(emptyPageBreaks([at(120, 0), at(790, 260)])).toEqual([
      expect.stringMatching(/^page 1 of paged list uses 120 of 800 units and the next part, 260 high, would fit on it.*\(#594\)$/),
    ]);
  });

  it('passes a page that is over half used, a next part that would not fit, and the last page', () => {
    expect(emptyPageBreaks([at(500, 0), at(790, 100)])).toEqual([]);
    expect(emptyPageBreaks([at(120, 0), at(790, 700)])).toEqual([]);
    expect(emptyPageBreaks([at(790, 0), at(100, 100)])).toEqual([]);
    expect(emptyPageBreaks([at(100, 0)])).toEqual([]);
  });
});

describe('settingsPagerBreaks (#715)', () => {
  const list = (paged: boolean, settings?: boolean) => ({name: 'Sync', room: 800, used: 700, start: 0, paged, settings});

  it('fails a Settings page that pages', () => {
    expect(settingsPagerBreaks([list(true, true)])).toEqual([expect.stringMatching(/^the Settings page Sync pages: .*\(#715\)$/)]);
  });

  it('asks for fewer sections when the list of sections pages, not more (#717, #738)', () => {
    expect(settingsPagerBreaks([{...list(true, true), sections: true}])).toEqual([expect.stringMatching(/^the list of Settings sections pages: show fewer sections/)]);
  });

  it('passes a Settings page that fits, and a paged list outside Settings', () => {
    expect(settingsPagerBreaks([list(false, true)])).toEqual([]);
    expect(settingsPagerBreaks([list(true, false), list(true)])).toEqual([]);
  });
});

describe('the pages the renders turn to (#645)', () => {
  it('turns well past Smart Pen\'s nine pages, which a cap of 6 left unchecked', () => {
    expect(MAX_PAGES).toBeGreaterThanOrEqual(20);
    expect(pageCapBreaks(9, true)).toEqual([]);
  });

  it('breaks a screen whose next arrow still acts at the cap, never stopping silently', () => {
    expect(pageCapBreaks(MAX_PAGES, true)).toHaveLength(1);
    expect(pageCapBreaks(MAX_PAGES, false)).toEqual([]);
    expect(pageCapBreaks(6, true, 6)[0]).toContain('past page 6');
  });
});

describe('repeatedTitleBreaks (#715)', () => {
  it('fails a caption that repeats the bar title, plural and case aside', () => {
    expect(repeatedTitleBreaks([{bar: ['Sample Tool', 'Style'], captions: ['Styles']}])).toEqual([
      expect.stringMatching(/^the Settings caption «Styles» repeats the title bar: .*\(#715\)$/),
    ]);
  });

  it('passes captions that name groups other than the page', () => {
    expect(repeatedTitleBreaks([{bar: ['Sample Tool', 'General'], captions: ['Modules', 'Storage']}])).toEqual([]);
  });
});

describe('meaningOf (#715)', () => {
  it('reads a plural in «ies» and in «s» as its singular', () => {
    expect(meaningOf('Entries')).toBe(meaningOf('Entry'));
    expect(meaningOf(' Styles ')).toBe(meaningOf('style'));
  });
});
