import {
  PluginCommAPI,
  PluginDocAPI,
  PluginFileAPI,
  PluginManager,
  PluginNoteAPI,
} from 'sn-plugin-lib';
import * as lasso from '../src/official';
import * as note from '../src/official';
import * as page from '../src/official';
import * as plugin from '../src/official';
import {THROWN_CODE} from '../src/official';
import {textBoxFields} from '../src/official/elements';
import {REGISTRY} from '../src/registry.generated';

const sdkFailure = {success: false, error: {code: 904, message: 'no lasso'}};
const success = (result: unknown) => ({success: true, result});
const mocked = (fn: unknown) => fn as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
  // A write on the open page saves the note first (#524); openPage.test.ts covers a failed save.
  mocked(PluginNoteAPI.saveCurrentNote).mockResolvedValue(success(true));
});

/**
 * Wrappers over calls that answer with the SDK's {success, result, error} shape, each with the
 * arguments it must hand the SDK call (#302).
 */
const responseCalls: [string, jest.Mock, () => Promise<unknown>, unknown, unknown[]][] = [
  [
    'getLassoElements',
    mocked(PluginCommAPI.getLassoElements),
    () => lasso.getLassoElements(),
    [],
    [],
  ],
  [
    'getLassoRect',
    mocked(PluginCommAPI.getLassoRect),
    () => lasso.getLassoRect(),
    {left: 1},
    [],
  ],
  [
    'setLassoBoxState',
    mocked(PluginCommAPI.setLassoBoxState),
    () => lasso.setLassoBoxState(lasso.LASSO_BOX.remove),
    true,
    [lasso.LASSO_BOX.remove],
  ],
  [
    'insertGeometry',
    mocked(PluginCommAPI.insertGeometry),
    () => page.insertGeometry({type: 'GEO_circle'}),
    true,
    [{type: 'GEO_circle'}],
  ],
  [
    'deletePageElements',
    mocked(PluginCommAPI.deletePageElements),
    () => page.deletePageElements([3], 4),
    true,
    [[3], 4, null],
  ],
  [
    'setLassoTitle',
    mocked(PluginNoteAPI.setLassoTitle),
    () => note.setLassoTitle(note.TITLE_STYLE.shadow),
    true,
    [{style: note.TITLE_STYLE.shadow}],
  ],
  [
    'resizeLassoRect',
    mocked(PluginCommAPI.resizeLassoRect),
    () => lasso.resizeLassoRect({left: 0, top: 10, right: 1404, bottom: 90}),
    true,
    [{left: 0, top: 10, right: 1404, bottom: 90}],
  ],
  [
    'saveStickerByLasso',
    mocked(PluginCommAPI.saveStickerByLasso),
    () => lasso.saveStickerByLasso('/plugin/collection-1.sticker'),
    true,
    ['/plugin/collection-1.sticker'],
  ],
  [
    'recognizeElements',
    mocked(PluginCommAPI.recognizeElements),
    () => lasso.recognizeElements([], {width: 1, height: 1}),
    'soup',
    [[], {width: 1, height: 1}],
  ],
  [
    'insertImage',
    mocked(PluginNoteAPI.insertImage),
    () => note.insertImage('/a.png'),
    true,
    ['/a.png'],
  ],
  [
    'insertText',
    mocked(PluginNoteAPI.insertText),
    () =>
      note.insertText({
        text: 'fruto',
        rect: {left: 1, top: 2, right: 3, bottom: 4},
        fontSize: 32,
      }),
    true,
    [textBoxFields({text: 'fruto', rect: {left: 1, top: 2, right: 3, bottom: 4}, fontSize: 32})],
  ],
  [
    'getCurrentFilePath',
    mocked(PluginCommAPI.getCurrentFilePath),
    () => page.getCurrentFilePath(),
    '/Note/a.note',
    [],
  ],
  [
    'getCurrentPageNum',
    mocked(PluginCommAPI.getCurrentPageNum),
    () => page.getCurrentPageNum(),
    0,
    [],
  ],
  [
    'getCurrentTotalPages (#862)',
    mocked(PluginDocAPI.getCurrentTotalPages),
    () => page.getCurrentTotalPages(),
    5,
    [],
  ],
  [
    'jumpToPage (#602)',
    mocked(PluginCommAPI.jumpToPage),
    () => page.jumpToPage(3),
    true,
    [3],
  ],
  [
    'getPageSize',
    mocked(PluginFileAPI.getPageSize),
    () => page.getPageSize('/Note/a.note', 2),
    {width: 1920, height: 2560},
    ['/Note/a.note', 2],
  ],
  [
    'insertElements by path (#312)',
    mocked(PluginFileAPI.insertElements),
    () => page.insertElements('/Note/a.note', 1, []),
    true,
    ['/Note/a.note', 1, []],
  ],
  [
    'modifyElements by path (#312)',
    mocked(PluginFileAPI.modifyElements),
    () => page.modifyElements('/Note/a.note', 1, []),
    [3],
    ['/Note/a.note', 1, []],
  ],
  [
    'deleteElements by path (#312)',
    mocked(PluginFileAPI.deleteElements),
    () => page.deleteElements('/Note/a.note', 1, [3]),
    true,
    ['/Note/a.note', 1, [3]],
  ],
  [
    'removeNotePage (#312)',
    mocked(PluginFileAPI.removeNotePage),
    () => page.removeNotePage('/Note/a.note', 1),
    true,
    ['/Note/a.note', 1],
  ],
  [
    'insertKeyWord by path (#346)',
    mocked(PluginFileAPI.insertKeyWord),
    () => page.insertKeyWord('/Note/a.note', 1, 'plan'),
    true,
    ['/Note/a.note', 1, 'plan'],
  ],
  [
    'deleteKeyWord by path, its index from 0 handed to the SDK from 1 (#346)',
    mocked(PluginFileAPI.deleteKeyWord),
    () => page.deleteKeyWord('/Note/a.note', 1, 0),
    true,
    ['/Note/a.note', 1, 1],
  ],
  [
    'getNoteTotalPageNum (#312)',
    mocked(PluginFileAPI.getNoteTotalPageNum),
    () => page.getNoteTotalPageNum('/Note/a.note'),
    3,
    ['/Note/a.note'],
  ],
];

