/**
 * Ink Pages' tablet helper (#312): the action `edit` that inkctl sends through the
 * action channel of #283 with no screen tap. A request names one note in `Note/` and 1 to
 * LIMITS.operations operations, run in order; the first that fails stops the rest, and the answer
 * names it. Every answer carries `openNote`, the open note's path, for the Mac's open-note guard.
 *
 * Routes: on the note open on screen, elements go through the open-note calls, so the tablet's next
 * save keeps them; a page insert or removal saves the open note first, as an insert on an unsaved
 * open note drops its newest ink (#263). On any other note, the file API by path.
 *
 * An edit that carries an id runs once (#888): `ledger.ts` keeps the id and the answer, so a repeat
 * gets that answer, and the action `edit-result` tells what became of an id.
 */
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {
  ACTION_FAILED,
  ActionRefused,
  GEOMETRY_SHAPES,
  GEOMETRY_TYPE,
  type GeometryShape,
  MAX_STROKE_POINTS,
  PICTURE_TYPE,
  pluginDataFolder,
  SHARED_ROOT,
  type ActionResult,
  STROKE_TYPE,
  TEXT_ALIGNS,
  TEXT_TYPE,
  type EditRect,
  HEADING_LEVELS,
  headingStyle,
  type HeadingLevel,
  type TextStyle,
  type Matrix,
  TITLE_STYLE,
  type TitleStyle,
  type NewElement,
  type PenChange,
  type Result,
} from '@ink-tools/sn-adapter/official';
import {EDIT_LIMITS} from './editLimits.generated';
import {EDIT_ID, type EditLedger, editSum, type SavedAnswer} from './ledger';
import {CUSTOM_TEMPLATE_FOLDER, isCustomTemplatePath} from './templates';

/** Device Link's folder in the hidden `.data/plugin/`: inkctl writes the request and the pictures there. */
export const EDITOR_FOLDER = `${pluginDataFolder('inktools-device-link')}/`;
/** The only folder a request may name a note in. */
export const NOTES_FOLDER = `${SHARED_ROOT}/Note/`;
/**
 * The most a request may hold: operations, elements in one operation, a text box's and a keyword's
 * characters. Their owner is registry/edit-requests.json, whose examples every side runs (#894).
 */
export const LIMITS = EDIT_LIMITS;
export const FONT_SIZES = {min: 8, max: 200};
export const THICKNESS = {min: 100, max: 5000};
/** The page's size in pixels on the Manta: registry item system.screen (docs/supernote.md › Screen and units). */
export const PAGE = {width: REGISTRY.systemScreen.pageWidth, height: REGISTRY.systemScreen.pageHeight};
/** The Manta's four pen tones (docs/supernote.md › Greys and colours): no other colour enters a note. */
export const PEN_TONES = [0x00, 0x9d, 0xc9, 0xfe];
/** A note page's layers: 0 the main layer, 1 to 3 the custom ones (sn-plugin-lib's `layerNum`, #334). */
export const LAYERS = {min: 0, max: 3};

/** Each refusal's name, which the Mac reads; the message says the rest. */
export const REFUSAL = {
  badRequest: 'bad-request',
  notANote: 'not-a-note',
  pageOutOfRange: 'page-out-of-range',
  noElement: 'no-element',
  penDown: 'pen-down',
  saveFailed: 'save-failed',
  tabletRefused: 'tablet-refused',
  /** No note is open on the tablet, so its file calls answer nothing; the edit can go once one is (#878). */
  noNoteOpen: 'no-note-open',
  /** The note an operation needs on screen is not the open one: a Heading (#345). */
  notOpen: 'not-open',
  pageNotShown: 'page-not-shown',
  /** The edit's id did not reach the disk, so nothing was written to the note (#888). */
  ledgerFailed: 'ledger-failed',
  /** The edit began before and its end is not known, so it does not run again (#888). */
  editUnknown: 'edit-unknown',
} as const;

export type Operation =
  | {op: 'insertElements'; page: number; elements: NewElement[]; layer?: number; headings?: TextHeading[]}
  | {op: 'modifyElements'; page: number; num: number; rect: EditRect; file?: string; text?: TextChange; layer?: number}
  | {op: 'transformElements'; page: number; nums: number[]; matrix: Matrix}
  | {op: 'deleteElements'; page: number; nums: number[]}
  | {op: 'restyleElements'; page: number; nums: number[]; pen: PenChange}
  | {op: 'insertPage'; page: number; template: string}
  | {op: 'removePage'; page: number}
  | {op: 'insertKeyword'; page: number; text: string}
  | {op: 'deleteKeyword'; page: number; index: number}
  | {op: 'setHeading'; page: number; nums: number[]; level: HeadingLevel | typeof NO_HEADING}
  | {op: 'readElement'; page: number; num: number}
  | {op: 'openNote'};

/** The `level` of `setHeading` that removes the Heading: the native title's `none` (#345). */
export const NO_HEADING = 0;


/**
 * A text box's new text and font size, for the Mac's edit of a text box made on the tablet (#264),
 * and its style when the request names one (#404).
 */
export type TextChange = {text: string; fontSize: number; style?: TextStyle};

/**
 * `shown` is whether NOTE shows a note on screen, as inkctl reads the screen's activity: after
 * hardware Back `getCurrentFilePath` still names the note NOTE closed, where the open-note calls
 * fail (Manta, 2026-12-14, #316). A request without it trusts `getCurrentFilePath`, as before.
 * `edit` is the edit's id (#888); a request without one runs each time it is sent.
 */
export type EditRequest = {path: string; ops: Operation[]; shown?: boolean; edit?: string};

/** A text element sent with `heading` (#404): its rect, lassoed once it is on the page, and the Heading level it gets. */
export type TextHeading = {rect: EditRect; level: HeadingLevel; index: number};

/** The calls that write to a note, each counted, so a refusal can say whether anything was written (#888). */
export interface EditWrites {
  /** `layer`, when given, is the layer the elements go to (#334); without it the tablet chooses. */
  insertOpen(page: number, elements: object[], layer?: number): Promise<Result<unknown>>;
  insertByPath(path: string, page: number, elements: object[], layer?: number): Promise<Result<unknown>>;
  modifyOpen(page: number, elements: object[], layer?: number): Promise<Result<unknown>>;
  modifyByPath(path: string, page: number, elements: object[], layer?: number): Promise<Result<unknown>>;
  deleteOpen(page: number, nums: number[]): Promise<Result<unknown>>;
  deleteByPath(path: string, page: number, nums: number[]): Promise<Result<unknown>>;
  insertPage(path: string, page: number, template: string): Promise<Result<unknown>>;
  removePage(path: string, page: number): Promise<Result<unknown>>;
  /** Adds a keyword to a page by the note's path, the open note too (#346). */
  insertKeyword(path: string, page: number, text: string): Promise<Result<unknown>>;
  /** Removes a page's keyword by its index from 0 in the note's footer order (#346). */
  deleteKeyword(path: string, page: number, index: number): Promise<Result<unknown>>;
  /** Makes the lassoed strokes a native title of a style, `none` removing it (#345). */
  setTitle(style: TitleStyle): Promise<Result<boolean>>;
}

/** What the helper needs of the tablet, in our words; `device.ts` maps each to sn-adapter. */
export interface EditHost extends EditWrites {
  openNote(): Promise<Result<string>>;
  saveOpenNote(): Promise<Result<boolean>>;
  pageCount(path: string): Promise<Result<number>>;
  build(spec: NewElement): Promise<Result<object>>;
  getElement(path: string, page: number, num: number): Promise<Result<object>>;
  place(element: object, page: number, rect: EditRect): Promise<Result<object>>;
  /** Sets a text box's text and font size, refused for any other element (#264). */
  retext(element: object, text: string, fontSize: number): Result<object>;
  /** Sets a text box's style fields, refused for any other element (#404). */
  restyle(element: object, style: TextStyle): Result<object>;
  /** Sets a stroke's or a shape's pen colour or thickness and its page, refused for any other element (#510). */
  restroke(element: object, page: number, change: PenChange): Result<object>;
  /** Scales, rotates or flips a stroke through `matrix`, refused when it leaves the page (#326). */
  transform(element: object, page: number, matrix: Matrix): Promise<Result<object>>;
  /** A page's keywords, in the order `deleteKeyword` counts them (#346). */
  keywords(path: string, page: number): Promise<Result<string[]>>;
  /** The page on screen, from 0 (#345). */
  currentPage(): Promise<Result<number>>;
  /** Where an element is on the page; null for a kind with no known bounds (#345). */
  bounds(element: object): Promise<Result<EditRect | null>>;
  /** Lassoes the elements inside a rect of the page on screen (#345). */
  lasso(rect: EditRect): Promise<Result<boolean>>;
  /** True once the pen is up and quiet; false when it stayed down past the wait. */
  penIdle(): Promise<boolean>;
  /** Resolves after `ms`, with no view of the plugin open too (sn-adapter's `timerWait`). */
  wait(ms: number): Promise<void>;
}

class BadRequest extends Error {}

function check(condition: boolean, message: string): void {
  if (!condition) {
    throw new BadRequest(message);
  }
}

function wholeIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** A target layer, 0 to 3, when the request names one (#334). */
function parseLayer(value: unknown): {layer?: number} {
  if (value === undefined) {
    return {};
  }
  check(wholeIn(value, LAYERS.min, LAYERS.max), `layer must be a layer number from ${LAYERS.min} to ${LAYERS.max}`);
  return {layer: value as number};
}

/** The trailing `layer` argument of a host call: none when the request names no layer. */
function layerArg(operation: {layer?: number}): [] | [number] {
  return operation.layer === undefined ? [] : [operation.layer];
}

function parseNums(value: unknown, beyond = ''): number[] {
  check(
    Array.isArray(value) && value.length > 0 && value.length <= LIMITS.elements && value.every(num => wholeIn(num, 1, Number.MAX_SAFE_INTEGER)),
    `nums must hold 1 to ${LIMITS.elements} element numbers from 1${beyond}`,
  );
  return value as number[];
}

/**
 * The way to a Heading of more than LIMITS.elements strokes (#607): the tablet titles the lasso of
 * the named elements' union rect, which takes every element wholly inside it, so naming only the
 * strokes at the selection's edges makes one Heading of all of them. Two operations would make two
 * Headings, and the first shifts the later numbers by one (#606).
 */
export const HEADING_BEYOND_LIMIT =
  '; for a longer selection, name only the strokes at its edges (its first and last strokes, or the topmost, leftmost, rightmost and bottommost): ' +
  'the Heading is made of the lasso of their union rect, which takes every stroke inside it';

/** A matrix's six numbers, in their order. */
const MATRIX_PARTS = ['a', 'b', 'c', 'd', 'tx', 'ty'];
/** The smallest determinant a matrix may have: below it, the stroke would fold into a line. */
const FLATTEST = 1e-6;

/** Six finite numbers, a, b, c, d, tx and ty, that do not flatten the stroke (#326). */
function parseMatrix(value: unknown): Matrix {
  check(
    Array.isArray(value) && value.length === MATRIX_PARTS.length && value.every(entry => typeof entry === 'number' && Number.isFinite(entry)),
    `matrix must hold six numbers: ${MATRIX_PARTS.join(', ')}`,
  );
  const [a, b, c, d] = value as number[];
  check(Math.abs(a * d - b * c) >= FLATTEST, 'matrix must not flatten the element');
  return value as Matrix;
}

function parsePage(value: unknown): number {
  check(wholeIn(value, 0, Number.MAX_SAFE_INTEGER), 'page must be a page index from 0');
  return value as number;
}

function parseRect(value: unknown): EditRect {
  const rect = (value ?? {}) as Record<string, unknown>;
  const {left, top, right, bottom} = rect;
  const sides = [left, top, right, bottom];
  check(sides.every(side => typeof side === 'number' && Number.isFinite(side)), 'rect must hold left, top, right and bottom');
  const [l, t, r, b] = sides as number[];
  check(l >= 0 && t >= 0 && r <= PAGE.width && b <= PAGE.height, 'rect must lie on the page');
  check(r > l && b > t, 'rect must have a width and a height');
  return {left: Math.round(l), top: Math.round(t), right: Math.round(r), bottom: Math.round(b)};
}

/** A picture file inkctl copied into EDITOR_FOLDER. */
function parsePictureFile(value: unknown): string {
  const name = typeof value === 'string' && value.startsWith(EDITOR_FOLDER) ? value.slice(EDITOR_FOLDER.length) : '';
  check(/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}\.(png|jpe?g)$/i.test(name), `file must be a .png or .jpg in ${EDITOR_FOLDER}`);
  return value as string;
}

/** The fewest and most points a polygon may hold, the last one closing it: a triangle is 4 (#463). */
export const POLYGON_POINTS = {min: 4, max: 64};

/** One `[x, y]` on the page, in whole pixels. */
function parsePoint(point: unknown): {x: number; y: number} {
  const [x, y] = Array.isArray(point) ? point : [];
  check(typeof x === 'number' && typeof y === 'number' && x >= 0 && y >= 0 && x <= PAGE.width && y <= PAGE.height, 'a point is not [x, y] on the page');
  return {x: Math.round(x), y: Math.round(y)};
}

function parsePenColor(value: unknown): number {
  check(PEN_TONES.includes(value as number), 'penColor must be a pen tone: 0, 157, 201 or 254');
  return value as number;
}

/**
 * A shape the tablet keeps as its own (#463): a straight line of 2 points, a closed polygon of 4 to
 * MAX_POLYGON_POINTS, or a circle or ellipse by its centre and radii, wholly on the page.
 */