describe('getPageKeyWords (#346)', () => {
  it('reads one page and answers the texts in the SDK order', async () => {
    mocked(PluginFileAPI.getKeyWords).mockResolvedValue(success([{keyword: 'plan', index: 1}, {keyword: 'idea', index: 2}]));
    expect(await page.getPageKeyWords('/Note/a.note', 2)).toEqual({ok: true, value: ['plan', 'idea']});
    expect(PluginFileAPI.getKeyWords).toHaveBeenCalledWith('/Note/a.note', [2]);
  });

  it('fails on an answer with no list, never an empty page', async () => {
    mocked(PluginFileAPI.getKeyWords).mockResolvedValue(success(null));
    expect(await page.getPageKeyWords('/Note/a.note', 2)).toMatchObject({ok: false, code: THROWN_CODE});
  });
});

describe.each(responseCalls)('%s', (_name, sdkCall, wrapper, value, args) => {
  it('returns the value on success', async () => {
    sdkCall.mockResolvedValue(success(value));
    expect(await wrapper()).toEqual({ok: true, value});
  });

  it('hands its arguments to the SDK call, once', async () => {
    sdkCall.mockResolvedValue(success(value));
    await wrapper();
    expect(sdkCall).toHaveBeenCalledTimes(1);
    expect(sdkCall).toHaveBeenCalledWith(...args);
  });

  it('keeps the SDK error code', async () => {
    sdkCall.mockResolvedValue(sdkFailure);
    expect(await wrapper()).toEqual({
      ok: false,
      code: 904,
      message: 'no lasso',
    });
  });

  it('turns a thrown error into a failure', async () => {
    sdkCall.mockRejectedValue(new Error('bridge down'));
    expect(await wrapper()).toEqual({
      ok: false,
      code: THROWN_CODE,
      message: 'bridge down',
    });
  });
});