function parseGeometry(raw: Record<string, unknown>): NewElement {
  check(GEOMETRY_SHAPES.includes(raw.shape as GeometryShape), `shape must be one of ${GEOMETRY_SHAPES.join(', ')}`);
  const shape = raw.shape as GeometryShape;
  const penColor = parsePenColor(raw.penColor);
  check(wholeIn(raw.penWidth, THICKNESS.min, THICKNESS.max), `penWidth must be a whole number from ${THICKNESS.min} to ${THICKNESS.max}`);
  const penWidth = raw.penWidth as number;
  if (shape === 'straightLine' || shape === 'GEO_polygon') {
    check(raw.center === undefined, `a ${shape} has points, not a center`);
    const points = Array.isArray(raw.points) ? raw.points.map(parsePoint) : [];
    if (shape === 'straightLine') {
      check(points.length === 2, 'a straight line needs 2 points');
    } else {
      const [first, last] = [points[0], points[points.length - 1]];
      const closed = points.length >= POLYGON_POINTS.min && first.x === last.x && first.y === last.y;
      check(
        closed && points.length <= POLYGON_POINTS.max,
        `a polygon needs ${POLYGON_POINTS.min} to ${POLYGON_POINTS.max} points, the last equal to the first`,
      );
    }
    return {kind: 'geometry', shape, points, ellipse: null, penColor, penWidth};
  }
  check(raw.points === undefined, `a ${shape} has a center and radii, not points`);
  const center = parsePoint(raw.center);
  const {major, minor, angle} = raw;
  check(wholeIn(major, 1, PAGE.height) && wholeIn(minor, 1, PAGE.height), 'major and minor must be whole radii from 1');
  check(shape === 'GEO_ellipse' || major === minor, 'a circle has major equal to minor');
  check(angle === 0, 'angle must be 0: a turned ellipse waits for the device round');
  const [a, b] = [major as number, minor as number];
  check(center.x - a >= 0 && center.y - b >= 0 && center.x + a <= PAGE.width && center.y + b <= PAGE.height, 'the ellipse must lie on the page');
  return {kind: 'geometry', shape, points: [], ellipse: {center, major: a, minor: b, angle: 0}, penColor, penWidth};
}

/**
 * A text box's style from the request's `bold`, `italic`, `align` and `font` (#404), each optional;
 * undefined when it names none, so a modify keeps the box's own style. A font is a .ttf or .otf file
 * inkctl wrote in EDITOR_FOLDER, as a picture is.
 */
function parseStyle(raw: Record<string, unknown>): TextStyle | undefined {
  // A nested style object was dropped unread, so a probe's bold, italic and align never reached the
  // tablet (#404): it is refused, with where the fields go.
  check(raw.style === undefined, 'style goes on the text itself as bold, italic, align and font, not in a style object');
  const {bold, italic, align, font} = raw;
  if (bold === undefined && italic === undefined && align === undefined && font === undefined) {
    return undefined;
  }
  check(bold === undefined || typeof bold === 'boolean', 'bold must be true or false');
  check(italic === undefined || typeof italic === 'boolean', 'italic must be true or false');
  check(align === undefined || TEXT_ALIGNS.includes(align as never), `align must be one of ${TEXT_ALIGNS.join(', ')}`);
  const name = typeof font === 'string' && font.startsWith(EDITOR_FOLDER) ? font.slice(EDITOR_FOLDER.length) : '';
  check(font === undefined || /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}\.(ttf|otf)$/i.test(name), `font must be a .ttf or .otf in ${EDITOR_FOLDER}`);
  return {
    ...(bold === undefined ? {} : {bold: bold as boolean}),
    ...(italic === undefined ? {} : {italic: italic as boolean}),
    ...(align === undefined ? {} : {align: align as TextStyle['align']}),
    ...(font === undefined ? {} : {fontPath: font as string}),
  };
}

/** A text box's text, 1 to LIMITS.text characters not all blank, its font size and its style, if any. */
function parseText(raw: Record<string, unknown>): TextChange {
  check(typeof raw.text === 'string' && raw.text.trim().length > 0 && raw.text.length <= LIMITS.text, `text must hold 1 to ${LIMITS.text} characters`);
  check(wholeIn(raw.fontSize, FONT_SIZES.min, FONT_SIZES.max), `fontSize must be a whole number from ${FONT_SIZES.min} to ${FONT_SIZES.max}`);
  const style = parseStyle(raw);
  return {text: raw.text as string, fontSize: raw.fontSize as number, ...(style ? {style} : {})};
}

/** A keyword's text: 1 to LIMITS.keyword characters, not all blank, with no line break (#346). */
function parseKeyword(value: unknown): string {
  check(
    typeof value === 'string' && value.trim().length > 0 && value.length <= LIMITS.keyword && !/[\r\n\u2028\u2029]/.test(value),
    `text must hold 1 to ${LIMITS.keyword} characters on one line`,
  );
  return value as string;
}

function parseElement(value: unknown): NewElement {
  const raw = (value ?? {}) as Record<string, unknown>;
  switch (raw.kind) {
    case 'stroke': {
      const points = raw.points;
      check(Array.isArray(points) && points.length >= 2 && points.length <= MAX_STROKE_POINTS, `a stroke needs 2 to ${MAX_STROKE_POINTS} points`);
      const penColor = parsePenColor(raw.penColor);
      check(wholeIn(raw.thickness, THICKNESS.min, THICKNESS.max), `thickness must be a whole number from ${THICKNESS.min} to ${THICKNESS.max}`);
      return {kind: 'stroke', points: (points as unknown[]).map(parsePoint), penColor, thickness: raw.thickness as number};
    }
    case 'geometry':
      return parseGeometry(raw);
    case 'text':
      return {kind: 'text', ...parseText(raw), rect: parseRect(raw.rect)};
    case 'picture':
      return {kind: 'picture', file: parsePictureFile(raw.file), rect: parseRect(raw.rect)};
    default:
      throw new BadRequest(`unknown element kind: ${String(raw.kind)}`);
  }
}

/**
 * The Headings a text element asks for with `heading` 1 to 4 (#404): a Markdown heading the Ink
 * Pages sends as a text box that is also a Heading, so the Mac needs no element number it cannot know.
 */
function parseTextHeadings(raws: unknown[], elements: NewElement[]): TextHeading[] {
  const headings: TextHeading[] = [];
  raws.forEach((value, index) => {
    const heading = ((value ?? {}) as Record<string, unknown>).heading;
    if (heading === undefined) {
      return;
    }
    const element = elements[index];
    check(element.kind === 'text', 'heading goes only on a text element');
    check(HEADING_LEVELS.includes(heading as HeadingLevel), `heading must be a Heading level, ${HEADING_LEVELS.join(', ')}`);
    headings.push({rect: (element as {rect: EditRect}).rect, level: heading as HeadingLevel, index});
  });
  return headings;
}

function parseOperation(value: unknown): Operation {
  const raw = (value ?? {}) as Record<string, unknown>;
  switch (raw.op) {
    case 'insertElements': {
      check(Array.isArray(raw.elements) && raw.elements.length > 0 && raw.elements.length <= LIMITS.elements, `elements must hold 1 to ${LIMITS.elements}`);
      const elements = (raw.elements as unknown[]).map(parseElement);
      const headings = parseTextHeadings(raw.elements as unknown[], elements);
      return {op: 'insertElements', page: parsePage(raw.page), elements, ...parseLayer(raw.layer), ...(headings.length ? {headings} : {})};
    }
    case 'modifyElements':
      check(wholeIn(raw.num, 1, Number.MAX_SAFE_INTEGER), 'num must be an element number from 1');
      // A new text and font size come together, for a text box only, never with a picture's file (#264).
      check(raw.text === undefined || raw.file === undefined, 'a modify sets a text or a file, not both');
      return {
        op: 'modifyElements',
        page: parsePage(raw.page),
        num: raw.num as number,
        rect: parseRect(raw.rect),
        ...(raw.file === undefined ? {} : {file: parsePictureFile(raw.file)}),
        ...(raw.text === undefined && raw.fontSize === undefined ? {} : {text: parseText(raw)}),
        ...parseLayer(raw.layer),
      };
    case 'transformElements':
      return {op: 'transformElements', page: parsePage(raw.page), nums: parseNums(raw.nums), matrix: parseMatrix(raw.matrix)};
    case 'deleteElements':
      return {op: 'deleteElements', page: parsePage(raw.page), nums: parseNums(raw.nums)};
    case 'restyleElements': {
      // A pen tone or a thickness, or both, for strokes and shapes in place (#510).
      check(raw.penColor !== undefined || raw.thickness !== undefined, 'a restyle sets a penColor, a thickness or both');
      check(
        raw.thickness === undefined || wholeIn(raw.thickness, THICKNESS.min, THICKNESS.max),
        `thickness must be a whole number from ${THICKNESS.min} to ${THICKNESS.max}`,
      );
      const pen: PenChange = {
        ...(raw.penColor === undefined ? {} : {penColor: parsePenColor(raw.penColor)}),
        ...(raw.thickness === undefined ? {} : {thickness: raw.thickness as number}),
      };
      return {op: 'restyleElements', page: parsePage(raw.page), nums: parseNums(raw.nums), pen};
    }
    case 'insertPage':
      // A system template by its name, or a custom one by the full path of its PNG in MyStyle/ (#451).
      check(
        (typeof raw.template === 'string' && /^[a-z0-9_]+$/.test(raw.template)) || isCustomTemplatePath(raw.template),
        `template must be a system template name such as style_white, or a .png straight in ${CUSTOM_TEMPLATE_FOLDER}/`,
      );
      return {op: 'insertPage', page: parsePage(raw.page), template: raw.template as string};
    case 'removePage':
      return {op: 'removePage', page: parsePage(raw.page)};
    case 'insertKeyword':
      return {op: 'insertKeyword', page: parsePage(raw.page), text: parseKeyword(raw.text)};
    case 'deleteKeyword':
      // From 0 in the note's footer order, as Ink Pages counts it (device round of #346, 2026-12-02).
      check(wholeIn(raw.index, 0, Number.MAX_SAFE_INTEGER), 'index must be a keyword index from 0');
      return {op: 'deleteKeyword', page: parsePage(raw.page), index: raw.index as number};
    case 'setHeading':
      check(raw.level === NO_HEADING || HEADING_LEVELS.includes(raw.level as HeadingLevel), `level must be a Heading level, ${HEADING_LEVELS.join(', ')}, or ${NO_HEADING} to remove it`);
      return {op: 'setHeading', page: parsePage(raw.page), nums: parseNums(raw.nums, HEADING_BEYOND_LIMIT), level: raw.level as HeadingLevel | typeof NO_HEADING};
    case 'readElement':
      check(wholeIn(raw.num, 1, Number.MAX_SAFE_INTEGER), 'num must be an element number from 1');
      return {op: 'readElement', page: parsePage(raw.page), num: raw.num as number};
    case 'openNote':
      return {op: 'openNote'};
    default:
      throw new BadRequest(`unknown op: ${String(raw.op)}`);
  }
}

/** The note's path, a `.note` in NOTES_FOLDER with no `.` or `..` part. */
export function isNotePath(value: unknown): value is string {
  const name = typeof value === 'string' && value.startsWith(NOTES_FOLDER) ? value.slice(NOTES_FOLDER.length) : '';
  return name.endsWith('.note') && name.split('/').every(part => part && part !== '.' && part !== '..');
}

function isEditId(value: unknown): value is string {
  return typeof value === 'string' && EDIT_ID.test(value);
}

/** The request, or a refusal named `bad-request` or `not-a-note`. */
export function parseRequest(args: Record<string, unknown>): EditRequest {
  if (!isNotePath(args.path)) {
    throw Object.assign(new BadRequest(`path must be a .note file in ${NOTES_FOLDER}`), {refusal: REFUSAL.notANote});
  }
  check(Array.isArray(args.ops) && args.ops.length > 0 && args.ops.length <= LIMITS.operations, `ops must hold 1 to ${LIMITS.operations} operations`);
  const ops = (args.ops as unknown[]).map((op, index) => {
    try {
      return parseOperation(op);
    } catch (error) {
      throw new BadRequest(`operation ${index + 1}: ${(error as Error).message}`);
    }
  });
  headingMovesNumbers(ops);
  check(args.shown === undefined || typeof args.shown === 'boolean', 'shown must be true or false');
  check(args.edit === undefined || isEditId(args.edit), 'edit must be an id of 32 lowercase hex characters');
  return {
    path: args.path,
    ops,
    ...(typeof args.shown === 'boolean' ? {shown: args.shown} : {}),
    ...(isEditId(args.edit) ? {edit: args.edit} : {}),
  };
}

/**
 * A Heading's title block takes an element number on its page, so every later number there moves
 * (tablet row 164, #606): an operation after a `setHeading` that names numbers on the same page
 * would reach the wrong element, so the request is refused before any write.
 */
function headingMovesNumbers(ops: Operation[]): void {
  const headed = new Map<number, number>();
  ops.forEach((operation, index) => {
    const named = operation as {page?: unknown; num?: unknown; nums?: unknown};
    const heading = typeof named.page === 'number' ? headed.get(named.page) : undefined;
    if (heading !== undefined && (named.num !== undefined || named.nums !== undefined)) {
      throw new BadRequest(`operation ${index + 1}: the Heading of operation ${heading} moved the element numbers of page ${named.page as number}: read the page again and send it in a new request`);
    }
    if (operation.op === 'setHeading' || (operation.op === 'insertElements' && operation.headings)) {
      headed.set(operation.page, index + 1);
    }
  });
}

/** A step that did not apply: its refusal's name and, for an SDK error, the code it gave. */
class Stopped extends Error {
  constructor(readonly refusal: string, message: string, readonly sdkCode?: number, readonly step?: number) {
    super(message);
  }
}

async function must<T>(what: string, call: Promise<Result<T>>, refusal: string = REFUSAL.tabletRefused): Promise<T> {
  const answer = await call;
  if (!answer.ok) {
    throw new Stopped(refusal, `${what}: ${answer.message}`, answer.code);
  }
  return answer.value;
}