describe('Headings calls (#252)', () => {
  it('passes the title style as the SDK params object', async () => {
    mocked(PluginNoteAPI.setLassoTitle).mockResolvedValue(success(true));
    await note.setLassoTitle(note.TITLE_STYLE.black);
    expect(PluginNoteAPI.setLassoTitle).toHaveBeenCalledWith({style: 1});
  });

  it('numbers the styles as the SDK does, 0 removing the title', () => {
    expect(note.TITLE_STYLE).toEqual({none: 0, black: 1, lightGrey: 2, darkGrey: 3, shadow: 4});
  });

  it('maps each Heading level to its own native style, level 1 the strongest (#252, #345)', () => {
    expect(note.HEADING_LEVELS.map(note.headingStyle)).toEqual([
      note.TITLE_STYLE.black,
      note.TITLE_STYLE.lightGrey,
      note.TITLE_STYLE.darkGrey,
      note.TITLE_STYLE.shadow,
    ]);
  });

  it('writes each level as the band Ink Pages reads for it, so one map serves both (#1029)', () => {
    // The TITLESTYLE each SDK style wrote on the Manta [measured, 2026-12-29, #1029].
    const written: Record<number, string> = {
      [note.TITLE_STYLE.black]: '1000254',
      [note.TITLE_STYLE.lightGrey]: '1157254',
      [note.TITLE_STYLE.darkGrey]: '1201000',
      [note.TITLE_STYLE.shadow]: '1000000',
    };
    expect(note.HEADING_LEVELS.map(level => written[note.headingStyle(level)])).toEqual(
      REGISTRY.notefileFormatVersions.headingStyles,
    );
  });

  it('reads an element\'s place by its own rect, or by its points (#345)', async () => {
    const rect = {left: 1, top: 2, right: 30, bottom: 40};
    await expect(note.elementBounds({picture: {rect}})).resolves.toEqual({ok: true, value: rect});
    await expect(note.elementBounds({textBox: {textRect: rect}})).resolves.toEqual({ok: true, value: rect});
    await expect(note.elementBounds({geometry: {points: [{x: 10, y: 20}, {x: 50, y: 5}]}})).resolves.toEqual({
      ok: true,
      value: {left: 10, top: 5, right: 50, bottom: 20},
    });
  });

  it('passes the page rect to resizeLassoRect unchanged', async () => {
    const rect = {left: 0, top: 10, right: 1404, bottom: 90};
    mocked(PluginCommAPI.resizeLassoRect).mockResolvedValue(success(true));
    await lasso.resizeLassoRect(rect);
    expect(PluginCommAPI.resizeLassoRect).toHaveBeenCalledWith(rect);
  });
});

describe('plain-value calls', () => {
  it('unregisters a button, and fails on a false answer or a throw (#115)', async () => {
    mocked(PluginManager.unregisterButton).mockResolvedValue(true);
    expect(await plugin.unregisterButton(400)).toEqual({ok: true, value: true});
    mocked(PluginManager.unregisterButton).mockResolvedValue(false);
    expect((await plugin.unregisterButton(400)).ok).toBe(false);
    mocked(PluginManager.unregisterButton).mockRejectedValue(new Error('gone'));
    expect((await plugin.unregisterButton(400)).ok).toBe(false);
  });

  it('refuses a button name that breaks the button kinds, before the host is asked (#666)', async () => {
    mocked(PluginManager.registerButton).mockClear();
    mocked(PluginManager.registerButton).mockResolvedValue(true);
    expect(await plugin.registerButton(1, ['NOTE'], {id: 1, name: 'Receive…', showType: plugin.SHOW_FULL_VIEW})).toEqual({ok: true, value: true});
    expect(await plugin.registerButton(2, ['NOTE'], {id: 2, name: 'Choose Image…', showType: plugin.SHOW_NO_VIEW}, {opensView: true})).toEqual({ok: true, value: true});
    expect(await plugin.registerButton(1, ['NOTE'], {id: 3, name: 'Send Page', showType: plugin.SHOW_NO_VIEW})).toEqual({ok: true, value: true});
    expect(PluginManager.registerButton).toHaveBeenCalledTimes(3);
    mocked(PluginManager.registerButton).mockClear();
    for (const [name, showType] of [['Receive', plugin.SHOW_FULL_VIEW], ['Send Page…', plugin.SHOW_NO_VIEW], ['Settings…', plugin.SHOW_FULL_VIEW], ['Settings', plugin.SHOW_NO_VIEW]] as const) {
      const result = await plugin.registerButton(1, ['NOTE'], {id: 9, name, showType});
      expect(result.ok).toBe(false);
    }
    expect(PluginManager.registerButton).not.toHaveBeenCalled();
  });

  it('reads permissions as granted or not', async () => {
    mocked(PluginManager.hasPermission).mockResolvedValue(1);
    expect(await plugin.hasPermission(plugin.PERMISSION_INTERNET)).toEqual({
      ok: true,
      value: true,
    });
    mocked(PluginManager.hasPermission).mockResolvedValue(0);
    expect(await plugin.hasPermission(plugin.PERMISSION_INTERNET)).toEqual({
      ok: true,
      value: false,
    });
  });

  it('reads the always-allowed answer 2 as granted (#34)', async () => {
    mocked(PluginManager.hasPermission).mockResolvedValue(2);
    expect(await plugin.hasPermission(plugin.PERMISSION_INTERNET)).toEqual({
      ok: true,
      value: true,
    });
  });

  it('passes the permission answer through', async () => {
    mocked(PluginManager.requestPermission).mockResolvedValue(2);
    expect(
      await plugin.requestPermission(plugin.PERMISSION_FILE_WRITE),
    ).toEqual({
      ok: true,
      value: 2,
    });
  });

  it('fails when the plugin directory is missing', async () => {
    mocked(PluginManager.getPluginDirPath).mockResolvedValue(null);
    expect((await plugin.getPluginDirPath()).ok).toBe(false);
    mocked(PluginManager.getPluginDirPath).mockResolvedValue('/data/plugins/x');
    expect(await plugin.getPluginDirPath()).toEqual({
      ok: true,
      value: '/data/plugins/x',
    });
  });

  it('reports a view that cannot close', async () => {
    mocked(PluginManager.closePluginView).mockRejectedValue(
      new Error('no view'),
    );
    expect((await plugin.closePluginView()).ok).toBe(false);
  });
});