async function runOne(operation: Operation, path: string, open: boolean, host: EditHost): Promise<Record<string, unknown>> {
  if (operation.op === 'openNote') {
    return {};
  }
  const pages = await must('getNoteTotalPageNum', host.pageCount(path));
  const last = operation.op === 'insertPage' ? pages : pages - 1;
  if (operation.page > last) {
    throw new Stopped(REFUSAL.pageOutOfRange, `page ${operation.page} is not in the note, 0 to ${last}`);
  }
  switch (operation.op) {
    case 'insertElements': {
      if (operation.headings) {
        // Checked before the insert, so no box is written without its Heading.
        await requireShown(host, operation.page, open);
      }
      const built: object[] = [];
      for (const spec of operation.elements) {
        built.push(await must('createElement', host.build(spec)));
      }
      const at = layerArg(operation);
      await must('insert', open ? host.insertOpen(operation.page, built, ...at) : host.insertByPath(path, operation.page, built, ...at));
      for (const heading of operation.headings ?? []) {
        const others = operation.elements.filter((_, index) => index !== heading.index).map(elementBounds);
        await titleRect(host, lassoMargin(heading.rect, headingMargin(heading.rect, others)), headingStyle(heading.level));
      }
      return {
        page: operation.page,
        inserted: built.length,
        ...(operation.layer === undefined ? {} : {layer: operation.layer}),
        ...(operation.headings ? {headings: operation.headings.length, numsMoved: true} : {}),
      };
    }
    case 'modifyElements': {
      const element = await must(`element ${operation.num}`, host.getElement(path, operation.page, operation.num), REFUSAL.noElement);
      if ((element as {type?: number}).type === PICTURE_TYPE) {
        return movePicture(operation, path, open, host);
      }
      const {text} = operation;
      if (text && (element as {type?: number}).type !== TEXT_TYPE) {
        throw new Stopped(REFUSAL.badRequest, `element ${operation.num} is not a text box: only a text box takes a text`);
      }
      const placed = await must('place', host.place(element, operation.page, operation.rect));
      // A style the request names is set first, in place; a text with none keeps the box's own (#404).
      if (text?.style) {
        await must('restyle', Promise.resolve(host.restyle(placed, text.style)));
      }
      const changed = text ? await must('retext', Promise.resolve(host.retext(placed, text.text, text.fontSize))) : placed;
      const at = layerArg(operation);
      await must('modify', open ? host.modifyOpen(operation.page, [changed], ...at) : host.modifyByPath(path, operation.page, [changed], ...at));
      return {
        page: operation.page,
        num: operation.num,
        rect: operation.rect,
        ...(text ? {retexted: true} : {}),
        ...(operation.layer === undefined ? {} : {layer: operation.layer}),
      };
    }
    case 'transformElements': {
      // Strokes only: a picture or a text box is sent a rect by modifyElements (#326).
      const transformed: object[] = [];
      for (const num of operation.nums) {
        const element = await readElement(host, path, operation.page, num);
        if ((element as {type?: number}).type !== STROKE_TYPE) {
          throw new Stopped(REFUSAL.badRequest, `element ${num} is not a stroke: a picture or a text box is sent a rect`);
        }
        transformed.push(await must(`transform of element ${num}`, host.transform(element, operation.page, operation.matrix)));
      }
      await must('modify', open ? host.modifyOpen(operation.page, transformed) : host.modifyByPath(path, operation.page, transformed));
      return {page: operation.page, transformed: transformed.length};
    }
    case 'restyleElements': {
      // Strokes and shapes only: a text box or a picture has no pen (#510).
      const changed: object[] = [];
      for (const num of operation.nums) {
        const element = await readElement(host, path, operation.page, num);
        if (!hasPen(element)) {
          throw new Stopped(REFUSAL.badRequest, noPen(num));
        }
        changed.push(await must(`restyle of element ${num}`, Promise.resolve(host.restroke(element, operation.page, operation.pen))));
      }
      await must('modify', open ? host.modifyOpen(operation.page, changed) : host.modifyByPath(path, operation.page, changed));
      return {page: operation.page, restyled: changed.length};
    }
    case 'deleteElements':
      await must('delete', open ? host.deleteOpen(operation.page, operation.nums) : host.deleteByPath(path, operation.page, operation.nums));
      return {page: operation.page, deleted: operation.nums.length};
    case 'insertPage':
      await must('insertNotePage', host.insertPage(path, operation.page, operation.template));
      return {page: operation.page, pages: pages + 1};
    case 'removePage':
      await must('removeNotePage', host.removePage(path, operation.page));
      return {page: operation.page, pages: pages - 1};
    case 'insertKeyword':
      await must('insertKeyWord', host.insertKeyword(path, operation.page, operation.text));
      return {page: operation.page, keyword: true};
    case 'deleteKeyword':
      return deleteKeyword(operation, path, host);
    case 'setHeading':
      return setHeading(operation, path, open, host);
    case 'readElement': {
      const element = await must(`element ${operation.num}`, host.getElement(path, operation.page, operation.num), REFUSAL.noElement);
      return {page: operation.page, num: operation.num, element: elementSummary(element)};
    }
  }
}

/** The text box fields a read answers (#404): its text, size, rect and style as the tablet keeps them. */
export const TEXT_BOX_FIELDS = ['textContentFull', 'fontSize', 'fontPath', 'textRect', 'textAlign', 'textBold', 'textItalics'] as const;

/**
 * What `readElement` answers of an element (#404): its type, layer and number, and a text box's
 * TEXT_BOX_FIELDS. A stroke's points and a picture's bitmap stay out: a read answers one line in
 * the log, and Ink Pages reads those from the file.
 */
export function elementSummary(element: object): Record<string, unknown> {
  const read = element as {type?: unknown; layerNum?: unknown; numInPage?: unknown; textBox?: Record<string, unknown> | null};
  const summary: Record<string, unknown> = {type: read.type, layer: read.layerNum, num: read.numInPage};
  if (read.textBox) {
    summary.textBox = Object.fromEntries(TEXT_BOX_FIELDS.map(field => [field, read.textBox?.[field]]));
  }
  return summary;
}

/**
 * How far a Heading's lasso reaches past its elements' points: the host selects only an element
 * wholly inside the lasso (docs/supernote.md), and a stroke's ink is wider than its points; a lasso
 * of one stroke's point rect answered «Invalid selection area» (tablet row 156, #345) [inference].
 */
export const HEADING_LASSO_MARGIN = 24;

/** The rect grown by `margin` on each side, inside the page. */
function lassoMargin(rect: EditRect, margin = HEADING_LASSO_MARGIN): EditRect {
  return {
    left: Math.max(0, rect.left - margin),
    top: Math.max(0, rect.top - margin),
    right: Math.min(PAGE.width, rect.right + margin),
    bottom: Math.min(PAGE.height, rect.bottom + margin),
  };
}

/** The page rect a new element covers: its rect, or the box of its points or ellipse. */
function elementBounds(element: NewElement): EditRect {
  if ('rect' in element) {
    return element.rect;
  }
  if (element.kind === 'geometry' && element.ellipse) {
    const {center, major} = element.ellipse;
    return {left: center.x - major, top: center.y - major, right: center.x + major, bottom: center.y + major};
  }
  const xs = element.points.map(point => point.x);
  const ys = element.points.map(point => point.y);
  return {left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys)};
}

/**
 * A Heading box's lasso margin: HEADING_LASSO_MARGIN, but never more than half the gap to another
 * element of the same insert, so a Markdown stack set `min(fontSize)` apart, from 8, never has its
 * lasso reach into the box above or below (#704).
 */
export function headingMargin(rect: EditRect, others: readonly EditRect[]): number {
  const gaps = others.map(other =>
    Math.max(0, other.left - rect.right, rect.left - other.right, other.top - rect.bottom, rect.top - other.bottom),
  );
  return Math.min(HEADING_LASSO_MARGIN, ...gaps.map(gap => Math.floor(gap / 2)));
}

/** A Heading is made from a lasso, which the tablet takes only on the note open on screen at that page. */
async function requireShown(host: EditHost, page: number, open: boolean): Promise<void> {
  if (!open) {
    throw new Stopped(REFUSAL.notOpen, 'a Heading is made on the note open on screen: the tablet makes it from a lasso');
  }
  const shown = await must('getCurrentPageNum', host.currentPage());
  if (shown !== page) {
    throw new Stopped(REFUSAL.pageNotShown, `page ${page} is not on screen, page ${shown} is (pages count from 0, nums from 1): the lasso reaches only the page shown`);
  }
}

/** Lassoes `rect` of the page on screen and titles what it holds with `style`. */
async function titleRect(host: EditHost, rect: EditRect, style: TitleStyle): Promise<void> {
  if (!(await must('lassoElements', host.lasso(rect)))) {
    throw new Stopped(REFUSAL.tabletRefused, 'lassoElements answered false: nothing was lassoed');
  }
  if (!(await must('setLassoTitle', host.setTitle(style)))) {
    throw new Stopped(REFUSAL.tabletRefused, 'setLassoTitle answered false: the Heading was not set');
  }
}

/**
 * A Heading is made from a lasso, which the tablet takes only on the page on screen, so the note
 * must be the open one at that page. The elements' union rect is lassoed, then titled with the
 * level's style (sn-adapter's `headingStyle`, the map of the tablet's buttons, #252), or `none`.
 * A picture is refused before any lasso: the tablet titles only strokes, shapes and text.
 * shortcut: the rect lasso also takes other ink inside the union rect; a lasso by element waits for
 * the device round of #345, which shows whether the host has one.
 */
async function setHeading(
  operation: Extract<Operation, {op: 'setHeading'}>,
  path: string,
  open: boolean,
  host: EditHost,
): Promise<Record<string, unknown>> {
  const {page, nums, level} = operation;
  await requireShown(host, page, open);
  let rect: EditRect | null = null;
  for (const num of nums) {
    const element = await readElement(host, path, page, num);
    if ((element as {type?: unknown}).type === PICTURE_TYPE) {
      // The tablet's own refusal: «The lasso selection is not a stroke, geometry, or plain text» (tablet row 156).
      throw new Stopped(REFUSAL.badRequest, `element ${num} is a picture: the tablet makes a Heading only of strokes, shapes or text`);
    }
    const bounds = await must(`bounds of element ${num}`, host.bounds(element));
    if (!bounds) {
      throw new Stopped(REFUSAL.badRequest, `element ${num} has no place on the page to lasso`);
    }
    rect = rect
      ? {left: Math.min(rect.left, bounds.left), top: Math.min(rect.top, bounds.top), right: Math.max(rect.right, bounds.right), bottom: Math.max(rect.bottom, bounds.bottom)}
      : bounds;
  }
  const union = lassoMargin(rect as EditRect);
  await titleRect(host, union, level === NO_HEADING ? TITLE_STYLE.none : headingStyle(level));
  // The title block took a number on the page: later numbers there moved by one (#606).
  return {page, nums, level, rect: union, numsMoved: true};
}

/**
 * A picture moves as a new picture at the rect, then the old one deleted. A modify cannot move it:
 * the path a read answers names no file, and a modify with a file that exists left the old picture
 * drawn at its old place beside the moved one (device round 13, #312). So the request names the
 * picture's file, and the insert comes first, so a failure never loses the picture.
 */
async function movePicture(
  operation: Extract<Operation, {op: 'modifyElements'}>,
  path: string,
  open: boolean,
  host: EditHost,
): Promise<Record<string, unknown>> {
  if (!operation.file) {
    throw new Stopped(REFUSAL.badRequest, `element ${operation.num} is a picture: a picture moves only with its file`);
  }
  const {page, num, rect} = operation;
  const picture = await must('createElement', host.build({kind: 'picture', file: operation.file, rect}));
  const at = layerArg(operation);
  await must('insert', open ? host.insertOpen(page, [picture], ...at) : host.insertByPath(path, page, [picture], ...at));
  await must(`delete of the old picture ${num}, after the moved one was inserted`, open ? host.deleteOpen(page, [num]) : host.deleteByPath(path, page, [num]));
  return {page, num, rect, replaced: true};
}

/**
 * Every refusal that a read of the note can foretell, before any write (#470): a transform of an
 * element that is no stroke, a modify of a text box that is none, a picture moved without its file.
 * An element a read cannot find is left to its own step, since an earlier operation may add it.
 */
async function precheck(ops: Operation[], path: string, host: EditHost): Promise<void> {
  for (const [index, operation] of ops.entries()) {
    const refuse = (message: string) => new Stopped(REFUSAL.badRequest, message, undefined, index + 1);
    if (operation.op === 'transformElements') {
      for (const num of operation.nums) {
        const element = await host.getElement(path, operation.page, num);
        if (element.ok && (element.value as {type?: number}).type !== STROKE_TYPE) {
          throw refuse(`element ${num} is not a stroke: a picture or a text box is sent a rect`);
        }
      }
    } else if (operation.op === 'restyleElements') {
      for (const num of operation.nums) {
        const element = await host.getElement(path, operation.page, num);
        if (element.ok && !hasPen(element.value)) {
          throw refuse(noPen(num));
        }
      }
    } else if (operation.op === 'modifyElements') {
      const element = await host.getElement(path, operation.page, operation.num);
      const type = element.ok ? (element.value as {type?: number}).type : undefined;
      if (type === PICTURE_TYPE && !operation.file) {
        throw refuse(`element ${operation.num} is a picture: a picture moves only with its file`);
      }
      // A file replaces the element by a new picture, so a stroke sent one would turn into a picture
      // (device round of #355, 2026-12-02).
      if (type !== undefined && type !== PICTURE_TYPE && operation.file) {
        throw refuse(`element ${operation.num} is not a picture: only a picture moves with a file`);
      }
      if (type !== undefined && type !== PICTURE_TYPE && operation.text && type !== TEXT_TYPE) {
        throw refuse(`element ${operation.num} is not a text box: only a text box takes a text`);
      }
    }
  }
}