describe('numeric answers (#23)', () => {
  it('fails instead of reporting NaN when the host answers nothing', async () => {
    mocked(PluginManager.requestPermission).mockResolvedValue(undefined);
    expect(
      (await plugin.requestPermission(plugin.PERMISSION_INTERNET)).ok,
    ).toBe(false);
    mocked(PluginManager.hasPermission).mockResolvedValue(null);
    expect((await plugin.hasPermission(plugin.PERMISSION_INTERNET)).ok).toBe(
      false,
    );
  });
});

describe('the editor helper calls (#312)', () => {
  const rect = {left: 100, top: 200, right: 300, bottom: 400};

  it('reads one element by its number, and an empty answer is a failure', async () => {
    mocked(PluginFileAPI.getElement).mockResolvedValue(success({type: 500}));
    expect(await page.getElement('/Note/a.note', 0, 4)).toEqual({ok: true, value: {type: 500}});
    expect(PluginFileAPI.getElement).toHaveBeenCalledWith('/Note/a.note', 0, 4);
    mocked(PluginFileAPI.getElement).mockResolvedValue(success(null));
    expect(await page.getElement('/Note/a.note', 0, 4)).toMatchObject({ok: false, message: 'page 0 has no element 4'});
  });

  it("places a picture's and a text box's rect", async () => {
    const picture = {type: 200, picture: {rect: {left: 0, top: 0, right: 1, bottom: 1}}};
    expect(await page.placeElement(picture, 0, rect)).toEqual({ok: true, value: {type: 200, pageNum: 0, picture: {rect}}});
    const text = {type: 500, textBox: {textRect: {left: 0, top: 0, right: 1, bottom: 1}}};
    expect(await page.placeElement(text, 0, rect)).toEqual({ok: true, value: {type: 500, pageNum: 0, textBox: {textRect: rect}}});
  });

  it("writes a text box's style fields, each left out the host's default (#404)", () => {
    const box = {text: 'x', rect, fontSize: 40};
    expect(note.textBoxFields(box)).toMatchObject({fontPath: null, textAlign: 0, textBold: 0, textItalics: 0});
    expect(note.textBoxFields({...box, style: {bold: true, italic: true, align: 'right', fontPath: '/f.ttf'}})).toMatchObject({fontPath: '/f.ttf', textAlign: 2, textBold: 1, textItalics: 1});
    const stored = {type: 500, textBox: {textRect: rect, textContentFull: 'old', fontSize: 40, textBold: 1, textAlign: 1}};
    expect(page.retextElement(structuredClone(stored), 'new', 40)).toMatchObject({value: {textBox: {textBold: 1, textAlign: 1}}});
    expect(page.restyleElement(structuredClone(stored), {italic: true})).toMatchObject({value: {textBox: {textBold: 0, textAlign: 0, textItalics: 1, fontPath: null}}});
    expect(page.restyleElement({type: 0}, {bold: true})).toMatchObject({ok: false, message: 'the element is not a text box'});
  });

  it("sets a text box's text and font size, and refuses any other element (#264)", () => {
    const text = {type: 500, textBox: {textRect: rect, textContentFull: 'old', fontSize: 40}};
    expect(page.retextElement(text, 'new\nline', 48)).toEqual({ok: true, value: {type: 500, textBox: {textRect: rect, textContentFull: 'new\nline', fontSize: 48}}});
    expect(page.retextElement({type: 0}, 'x', 40)).toMatchObject({ok: false, message: 'the element is not a text box'});
  });

  it("sets a stroke's and a shape's pen colour and thickness, and refuses any other element (#510)", () => {
    expect(page.restrokeElement({type: 0, stroke: {penColor: 0}, thickness: 400}, 1, {penColor: 157})).toEqual({ok: true, value: {type: 0, stroke: {penColor: 157}, thickness: 400, pageNum: 1}});
    expect(page.restrokeElement({type: 700, geometry: {penColor: 0, penWidth: 400}}, 0, {thickness: 800})).toEqual({ok: true, value: {type: 700, geometry: {penColor: 0, penWidth: 800}, pageNum: 0}});
    expect(page.restrokeElement({type: 500, textBox: {}}, 0, {thickness: 800})).toMatchObject({ok: false, message: 'the element is not a stroke or a shape'});
  });

  it("reads a stroke's and a shape's pen colour and thickness, and none of any other element (#877)", () => {
    expect(page.elementPen({type: 0, stroke: {penColor: 157}, thickness: 400})).toEqual({penColor: 157, thickness: 400});
    expect(page.elementPen({type: 700, geometry: {penColor: 0, penWidth: 800}})).toEqual({penColor: 0, thickness: 800});
    expect(page.elementPen({type: 500, textBox: {}})).toBeNull();
    expect(page.elementPen({type: 200, picture: {}})).toBeNull();
    expect(page.elementPen({type: 0, stroke: {}, thickness: 400})).toBeNull();
  });

  it('gives a restyled element its page number, as an open note reads -1, which the modify refuses (#510)', () => {
    expect(page.restrokeElement({type: 0, stroke: {penColor: 0}, thickness: 400, pageNum: -1}, 2, {thickness: 2000})).toMatchObject({ok: true, value: {pageNum: 2, thickness: 2000}});
  });

  it("maps a stroke's points from their bounds to the rect, in one setRange", async () => {
    const setRange = jest.fn(async () => true);
    const points = [{x: 0, y: 0}, {x: 10, y: 20}];
    const stroke = {type: 0, stroke: {points: {size: async () => 2, getRange: async () => points, setRange}}};
    expect((await page.placeElement(stroke, 0, rect)).ok).toBe(true);
    expect(setRange).toHaveBeenCalledWith(0, 2, [{x: 100, y: 200}, {x: 300, y: 400}]);
  });

  it("moves a stroke's stored outline with its points, so the lasso finds it at its new place (#325)", async () => {
    const points = {size: async () => 2, getRange: async () => [{x: 0, y: 0}, {x: 10, y: 20}], setRange: jest.fn(async () => true)};
    const ring = [{x: 0.5, y: 0}, {x: 10, y: 20}];
    const setRange = jest.fn(async () => true);
    const stroke = {type: 0, contoursSrc: {size: async () => 1, getRange: async () => [ring], setRange}, stroke: {points}};
    expect((await page.placeElement(stroke, 0, rect)).ok).toBe(true);
    expect(setRange).toHaveBeenCalledWith(0, 1, [[{x: 110, y: 200}, {x: 300, y: 400}]]);
    setRange.mockResolvedValue(false);
    expect(await page.placeElement(stroke, 0, rect)).toMatchObject({ok: false, message: 'setRange did not write the outline'});
  });

  it("moves a stroke's stored box with its points, which a modify of the open note keeps as sent (#452)", async () => {
    const points = {size: async () => 2, getRange: async () => [{x: 0, y: 0}, {x: 10, y: 20}], setRange: jest.fn(async () => true)};
    const box = {up_left_point_x: -1, up_left_point_y: -1, down_right_point_x: 11, down_right_point_y: 21, predict_name: 'others'};
    const stroke = {type: 0, recognizeResult: box, stroke: {points}};
    expect((await page.placeElement(stroke, 0, rect)).ok).toBe(true);
    expect(stroke.recognizeResult).toEqual({up_left_point_x: 80, up_left_point_y: 190, down_right_point_x: 320, down_right_point_y: 410, predict_name: 'others'});
    const unboxed = {type: 0, recognizeResult: null, stroke: {points}};
    expect(await page.placeElement(unboxed, 0, rect)).toMatchObject({ok: true, value: {recognizeResult: null}});
  });

  describe('a rect of the size of the stored box is a move, which keeps the size (#1033)', () => {
    type Box = {up_left_point_x: number; up_left_point_y: number; down_right_point_x: number; down_right_point_y: number};
    const MOVES = 10;
    /** The frame a client reads, moved, as the Ink Pages extension sends a move. */
    const movedFrame = (box: Box, dx: number, dy: number) => ({
      left: box.up_left_point_x + dx,
      top: box.up_left_point_y + dy,
      right: box.down_right_point_x + dx,
      bottom: box.down_right_point_y + dy,
    });
    const moveTenTimes = async (element: {recognizeResult: Box}) => {
      for (let move = 0; move < MOVES; move += 1) {
        expect((await page.placeElement(element, 0, movedFrame(element.recognizeResult, 7, -3))).ok).toBe(true);
      }
    };
    /** The box of ink from 100, 200 to 128, 240, two pixels around it for the pen's width. */
    const inkBox = (): Box => ({up_left_point_x: 98, up_left_point_y: 198, down_right_point_x: 130, down_right_point_y: 242});
    const movedBox = {up_left_point_x: 168, up_left_point_y: 168, down_right_point_x: 200, down_right_point_y: 212};

    /** A stroke whose points and outline keep what is written, as the tablet does between two moves. */
    const inkStroke = () => {
      let points = [{x: 100, y: 200}, {x: 113, y: 231}, {x: 128, y: 240}];
      let rings = [[{x: 98.25, y: 198.5}, {x: 129.75, y: 241.5}]];
      return {
        type: 0,
        recognizeResult: inkBox(),
        contoursSrc: {size: async () => rings.length, getRange: async () => rings, setRange: async (_from: number, _to: number, values: typeof rings) => ((rings = values), true)},
        stroke: {points: {size: async () => points.length, getRange: async () => points, setRange: async (_from: number, _to: number, values: typeof points) => ((points = values), true)}},
        read: () => ({points, rings}),
      };
    };

    it('moves a stroke ten times with its points, outline and box', async () => {
      const stroke = inkStroke();
      await moveTenTimes(stroke);
      expect(stroke.read()).toEqual({
        points: [{x: 170, y: 170}, {x: 183, y: 201}, {x: 198, y: 210}],
        rings: [[{x: 168.25, y: 168.5}, {x: 199.75, y: 211.5}]],
      });
      expect(stroke.recognizeResult).toEqual(movedBox);
    });

    it('still sizes a stroke to a rect of another size', async () => {
      const stroke = inkStroke();
      expect((await page.placeElement(stroke, 0, {left: 100, top: 200, right: 156, bottom: 280})).ok).toBe(true);
      expect(stroke.read().points).toEqual([{x: 100, y: 200}, {x: 126, y: 262}, {x: 156, y: 280}]);
    });

    it.each(['straightLine', 'GEO_polygon'])('moves a %s ten times', async type => {
      const shape = {type: 700, recognizeResult: inkBox(), geometry: {type, points: [{x: 100, y: 200}, {x: 128, y: 240}]}};
      await moveTenTimes(shape);
      expect(shape.geometry.points).toEqual([{x: 170, y: 170}, {x: 198, y: 210}]);
      expect(shape.recognizeResult).toEqual(movedBox);
    });

    it.each([
      ['GEO_circle', 20],
      ['GEO_ellipse', 14.5],
    ])('moves a %s ten times with its radii', async (type, minor) => {
      const shape = {
        type: 700,
        recognizeResult: inkBox(),
        geometry: {type, points: [], ellipseCenterPoint: {x: 114, y: 220}, ellipseMajorAxisRadius: 20, ellipseMinorAxisRadius: minor, ellipseAngle: 0},
      };
      await moveTenTimes(shape);
      expect(shape.geometry).toMatchObject({type, ellipseCenterPoint: {x: 184, y: 190}, ellipseMajorAxisRadius: 20, ellipseMinorAxisRadius: minor});
      expect(shape.recognizeResult).toEqual(movedBox);
    });
  });

  it('refuses to place an element it cannot move, and a stroke whose write fails', async () => {
    expect((await page.placeElement({type: 700}, 0, rect)).ok).toBe(false);
    const stroke = {type: 0, stroke: {points: {size: async () => 1, getRange: async () => [{x: 1, y: 1}], setRange: async () => false}}};
    expect(await page.placeElement(stroke, 0, rect)).toMatchObject({ok: false, message: 'setRange did not write the points'});
  });

  it("transforms a stroke's points, outline and box through a matrix: a quarter turn (#326)", async () => {
    const setRange = jest.fn(async () => true);
    const points = {size: async () => 2, getRange: async () => [{x: 100, y: 200}, {x: 300, y: 200}], setRange};
    const outline = jest.fn(async () => true);
    const ring = [{x: 100.5, y: 200}];
    const box = {up_left_point_x: 100, up_left_point_y: 190, down_right_point_x: 300, down_right_point_y: 210};
    const stroke = {
      type: 0,
      pageNum: -1,
      contoursSrc: {size: async () => 1, getRange: async () => [ring], setRange: outline},
      recognizeResult: box,
      stroke: {points},
    };
    // A quarter turn clockwise on the page: (x, y) to (1000 - y, x).
    const turned = await page.transformElement(stroke, 3, [0, 1, -1, 0, 1000, 0], {width: 1920, height: 2560});
    expect(turned).toMatchObject({ok: true, value: {pageNum: 3}});
    expect(setRange).toHaveBeenCalledWith(0, 2, [{x: 800, y: 100}, {x: 800, y: 300}]);
    expect(outline).toHaveBeenCalledWith(0, 1, [[{x: 800, y: 100.5}]]);
    expect(stroke.recognizeResult).toEqual({up_left_point_x: 790, up_left_point_y: 100, down_right_point_x: 810, down_right_point_y: 300});
  });

  it('refuses a transform that takes a stroke off the page, before writing, and any element but a stroke (#326)', async () => {
    const setRange = jest.fn(async () => true);
    const stroke = {type: 0, stroke: {points: {size: async () => 1, getRange: async () => [{x: 10, y: 10}], setRange}}};
    const flipped = await page.transformElement(stroke, 0, [-1, 0, 0, 1, 0, 0], {width: 1920, height: 2560});
    expect(flipped).toMatchObject({ok: false, message: 'the transform takes the stroke off the page, to -10, 10'});
    expect(setRange).not.toHaveBeenCalled();
    expect((await page.transformElement({type: 200, picture: {}}, 0, [1, 0, 0, 1, 0, 0], {width: 1920, height: 2560})).ok).toBe(false);
  });

  it('sets pageNum to the page index, as a read answers -1 and a modify below 0 is refused (#312)', async () => {
    const text = {type: 500, pageNum: -1, textBox: {textRect: rect}};
    expect(await page.placeElement(text, 2, rect)).toMatchObject({ok: true, value: {pageNum: 2}});
  });

  it('builds a picture element with its file and rect', async () => {
    mocked(PluginCommAPI.createElement).mockResolvedValue(success({type: 200}));
    expect(await page.buildElement({kind: 'picture', file: '/x/p.png', rect})).toEqual({
      ok: true,
      value: {type: 200, picture: {picturePath: '/x/p.png', rect}},
    });
    expect(PluginCommAPI.createElement).toHaveBeenCalledWith(200);
  });

  it('builds a shape as a geometry element of type 700, with the Geometry fields (#463)', async () => {
    mocked(PluginCommAPI.createElement).mockResolvedValue(success({type: 700}));
    const points = [{x: 10, y: 20}, {x: 300, y: 20}];
    expect(await page.buildElement({kind: 'geometry', shape: 'straightLine', points, ellipse: null, penColor: 0, penWidth: 400})).toEqual({
      ok: true,
      value: {
        type: 700,
        geometry: {
          type: 'straightLine',
          penColor: 0,
          penType: 10,
          penWidth: 400,
          points,
          ellipseCenterPoint: null,
          ellipseMajorAxisRadius: 0,
          ellipseMinorAxisRadius: 0,
          ellipseAngle: 0,
          showLassoAfterInsert: false,
        },
      },
    });
    expect(PluginCommAPI.createElement).toHaveBeenCalledWith(700);
    const circle = {center: {x: 500, y: 600}, major: 100, minor: 100, angle: 0};
    expect(await page.buildElement({kind: 'geometry', shape: 'GEO_circle', points: [], ellipse: circle, penColor: 0x9d, penWidth: 200})).toMatchObject({
      ok: true,
      value: {geometry: {type: 'GEO_circle', points: [], ellipseCenterPoint: {x: 500, y: 600}, ellipseMajorAxisRadius: 100, ellipseMinorAxisRadius: 100}},
    });
  });

  it("places a shape's points and stored box, and a circle sized to a wide rect becomes an ellipse (#463)", async () => {
    const square = [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 10}, {x: 0, y: 10}, {x: 0, y: 0}];
    const box = {up_left_point_x: 0, up_left_point_y: 0, down_right_point_x: 10, down_right_point_y: 10};
    const polygon = {type: 700, geometry: {type: 'GEO_polygon', points: square}, recognizeResult: box};
    expect(await page.placeElement(polygon, 0, rect)).toMatchObject({
      ok: true,
      value: {
        pageNum: 0,
        geometry: {points: [{x: 100, y: 200}, {x: 300, y: 200}, {x: 300, y: 400}, {x: 100, y: 400}, {x: 100, y: 200}]},
        recognizeResult: {up_left_point_x: 100, up_left_point_y: 200, down_right_point_x: 300, down_right_point_y: 400},
      },
    });
    const circle = {
      type: 700,
      geometry: {type: 'GEO_circle', points: [], ellipseCenterPoint: {x: 50, y: 50}, ellipseMajorAxisRadius: 50, ellipseMinorAxisRadius: 50, ellipseAngle: 0},
    };
    expect(await page.placeElement(circle, 0, {left: 100, top: 200, right: 500, bottom: 400})).toMatchObject({
      ok: true,
      value: {geometry: {type: 'GEO_ellipse', ellipseCenterPoint: {x: 300, y: 300}, ellipseMajorAxisRadius: 200, ellipseMinorAxisRadius: 100}},
    });
  });

  it('refuses a shape it cannot place: no points, no radii, or a turned ellipse (#463)', async () => {
    expect(await page.placeElement({type: 700, geometry: {type: 'straightLine', points: []}}, 0, rect)).toMatchObject({ok: false, message: 'the shape has no points'});
    expect(await page.placeElement({type: 700, geometry: {type: 'GEO_circle', ellipseCenterPoint: null}}, 0, rect)).toMatchObject({
      ok: false,
      message: 'the shape has no center or radii',
    });
    const turned = {type: 'GEO_ellipse', ellipseCenterPoint: {x: 50, y: 50}, ellipseMajorAxisRadius: 50, ellipseMinorAxisRadius: 20, ellipseAngle: 30};
    expect(await page.placeElement({type: 700, geometry: turned}, 0, rect)).toMatchObject({
      ok: false,
      message: 'a turned ellipse cannot be moved yet (ellipseAngle 30)',
    });
    const readAsText = {...turned, ellipseAngle: '0'};
    expect((await page.placeElement({type: 700, geometry: readAsText}, 0, rect)).ok).toBe(true);
    expect(await page.placeElement({type: 700, geometry: {...turned, ellipseAngle: 91}}, 0, rect)).toMatchObject({ok: false});
  });

  it('moves a circle stored turned, as Smart Pen draws it, and writes it back at 0 (#459)', async () => {
    // A held circle Smart Pen drew on the Manta read back at this angle, and the move was refused.
    const circle = {type: 'GEO_circle', ellipseCenterPoint: {x: 50, y: 50}, ellipseMajorAxisRadius: 50, ellipseMinorAxisRadius: 50, ellipseAngle: 45.52582931518555};
    expect(await page.placeElement({type: 700, geometry: {...circle}}, 0, {left: 100, top: 200, right: 300, bottom: 400})).toMatchObject({
      ok: true,
      value: {geometry: {type: 'GEO_circle', ellipseCenterPoint: {x: 200, y: 300}, ellipseMajorAxisRadius: 100, ellipseMinorAxisRadius: 100, ellipseAngle: 0}},
    });
    expect(await page.placeElement({type: 700, geometry: {...circle}}, 0, {left: 100, top: 200, right: 500, bottom: 400})).toMatchObject({
      ok: true,
      value: {geometry: {type: 'GEO_ellipse', ellipseMajorAxisRadius: 200, ellipseMinorAxisRadius: 100, ellipseAngle: 0}},
    });
  });

  it('moves an ellipse the tablet stored at about 90 after an insert at 0, writing the angle in the insert convention (#463)', async () => {
    // The value the Manta answered for an ellipse inserted at angle 0 (#463, device round 2).
    const stored = 90.00273895263672;
    const ellipse = {type: 'GEO_ellipse', ellipseCenterPoint: {x: 50, y: 50}, ellipseMajorAxisRadius: 50, ellipseMinorAxisRadius: 20, ellipseAngle: stored};
    expect(await page.placeElement({type: 700, geometry: {...ellipse}}, 0, rect)).toMatchObject({
      ok: true,
      value: {geometry: {ellipseCenterPoint: {x: 200, y: 300}, ellipseMajorAxisRadius: 100, ellipseMinorAxisRadius: 100}},
    });
    // Round 3: writing the read 90.0027 back drew the ellipse turned by 90°; the modify takes the insert's 0.
    const moved = (await page.placeElement({type: 700, geometry: {...ellipse}}, 0, rect)) as {ok: true; value: {geometry: {ellipseAngle: number}}};
    expect(moved.value.geometry.ellipseAngle).toBeCloseTo(stored - 90, 10);
    const unturned = (await page.placeElement({type: 700, geometry: {...ellipse, ellipseAngle: 0}}, 0, rect)) as {ok: true; value: {geometry: {ellipseAngle: number}}};
    expect(unturned.value.geometry.ellipseAngle).toBe(0);
  });
});