/**
 * Removes one keyword, read before and after: the tablet's `deleteKeyWord` answers success and
 * removes nothing for an index past the page's last keyword (device round of #346, 2026-12-02), so
 * that index is refused `no-element`, and a page that still holds as many keywords is refused.
 */
async function deleteKeyword(operation: Extract<Operation, {op: 'deleteKeyword'}>, path: string, host: EditHost): Promise<Record<string, unknown>> {
  const {page, index} = operation;
  const before = await must(`getKeyWords of page ${page}`, host.keywords(path, page));
  if (index >= before.length) {
    throw new Stopped(REFUSAL.noElement, `page ${page} holds ${before.length} keywords: no keyword ${index}`);
  }
  await must(`deleteKeyWord of keyword ${index}`, host.deleteKeyword(path, page, index));
  const after = await must(`getKeyWords of page ${page}`, host.keywords(path, page));
  if (after.length !== before.length - 1) {
    throw new Stopped(REFUSAL.tabletRefused, `deleteKeyWord of keyword ${index} answered success, but page ${page} still holds ${after.length} keywords`);
  }
  return {page, index};
}

/** Element `num` of the page, or a `no-element` refusal. */
function readElement(host: EditHost, path: string, page: number, num: number): Promise<object> {
  return must(`element ${num}`, host.getElement(path, page, num), REFUSAL.noElement);
}

/** The refusal of a restyle of an element with no pen (#510). */
function noPen(num: number): string {
  return `element ${num} is not a stroke or a shape: only those take a pen colour or thickness`;
}

/** Whether an element is a stroke or a shape, the two kinds with a pen (#510). */
function hasPen(element: object): boolean {
  const type = (element as {type?: number}).type;
  return type === STROKE_TYPE || type === GEOMETRY_TYPE;
}

/**
 * What every file call answers with no note open, «The handwriting app is not open»; some calls never
 * answer instead (docs/supernote.md, #878).
 */
const NO_NOTE_CODE = 118;
/**
 * How long the reads before an edit may take, each. With none answered it ends at twice this, below the
 * receiver's wait for an answer (`Timeouts.DECIDE_MS`, 10 s), past which the sender reads a 500.
 */
export const NOTE_READ_MS = 3000;

/** The answer of `read`, or null when none came in NOTE_READ_MS. */
function inTime<T>(host: EditHost, read: Promise<Result<T>>): Promise<Result<T> | null> {
  return Promise.race([read, host.wait(NOTE_READ_MS).then(() => null)]);
}

/** The open note's path, or null when none is open, the call failed or it never answered. */
async function openNotePath(host: EditHost): Promise<string | null> {
  const open = await inTime(host, host.openNote());
  return open?.ok && open.value ? open.value : null;
}

/**
 * Whether the tablet has no note open, asked of a file call: `getCurrentFilePath` still names a note
 * after hardware Back closed it (#316). A read that fails for another reason is left to its operation.
 */
async function noNoteOpen(host: EditHost, path: string): Promise<boolean> {
  const read = await inTime(host, host.pageCount(path));
  return read === null || (!read.ok && read.code === NO_NOTE_CODE);
}

/** The refusal of an edit sent with no note open: nothing was written, so the same edit can be sent again (#878). */
function refusedWithNoNote(): ActionRefused {
  const detail = {refusal: REFUSAL.noNoteOpen, openNote: null, ...NOTHING_WRITTEN};
  return new ActionRefused(`${REFUSAL.noNoteOpen}: no note is open on the tablet; nothing was applied`, undefined, detail);
}

/**
 * Operations whose read or write of the open note needs its newest ink in the file first. A keyword
 * call writes the file by path, as a page change does (#346); a Heading and a read of one element
 * read the file (#345, #404).
 */
const SAVES_FIRST = new Set<Operation['op']>(['modifyElements', 'transformElements', 'restyleElements', 'insertPage', 'removePage', 'insertKeyword', 'deleteKeyword', 'setHeading', 'readElement']);

/**
 * Operations that write the open note through its open-note calls. NOTE keeps such a write off the
 * file until the next save: a stroke stayed out of it for 13 s, until the next edit [measured,
 * Manta, firmware 2559, 2026-12-15, #880], so one save follows the last of them.
 */
const SAVES_AFTER = new Set<Operation['op']>(['insertElements', 'modifyElements', 'transformElements', 'deleteElements', 'restyleElements', 'setHeading']);

/** A refusal's counts when nothing was written. */
const NOTHING_WRITTEN = {written: 0, partial: false};

/** Counts the host's writes that applied, and runs `before` once, ahead of the first (#888). */
function countWrites(host: EditHost, before: () => Promise<void> = async () => undefined): {host: EditHost; count: () => number} {
  let count = 0;
  let ready: Promise<void> | null = null;
  const counted =
    <A extends unknown[], T>(call: (...args: A) => Promise<Result<T>>) =>
    async (...args: A): Promise<Result<T>> => {
      ready ??= before();
      await ready;
      const answer = await call(...args);
      if (answer.ok && (answer.value as unknown) !== false) {
        count += 1;
      }
      return answer;
    };
  const writes: EditWrites = {
    insertOpen: counted(host.insertOpen),
    insertByPath: counted(host.insertByPath),
    modifyOpen: counted(host.modifyOpen),
    modifyByPath: counted(host.modifyByPath),
    deleteOpen: counted(host.deleteOpen),
    deleteByPath: counted(host.deleteByPath),
    insertPage: counted(host.insertPage),
    removePage: counted(host.removePage),
    insertKeyword: counted(host.insertKeyword),
    deleteKeyword: counted(host.deleteKeyword),
    setTitle: counted(host.setTitle),
  };
  return {host: {...host, ...writes}, count: () => count};
}

/** What the tablet kept of a refused edit, for its message, so the editor undoes only the rest (#470). */
function keptText(written: number): string {
  return written === 0 ? '' : written === 1 ? '; operation 1 was written' : `; operations 1 to ${written} were written`;
}

/**
 * The action `edit`: never a success for an operation that did not apply. With a `ledger`, an edit
 * that carries an id runs once and its answer carries the id; without one the id is ignored and not
 * answered, as in a build before #888, so the Mac knows the edit is not protected.
 */
export function editAction(host: EditHost, now: () => number = Date.now, ledger: EditLedger | null = null) {
  return async (args: Record<string, unknown>): Promise<ActionResult> => {
    let request: EditRequest;
    try {
      request = parseRequest(args);
    } catch (error) {
      const refusal = (error as {refusal?: string}).refusal ?? REFUSAL.badRequest;
      const echo = ledger && isEditId(args.edit) ? {edit: args.edit} : {};
      throw new ActionRefused(`${refusal}: ${(error as Error).message}`, undefined, {refusal, openNote: await openNotePath(host), ...NOTHING_WRITTEN, ...echo});
    }
    const {edit} = request;
    if (!ledger || edit === undefined) {
      return runEdit(request, countWrites(host), now);
    }
    const sum = editSum(request.path, request.ops);
    const running = ledger.running(edit);
    if (!running) {
      return ledger.track(edit, sum, () => runOnce({...request, edit}, sum, host, now, ledger));
    }
    if (running.sum !== sum) {
      throw await otherEdit(edit, host);
    }
    return running.run;
  };
}

/** The refusal of an id that already names another edit (#888). */
async function otherEdit(edit: string, host: EditHost): Promise<ActionRefused> {
  const detail = {refusal: REFUSAL.badRequest, openNote: await openNotePath(host), ...NOTHING_WRITTEN, edit};
  return new ActionRefused(`${REFUSAL.badRequest}: this edit's id was used for another edit; nothing was applied`, undefined, detail);
}

/**
 * Runs an edit the ledger does not hold, or answers what it holds (#888). An error that is no named
 * refusal leaves the entry as started, since nobody knows what the tablet did.
 */
async function runOnce(request: EditRequest & {edit: string}, sum: string, host: EditHost, now: () => number, ledger: EditLedger): Promise<ActionResult> {
  const {edit, path} = request;
  const found = await ledger.find(edit);
  if ('edit' in found) {
    if (found.sum !== sum) {
      throw await otherEdit(edit, host);
    }
    const openNote = request.shown === false ? null : await openNotePath(host);
    if (found.state === 'started') {
      throw new ActionRefused(`${REFUSAL.editUnknown}: this edit began before and its end is not known; it was not run again`, undefined, {refusal: REFUSAL.editUnknown, openNote, path, edit});
    }
    const {open, results, written, partial, refusal, step, sdkCode} = found.answer;
    if (refusal === undefined) {
      return {line: appliedLine(results.length, path), path, open, openNote, results, written, partial, edit};
    }
    throw new ActionRefused(`${refusal}: this edit was refused before${keptText(written)}`, refusalCode(refusal), {refusal, openNote, path, open, step, written, partial, results, sdkCode, edit});
  }
  let begun = false;
  const writes = countWrites(host, async () => {
    begun = true;
    try {
      await ledger.begin(edit, sum);
    } catch (error) {
      throw new Stopped(REFUSAL.ledgerFailed, `${(error as Error).message}; nothing was applied`);
    }
  });
  // The end is kept only for an edit that reached its first write. When it does not reach the disk,
  // the entry stays started and a repeat is refused, so the note is safe and the answer still true.
  const keep = (change: () => Promise<void>) =>
    begun ? change().catch(error => console.error(`DeviceLink: edit: ${(error as Error).message}`)) : undefined;
  try {
    const answer = await runEdit(request, writes, now);
    await keep(() => ledger.finish(edit, sum, 'done', savedAnswer(answer)));
    return {...answer, edit};
  } catch (error) {
    if (!(error instanceof ActionRefused)) {
      throw error;
    }
    await keep(() => (writes.count() > 0 ? ledger.finish(edit, sum, 'refused', savedAnswer(error.detail)) : ledger.drop(edit)));
    throw new ActionRefused(error.message, error.code, {...error.detail, edit});
  }
}

/** The part of an answer or a refusal's detail the ledger keeps: no path, no message and no element read from the note. */
function savedAnswer(answer: Record<string, unknown>): SavedAnswer {
  const {open, results, written, partial, refusal, step, sdkCode} = answer as SavedAnswer;
  const kept = results.map(result => {
    const counts: Record<string, unknown> = {...result};
    delete counts.element;
    return counts;
  });
  return {open, results: kept, written, partial, refusal, step, sdkCode};
}

function refusalCode(refusal: string): number | undefined {
  return refusal === REFUSAL.tabletRefused ? ACTION_FAILED : undefined;
}

function appliedLine(count: number, path: string): string {
  return `DeviceLink: edit: ${count} operations applied to ${path}`;
}

/** The action `edit-result` (#888): what became of the edit with an id. It writes nothing. */
export function editResultAction(ledger: EditLedger) {
  return async (args: Record<string, unknown>): Promise<ActionResult> => {
    if (!isEditId(args.edit)) {
      throw new ActionRefused(`${REFUSAL.badRequest}: edit must be an id of 32 lowercase hex characters`, undefined, {refusal: REFUSAL.badRequest});
    }
    const found = await ledger.find(args.edit);
    const answer = 'answer' in found ? {answer: found.answer} : {};
    return {line: `DeviceLink: edit-result: ${found.state}`, edit: args.edit, state: found.state, ...answer};
  };
}

/** One run of a request's operations in order, or the named refusal of the first that did not apply. */
async function runEdit(request: EditRequest, writes: {host: EditHost; count: () => number}, now: () => number): Promise<ActionResult> {
  const {host} = writes;
  // NOTE that shows no note has none open: the note goes by path, with no save first (#316).
  const openNote = request.shown === false ? null : await openNotePath(host);
  if (request.ops.some(operation => operation.op !== 'openNote') && (await noNoteOpen(host, request.path))) {
    throw refusedWithNoNote();
  }
  if (!(await host.penIdle())) {
    throw new ActionRefused(`${REFUSAL.penDown}: the pen stayed on the page; nothing was applied`, undefined, {refusal: REFUSAL.penDown, openNote, ...NOTHING_WRITTEN});
  }
  const {path, ops} = request;
  const open = openNote === path;
  const results: object[] = [];
  /** The writes counted when the last whole operation ended. */
  let settled = 0;
  try {
    if (open && ops.some(operation => SAVES_FIRST.has(operation.op))) {
      const saved = await host.saveOpenNote();
      if (!saved.ok || saved.value !== true) {
        throw new Stopped(REFUSAL.saveFailed, 'saveCurrentNote did not save the open note; nothing was applied');
      }
    }
    await precheck(ops, path, host);
    for (const operation of ops) {
      const started = now();
      const result = await runOne(operation, path, open, host);
      results.push({ok: true, op: operation.op, ms: now() - started, ...result});
      settled = writes.count();
    }
    if (open && ops.some(operation => SAVES_AFTER.has(operation.op))) {
      const saved = await host.saveOpenNote();
      if (!saved.ok || saved.value !== true) {
        throw new Stopped(REFUSAL.saveFailed, 'the edit is on the page, but saveCurrentNote did not save the open note after it');
      }
    }
  } catch (error) {
    if (!(error instanceof Stopped)) {
      throw error;
    }
    // The note was closed after the first read.
    if (error.sdkCode === NO_NOTE_CODE && writes.count() === 0) {
      throw refusedWithNoNote();
    }
    // A save that fails after the last operation stops past the end: it names that operation.
    const step = error.step ?? Math.min(results.length + 1, ops.length);
    const written = error.step === undefined ? results.length : 0;
    const partial = writes.count() > settled;
    const detail = {refusal: error.refusal, openNote, path, open, step, written, partial, results, sdkCode: error.sdkCode};
    const kept = error.step !== undefined ? '; nothing was written' : keptText(written);
    throw new ActionRefused(`${error.refusal}: operation ${step} (${ops[step - 1].op}): ${error.message}${kept}`, refusalCode(error.refusal), detail);
  }
  return {line: appliedLine(results.length, path), path, open, openNote, results, written: results.length, partial: false};
}
