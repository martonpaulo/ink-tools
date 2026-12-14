/**
 * The editor view (#226): the one «Image Editing» lasso button opens it on the lassoed picture,
 * and every edit is a button there. Each edit keeps its own code: a tap runs the same `pressEdit`
 * a lasso row ran before, with the view's status line in place of the toast and the view's own
 * «Loading…» line in place of the strip. Before each edit the picture is lassoed again by its rect,
 * as src/page.ts does, since an edit replaces the element; the preview is read again after it. The
 * edit then takes the picture whose rect matches out of whatever that lasso holds, so ink or another
 * picture in its rect never stops it, and a picture that is gone, or a note or page that changed,
 * says so and changes nothing (#522).
 *
 * Erase and Crop take the pen on the picture in the view: the person draws over the preview, and
 * the marks, mapped to page pixels, run through the same `eraseMarks` and `cropBox` as the marks
 * drawn on the page. Erase shows each stroke erased when the pen lifts (#278): the Java erase runs
 * on the shown image into a stroke image, one refresh per stroke, and the page gets one erase edit
 * with every stroke at «Apply»; «Undo» drops the last stroke and «Cancel» drops them all. sn-plugin-lib 0.2.3 types every motion as finger (1) or EMR pen (2), and a
 * plugin view is an ordinary React Native view, so its touch responder gets the pen as a pointer
 * [inference, not measured on the device, #134]. If the view never sees the pen, the lasso-drawn
 * path stays: marks drawn on the page and lassoed with the picture run Erase and Crop at once.
 * Back closes the view and leaves the edited picture on the page (#204).
 */
import type {Rect} from '@ink-tools/ink-core';
import {
  confirm,
  getLassoElements,
  lassoElements,
  lassoImage,
  NO_LASSO_CODE,
  PenPoint,
  PICTURE_TYPE,
  recycleElement,
  Result,
} from '@ink-tools/sn-adapter/official';
import type {ConfirmAsk} from '@ink-tools/ui-kit';
import {dropHostCopies, noting} from './hostCopies';
import {copy} from './copy';
import {cropBox, GUIDE_OUTSIDE} from './crop';
import {
  DEVICE as EDIT_DEVICE,
  Done,
  FRAME_TOLERANCE,
  historyPath,
  Marks,
  onePicture,
  pictureAt,
  PictureElement,
  removeFile,
  runEdit,
  sizeOf,
} from './edit';
import {eraseMarks, MARKS_OUTSIDE} from './erase';
import {
  currentSettings,
  EditDefinition,
  EditId,
  editOf,
  enabledStyles,
} from './edits';
import {splitGuides} from './guide';
import {findEntry, parseHistory, Steps, stepsOf, topPath} from './history';
import {NO_OPTIONS, StyleId} from './native';
import {PRESS_DEVICE, PressDeps, pressEdit, runPress} from './press';
import {askFilePermissions} from './permissions';
import {chooseStyle, closeStyles, loadMemory, openStyles} from './styles';
import {showToast} from './working';

/** The edits drawn with the pen in the view. */
export type DrawEdit = 'erase' | 'crop';
export const DRAW_EDITS: readonly EditId[] = ['erase', 'crop'];

/** The editor's tabs (#672, design 6.5), in the order the view shows them. */
export type EditorTab = 'adjust' | 'crop' | 'cut' | 'style';

/**
 * Each tab's edits, in order; the Style tab shows the styles switched on, then Compare Styles
 * («All Styles…»). Undo, Redo and Revert to Original are the history pill's, Cancel and Done the
 * title bar's (#672).
 */
export const EDITOR_TABS: readonly {key: EditorTab; edits: readonly EditId[]}[] = [
  {key: 'adjust', edits: ['enhance', 'lighter', 'darker', 'invert']},
  {key: 'crop', edits: ['crop', 'trim', 'rotate', 'mirror', 'flip', 'document']},
  {key: 'cut', edits: ['background', 'erase', 'sticker']},
  {key: 'style', edits: ['styles']},
];

/** The history pill's edits (#672). */
export const HISTORY_EDITS: readonly EditId[] = ['restore', 'undo', 'redo'];

/** No step to take: the history could not be read, or the picture was never changed. */
const NO_STEPS: Steps = {undo: false, redo: false, revert: false};

/** The note and page the editor opened on (#522). */
export type Where = {note: string; page: number};

export type EditorState =
  | {phase: 'idle'}
  | {phase: 'opening'}
  | {phase: 'failed'; message: string}
  /** Nothing is lassoed, as after a toolbar press on a bare page (#248). */
  | {phase: 'needs'}
  | {
      phase: 'ready';
      /** The picture's place on the page now, in page pixels. */
      rect: Rect;
      /** The note and page it is on; null when the host did not answer at the open. */
      opened: Where | null;
      /** The picture shown in the view: a lasso preview, or the state an edit put on the page. */
      preview: string;
      /**
       * The preview is a state file that Image Editing's history keeps, shown after an edit on a
       * picture with other elements in its lasso (#522); the editor never removes it.
       */
      previewKept: boolean;
      /** The lasso held pen marks with the picture when the view opened. */
      guided: boolean;
      /** The edit running now; the buttons wait. */
      busy: EditId | null;
      /** The pen edit being drawn, or null. */
      draw: DrawEdit | null;
      /** The marks drawn in the view, in page pixels. */
      marks: PenPoint[][];
      /**
       * Erase only (#278): the picture after each stroke already erased in the view, oldest
       * first; the view shows the last one, else `preview`. Nothing is on the page until Done.
       */
      strokes: string[];
      /** The status line: what the last edit did and how to take it back, or why it did nothing. */
      message: string | null;
      /** The open tab (#672). */
      tab: EditorTab;
      /** What the history pill can do for the picture now (#672). */
      steps: Steps;
      /** The state on the page when the editor opened, for Cancel; null for an unchanged picture. */
      opening: string | null;
      /** Edits since the open, less those undone, for Cancel's question (#672). */
      changes: number;
      /** The names of the edits since the open, newest last, for «Rotate 90° undone.» (#672). */
      names: string[];
      /** The names Undo stepped back from, for Redo's line. */
      ahead: string[];
      /** A pen mode's marks its Undo took back, newest last, for its Redo (#672). */
      undoneMarks: PenPoint[][];
    };

type Ready = Extract<EditorState, {phase: 'ready'}>;

export type EditorDeps = {
  missing: () => Promise<string[]>;
  ask: () => Promise<void>;
  lassoed: () => Promise<Result<object[]>>;
  recycle: (element: object) => Promise<unknown>;
  lasso: (rect: Rect) => Promise<Result<boolean>>;
  /** The open note and page now; null when the host does not answer. */
  where: () => Promise<Where | null>;
  workDir: () => Promise<Result<string>>;
  preview: (pngPath: string) => Promise<Result<string>>;
  /**
   * Cuts the lasso preview at `path` into a new file, to the picture's own `picture` size, and
   * answers that file's path: the host pads
   * a preview to at least 180 x 180 px with a small picture centred at 1:1, and a large one by about
   * 6 px a side (measured on the Manta, 2026-11-27, #132), so the uncut file showed a cropped
   * picture small inside its frame.
   */
  cut: (path: string, picture: Rect) => Promise<Result<string>>;
  remove: (path: string) => Promise<void>;
  /** One tap's press, as a lasso row ran it, with `message` in place of the toast. */
  press: (
    edit: EditDefinition,
    run: (edit: EditId) => Promise<Done>,
    message: (text: string) => void,
  ) => Promise<Done | null>;
  /** Opens the Styles grid on the lassoed picture (#133). */
  styles: () => Promise<void>;
  /** A pen edit with the marks drawn in the view. */
  drawn: (edit: DrawEdit, picture: Rect, marks: PenPoint[][]) => Promise<Done>;
  /** One edit's run on the editor's picture, found at `target` (#522). */
  run: (edit: EditId, target: Rect) => Promise<Done>;
  /** One style, with the options last chosen in the grid, on the picture at `target` (#672). */
  style: (style: StyleId, target: Rect) => Promise<Done>;
  /** Cancel's one write: the state `path` (null: the original) back on the page (#672). */
  back: (path: string | null, target: Rect) => Promise<Done>;
  /** What the history pill can do for the picture at `rect`, and the state on the page. */
  history: (where: Where | null, rect: Rect) => Promise<{steps: Steps; top: string | null}>;
  /** Asks in the host's confirm dialog, for Cancel after edits (#672). */
  confirm: ConfirmAsk;
  /** Erases `marks` from the image at `src` into `dest`, for the view only (#278). */
  eraseView: (
    src: string,
    dest: string,
    picture: Rect,
    marks: Marks,
  ) => Promise<Result<unknown>>;
  toast: (text: string) => void;
  /** Removes the host's picture copies the reads since the last drop made (#641). */
  dropCopies: () => Promise<void>;
  now: () => number;
  log: (line: string) => void;
};

/**
 * What a pen edit drawn in the view runs: the same marks and box the page-drawn path makes, on the
 * picture at `picture` (#522).
 */
export async function runDrawn(
  edit: DrawEdit,
  picture: Rect,
  marks: PenPoint[][],
): Promise<Done> {
  if (edit === 'erase') {
    const found = eraseMarks(picture, marks);
    return found
      ? runEdit('erase', undefined, {...NO_OPTIONS, marks: found, target: picture})
      : {kind: 'nothing', why: MARKS_OUTSIDE};
  }
  const box = cropBox(picture, marks.flat());
  return box
    ? runEdit('crop', undefined, {...NO_OPTIONS, box, target: picture})
    : {kind: 'nothing', why: GUIDE_OUTSIDE};
}

export const EDITOR_DEVICE: EditorDeps = {
  missing: PRESS_DEVICE.missing,
  // The view shows, so the host shows the permission dialog at once.
  ask: () =>
    askFilePermissions().then(
      () => undefined,
      error => console.error(`Retouch: permissions: ${error}`),
    ),
  lassoed: noting(getLassoElements),
  recycle: recycleElement,
  lasso: lassoElements,
  where: async () => {
    const note = await EDIT_DEVICE.notePath();
    const page = await EDIT_DEVICE.pageNum();
    return note.ok && page.ok ? {note: note.value, page: page.value} : null;
  },
  workDir: EDIT_DEVICE.workDir,
  preview: lassoImage,
  // The page edit's own Java crop, to the whole picture: it keeps the centre at the picture's size.
  // It writes a new file, as the Java side never replaces one (an in-place cut answered -2 «will
  // not replace» on the Manta, 2026-12-02, #132), and the uncut preview goes.
  cut: async (path, picture) => {
    const {width, height} = sizeOf(picture);
    const target = path.replace(/\.png$/, '-cut.png');
    const cut = await EDIT_DEVICE.native.crop(path, '', target, width, height, 0, 0, width, height);
    if (!cut.ok) {
      return cut;
    }
    await removeFile(path, EDIT_DEVICE);
    return {ok: true, value: target};
  },
  remove: path => removeFile(path, EDIT_DEVICE),
  press: (edit, run, message) => {
    const deps: PressDeps = {
      ...PRESS_DEVICE,
      ask: EDITOR_DEVICE.ask,
      edit: run,
      toast: message,
    };
    return pressEdit(edit, deps);
  },
  drawn: runDrawn,
  run: (edit, target) => runPress(edit, target),
  style: async (style, target) => {
    const {transparent, thick} = await loadMemory(EDIT_DEVICE);
    return chooseStyle(style, {transparent, thick, target}, EDIT_DEVICE);
  },
  back: (path, target) => runEdit('undo', EDIT_DEVICE, {...NO_OPTIONS, target, seek: path}),
  history: async (where, rect) => {
    const at = where ?? (await EDITOR_DEVICE.where());
    const work = await EDIT_DEVICE.workDir();
    if (at === null || !work.ok) {
      return {steps: NO_STEPS, top: null};
    }
    const read = await EDIT_DEVICE.native.readText(historyPath(work.value));
    const history = read.ok ? parseHistory(read.value) : null;
    const entry = history ? findEntry(history, {...at, rect}) : null;
    return {steps: stepsOf(entry), top: topPath(entry)};
  },
  confirm,
  // The page edit's own Java erase, on the shown image, with no original to keep.
  eraseView: (src, dest, picture, marks) => {
    const {width, height} = sizeOf(picture);
    return EDIT_DEVICE.native.erase(
      src,
      '',
      dest,
      width,
      height,
      marks.points,
      marks.ends,
    );
  },
  styles: () => openStyles(enabledStyles(currentSettings())),
  toast: showToast,
  dropCopies: () => dropHostCopies(line => console.log(`Retouch: ${line}`)),
  now: Date.now,
  log: line => console.log(`Retouch: ${line}`),
};

let state: EditorState = {phase: 'idle'};
const listeners = new Set<(next: EditorState) => void>();

export function editorState(): EditorState {
  return state;
}

function setState(next: EditorState): void {
  state = next;
  listeners.forEach(listener => listener(next));
}

/** Calls `listener` on each change; answers the function that stops it. */
export function onEditorState(
  listener: (next: EditorState) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const describe = (what: string, r: {code: number; message: string}) =>
  `${what}: ${r.code} ${r.message}`;

/** Whether a lassoed element is a picture with its rect. */
const isPicture = (element: object): element is PictureElement => {
  const each = element as Partial<PictureElement>;
  return each.type === PICTURE_TYPE && each.picture?.rect !== undefined;
};

/** No element is lassoed (#248). */
const NO_LASSO = 'no lasso';

/** The picture the lasso holds, and whether pen marks came with it, or the reason it is not one. */
async function readLasso(
  deps: EditorDeps,
): Promise<{rect: Rect; guided: boolean} | string> {
  const lassoed = await deps.lassoed();
  if (!lassoed.ok) {
    deps.log(describe('editor: getLassoElements', lassoed));
    return lassoed.code === NO_LASSO_CODE
      ? NO_LASSO
      : copy['press.failed'](copy.title, describe('getLassoElements', lassoed));
  }
  if (lassoed.value.length === 0) {
    deps.log('editor: nothing lassoed');
    return NO_LASSO;
  }
  try {
    const alone = onePicture(lassoed.value);
    if (alone) {
      return {rect: {...alone.picture.rect}, guided: false};
    }
    const split = splitGuides(lassoed.value, {none: '', mixed: ''});
    if (typeof split !== 'string') {
      return {rect: {...split.picture}, guided: true};
    }
    // One picture with shapes, text or other elements over it, as the owner's photo over a rounded
    // rectangle (#522): the editor opens on it, and each edit takes it out of its lasso.
    const pictures = lassoed.value.filter(isPicture);
    if (pictures.length === 0) {
      // Strokes or a shape alone pass the lasso row's types (#756): the editor shows what it needs.
      deps.log('editor: no picture in the lasso');
      return NO_LASSO;
    }
    return pictures.length === 1
      ? {rect: {...pictures[0].picture.rect}, guided: false}
      : copy['press.notPicture'];
  } finally {
    await Promise.all(lassoed.value.map(element => deps.recycle(element)));
  }
}

/**
 * Writes the lassoed picture's preview into the working folder, cut to the picture at `picture`, so
 * it fills the view's frame (#132); null, logged, on a failure. A failed cut keeps the padded
 * preview, logged: the picture still shows, only smaller.
 */
async function readPreview(deps: EditorDeps, picture: Rect): Promise<string | null> {
  const work = await deps.workDir();
  if (!work.ok) {
    deps.log(describe('editor: getPluginDirPath', work));
    return null;
  }
  const preview = await deps.preview(`${work.value}/editor-${deps.now()}.png`);
  if (!preview.ok) {
    deps.log(describe('editor: generateLassoPreview', preview));
    return null;
  }
  const cut = await deps.cut(preview.value, picture);
  if (!cut.ok) {
    deps.log(describe('editor: cut the preview to the picture', cut));
    return preview.value;
  }
  return cut.value;
}

/**
 * The «Image Editing» button: reads the lassoed picture and shows it with every edit. A press
 * while the editor still shows an earlier picture reads the lasso again: the view's × closes it
 * without Close, so the next press showed the old picture, and an edit on it said the picture was
 * no longer on the page (measured on the Manta, 2026-11-27, #132, #522). Its strokes and preview
 * go, as Cancel and Close drop them; nothing while an edit runs.
 */
export async function openEditor(
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const before = state;
  if (before.phase === 'opening' || (before.phase === 'ready' && before.busy !== null)) {
    return;
  }
  setState({phase: 'opening'});
  if (before.phase === 'ready') {
    deps.log('editor: pressed again: reading the lasso again');
    await dropPreview(before, deps);
    await dropStrokes(before, deps);
  }
  deps.log('editor: open');
  let missing = await deps.missing();
  if (missing.length > 0) {
    deps.log(`editor: missing ${missing.join(', ')}; asking`);
    await deps.ask();
    // The answer arrives inside the press: when it was Allow, this same press goes on, as
    // pressEdit does (measured on the Manta, 2026-11-29, #538).
    missing = await deps.missing();
    if (missing.length > 0) {
      // Both file questions come when both are still missing, and the step says so (#538).
      setState({phase: 'failed', message: copy[missing.length > 1 ? 'press.permissionBoth' : 'press.permission']});
      return;
    }
    deps.log('editor: allowed; the press goes on');
  }
  const read = await readLasso(deps);
  if (read === NO_LASSO) {
    setState({phase: 'needs'});
    return;
  }
  if (typeof read === 'string') {
    setState({phase: 'failed', message: read});
    return;
  }
  const preview = await readPreview(deps, read.rect);
  if (preview === null) {
    setState({phase: 'failed', message: copy['editor.noPreview']});
    return;
  }
  const opened = await deps.where();
  if (opened === null) {
    deps.log('editor: the open note or page did not answer');
  }
  const history = await deps.history(opened, read.rect);
  setState({
    phase: 'ready',
    ...read,
    opened,
    preview,
    previewKept: false,
    busy: null,
    draw: null,
    marks: [],
    strokes: [],
    message: null,
    tab: 'adjust',
    steps: history.steps,
    opening: history.top,
    changes: 0,
    names: [],
    ahead: [],
    undoneMarks: [],
  });
}

/** A tab of the editor opened (#672); nothing while an edit runs or a pen mode draws. */
export function openTab(tab: EditorTab): void {
  const at = ready();
  if (at && at.busy === null && at.draw === null) {
    setState({...at, tab});
  }
}

/**
 * The status line and the history's bookkeeping after `edit` changed the picture (#672): what it
 * did and how to take it back, the edit's name for a later Undo's line, and Cancel's count.
 */
function afterEdit(
  at: Ready,
  edit: EditDefinition,
  styleName: string | null,
): Pick<Ready, 'message' | 'names' | 'ahead' | 'changes'> {
  if (edit.id === 'undo') {
    const name = at.names[at.names.length - 1] ?? copy['editor.someEdit'];
    return {
      message: copy['editor.undone'](name),
      names: at.names.slice(0, -1),
      ahead: [...at.ahead, name],
      changes: at.changes - 1,
    };
  }
  if (edit.id === 'redo') {
    const name = at.ahead[at.ahead.length - 1] ?? copy['editor.someEdit'];
    return {
      message: copy['editor.redone'](name),
      names: [...at.names, name],
      ahead: at.ahead.slice(0, -1),
      changes: at.changes + 1,
    };
  }
  const name = styleName ?? edit.name;
  const what =
    styleName !== null
      ? copy['done.style'](styleName)
      : copy[`done.${edit.id}` as `done.${Exclude<EditId, 'undo' | 'redo' | 'styles'>}`];
  return {
    message: copy['editor.takeBack'](what),
    names: [...at.names, name],
    ahead: [],
    changes: at.changes + 1,
  };
}

const ready = (): Ready | null => (state.phase === 'ready' ? state : null);

/** The picture found again: its rect now, and whether the lasso holds it alone. */
type Found = {rect: Rect; alone: boolean};

/** `rect` grown by `by` page pixels on every side, never past the page's top left. */
const grown = (rect: Rect, by: number): Rect => ({
  left: Math.max(0, rect.left - by),
  top: Math.max(0, rect.top - by),
  right: rect.right + by,
  bottom: rect.bottom + by,
});

/** The picture at `rect` among what the lasso holds now, or null; the elements are recycled. */
async function matchLassoed(rect: Rect, deps: EditorDeps): Promise<Found | null> {
  const lassoed = await deps.lassoed();
  if (!lassoed.ok) {
    deps.log(describe('editor: getLassoElements', lassoed));
    return null;
  }
  try {
    const picture = pictureAt(lassoed.value, rect);
    return picture
      ? {rect: {...picture.picture.rect}, alone: lassoed.value.length === 1}
      : null;
  } finally {
    await Promise.all(lassoed.value.map(element => deps.recycle(element)));
  }
}

/**
 * Lassoes the picture at `at.rect` again, so the next edit reads it (an edit replaces it), and
 * finds it in that lasso (#522). A picture's reported rect may lie up to {@link FRAME_TOLERANCE}
 * from its drawn frame, so when the rect itself lassoes nothing it is tried grown by that much.
 * The value is the picture found, or the line that says why it is not.
 */
async function relasso(at: Ready, deps: EditorDeps): Promise<Found | string> {
  if (at.opened !== null) {
    const now = await deps.where();
    if (now !== null && (now.note !== at.opened.note || now.page !== at.opened.page)) {
      deps.log(`editor: the note or page changed: ${now.note} page ${now.page}`);
      return copy['editor.changed'];
    }
  }
  for (const rect of [at.rect, grown(at.rect, FRAME_TOLERANCE)]) {
    const lassoed = await deps.lasso(rect);
    if (!lassoed.ok || lassoed.value !== true) {
      deps.log(
        lassoed.ok ? 'editor: lasso: false' : describe('editor: lasso', lassoed),
      );
      continue;
    }
    const found = await matchLassoed(at.rect, deps);
    if (found) {
      return found;
    }
    deps.log('editor: no picture at its rect in the lasso');
  }
  return copy['editor.gone'];
}

/**
 * A tap on an edit. A pen edit with no marks lassoed with the picture starts drawing in the view;
 * every other edit runs on the picture, which is then shown again.
 */
export async function runEditorEdit(
  edit: EditDefinition,
  closeView: () => void,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const at = ready();
  if (!at || at.busy !== null) {
    return;
  }
  deps.log(`editor: ${edit.id}`);
  if (DRAW_EDITS.includes(edit.id) && !at.guided) {
    setState({
      ...at,
      draw: edit.id as DrawEdit,
      marks: [],
      strokes: [],
      undoneMarks: [],
      message: edit.id === 'erase' ? copy['editor.drawErase'] : copy['editor.drawCrop'],
    });
    return;
  }
  await runOnPicture(at, edit, deps.run, closeView, deps);
}

/** A style's card on the Style tab (#672): that style, with the grid's two options, at once. */
export async function runEditorStyle(
  style: StyleId,
  closeView: () => void,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const at = ready();
  if (!at || at.busy !== null || at.draw !== null) {
    return;
  }
  deps.log(`editor: style ${style}`);
  const name = copy[`style.${style}`];
  await runOnPicture(
    at,
    {id: 'styles', name},
    (_, target) => deps.style(style, target),
    closeView,
    deps,
    name,
  );
}

/** «Apply» while drawing: the pen edit runs with the marks drawn in the view. */
export async function applyDrawing(
  edit: EditDefinition,
  closeView: () => void,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const at = ready();
  if (!at || at.busy !== null || at.draw === null) {
    return;
  }
  const {draw, marks} = at;
  if (marks.length === 0) {
    // Nothing drawn: back to the edits, the page untouched, with no «outside» message (#843).
    setState({...at, draw: null, strokes: [], undoneMarks: [], message: null});
    return;
  }
  await runOnPicture(
    // Erase's last stroke image stays on screen while the page edit runs: no flash back (#278).
    {...at, draw: null, marks: []},
    edit,
    (_, target) => deps.drawn(draw, target, marks),
    closeView,
    deps,
  );
}

async function runOnPicture(
  before: Ready,
  edit: EditDefinition,
  run: (edit: EditId, target: Rect) => Promise<Done>,
  closeView: () => void,
  deps: EditorDeps,
  /** The style's name when a style card ran, so the grid is not opened. */
  styleName: string | null = null,
): Promise<Done | null> {
  setState({...before, busy: edit.id, message: null});
  const found = await relasso(before, deps);
  if (typeof found === 'string') {
    setState({...before, busy: null, strokes: [], message: found});
    return null;
  }
  const at: Ready = {...before, rect: found.rect};
  if (edit.id === 'styles' && styleName === null) {
    // The grid renders every style from the lasso preview, which would draw the ink in (#522).
    if (!found.alone) {
      setState({...at, busy: null, message: copy['editor.inkOnPicture']});
      return null;
    }
    // The grid shows over the editor; a picked style comes back through `stylesDone`.
    setState({...at, busy: null});
    await deps.styles();
    return null;
  }
  let message: string | null = null;
  const done = await deps.press(
    edit,
    id => run(id, found.rect),
    text => {
      message = text;
    },
  );
  const after =
    done !== null && done.kind === 'edited' ? afterEdit(at, edit, styleName) : {message};
  await showAfter({...at, ...after, busy: edit.id}, done, after.message, deps);
  return done;
}

/**
 * Shows the picture again after an edit: its new place, the picture now on the page, the outcome's
 * line. With the picture alone in its lasso that is a fresh lasso preview. With other elements in
 * it, the preview would draw them in, squashed into the picture's frame, as after a Mirror whose
 * lasso again took the pictures beside it (measured on the Manta, 2026-11-27, #522): the view then
 * shows the state the edit wrote.
 */
async function showAfter(
  at: Ready,
  done: Done | null,
  message: string | null,
  deps: EditorDeps,
): Promise<void> {
  const edited = done !== null && done.kind === 'edited' ? done : null;
  const rect = edited?.rect ? {...edited.rect} : at.rect;
  let {preview, previewKept} = at;
  const found = edited ? await relasso({...at, rect}, deps) : null;
  if (edited && found !== null && typeof found !== 'string') {
    const fresh = found.alone ? await readPreview(deps, found.rect) : edited.path ?? null;
    if (fresh !== null) {
      await dropPreview(at, deps);
      preview = fresh;
      previewKept = !found.alone;
    }
  }
  // An edit deletes the marks lassoed with the picture, so the next pen edit draws in the view.
  const guided = at.guided && !edited;
  const {steps} = await deps.history(at.opened, rect);
  setState({...at, rect, preview, previewKept, guided, busy: null, strokes: [], steps, message});
  // The read that found the edited picture is the tap's last: its copy goes now, not at the next tap.
  await deps.dropCopies();
}

/** A style picked in the grid (#133) ran on the picture: show it again. */
export async function stylesDone(
  done: Done | null,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const at = ready();
  if (!at) {
    return;
  }
  const edited = done !== null && done.kind === 'edited';
  const name = edited && done.edit !== 'styles' ? copy[`style.${done.edit as StyleId}`] : null;
  const after = edited ? afterEdit(at, editOf('styles'), name ?? copy['edit.styles']) : null;
  await showAfter({...at, ...after}, done, after?.message ?? null, deps);
}

/** The Erase strokes' renders, one after another, so a stroke lifted meanwhile waits its turn. */
let renders: Promise<void> = Promise.resolve();

/**
 * A pen stroke drawn on the picture in the view, already in page pixels. In Erase it is erased in
 * the view at once (#278); in Crop its dots show.
 */
export function addMark(
  points: readonly PenPoint[],
  deps: EditorDeps = EDITOR_DEVICE,
  /** Redo's: the marks Undo took back stay for the next Redo; a new stroke drops them. */
  undone?: PenPoint[][],
): Promise<void> {
  const at = ready();
  if (!at || at.draw === null || points.length === 0) {
    return renders;
  }
  setState({...at, marks: [...at.marks, [...points]], undoneMarks: undone ?? []});
  if (at.draw === 'erase') {
    renders = renders.then(() => renderStroke(deps));
  }
  return renders;
}

/** Erases the first stroke not shown yet into its own image, and shows it. */
async function renderStroke(deps: EditorDeps): Promise<void> {
  const at = ready();
  if (!at || at.draw !== 'erase' || at.strokes.length >= at.marks.length) {
    return;
  }
  const shown = at.strokes.length;
  const mark = at.marks[shown];
  const src = shown === 0 ? at.preview : at.strokes[shown - 1];
  // A stroke that is not shown erased drops out, so «Apply» erases only what the person saw.
  const drop = (message: string) => {
    const now = ready();
    if (now && now.marks.includes(mark)) {
      setState({...now, marks: now.marks.filter(m => m !== mark), message});
    }
  };
  const marks = eraseMarks(at.rect, [mark]);
  if (!marks) {
    drop(copy['editor.strokeOutside']);
    return;
  }
  const work = await deps.workDir();
  if (!work.ok) {
    deps.log(describe('editor: stroke: getPluginDirPath', work));
    drop(copy['editor.strokeFailed']);
    return;
  }
  const dest = `${work.value}/${deps.now()}-stroke.png`;
  const erased = await deps.eraseView(src, dest, at.rect, marks);
  const now = ready();
  // Cancel, Close or Undo took the stroke away while it was erased.
  if (!now || now.draw !== 'erase' || now.marks[shown] !== mark) {
    await deps.remove(dest);
    return;
  }
  if (!erased.ok) {
    deps.log(describe('editor: stroke: erase', erased));
    await deps.remove(dest);
    drop(copy['editor.strokeFailed']);
    return;
  }
  setState({...now, strokes: [...now.strokes, dest], message: null});
}

/** The preview of `at`, removed, unless it is a state the history keeps. */
async function dropPreview(at: Ready, deps: EditorDeps): Promise<void> {
  if (!at.previewKept) {
    await deps.remove(at.preview);
  }
}

/** The stroke images of `at`, removed: nothing of them stays in the working folder. */
function dropStrokes(at: Ready, deps: EditorDeps): Promise<unknown> {
  return Promise.all(at.strokes.map(path => deps.remove(path)));
}

/**
 * The history pill's Undo in a pen mode (#278, #672): the last stroke goes, once every stroke is
 * shown, and waits for Redo.
 */
export async function undoMark(
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  await renders;
  const at = ready();
  if (!at || at.draw === null || at.busy !== null || at.marks.length === 0) {
    return;
  }
  const last = at.marks[at.marks.length - 1];
  const strokes = at.strokes.slice(0, at.marks.length - 1);
  const gone = at.strokes.slice(strokes.length);
  setState({
    ...at,
    marks: at.marks.slice(0, -1),
    strokes,
    undoneMarks: [...at.undoneMarks, last],
  });
  await Promise.all(gone.map(path => deps.remove(path)));
}

/** The history pill's Redo in a pen mode (#672): the stroke Undo took back, drawn again. */
export async function redoMark(
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  await renders;
  const at = ready();
  if (!at || at.draw === null || at.busy !== null || at.undoneMarks.length === 0) {
    return;
  }
  const mark = at.undoneMarks[at.undoneMarks.length - 1];
  await addMark(mark, deps, at.undoneMarks.slice(0, -1));
}

/** «Apply» in Erase (#278, #843): one page erase with every stroke shown, then back to the edits. */
export async function finishErase(
  closeView: () => void,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  await renders;
  const at = ready();
  if (!at || at.draw !== 'erase' || at.busy !== null) {
    return;
  }
  await applyDrawing(editOf('erase'), closeView, deps);
  await dropStrokes(at, deps);
}

/** «Cancel» while drawing: back to the edits, the marks and the erased strokes gone. */
export function cancelDrawing(deps: EditorDeps = EDITOR_DEVICE): void {
  const at = ready();
  if (at && at.draw !== null && at.busy === null) {
    setState({...at, draw: null, marks: [], strokes: [], undoneMarks: [], message: null});
    // Removal needs no wait: the view already shows the preview.
    dropStrokes(at, deps);
  }
}

/**
 * The title bar's Cancel outside a pen mode (#672): after edits it asks in the host's dialog, then
 * puts back the image as it was when the editor opened, in one write, and closes. With no edit it
 * closes at once. A dialog that cannot show discards nothing and says so.
 */
export async function cancelEditor(
  closeView: () => void,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const at = ready();
  if (!at || at.busy !== null || at.draw !== null) {
    return;
  }
  if (at.changes !== 0) {
    const answer = await deps.confirm(
      copy['editor.discard'],
      copy['editor.discardAction'],
      copy['editor.keepEditing'],
    );
    if (!answer.ok) {
      deps.log(describe('editor: cancel: confirm', answer));
      setState({...at, message: copy['editor.discardUnasked']});
      return;
    }
    if (!answer.value) {
      return;
    }
    const opening = at.opening;
    const done = await runOnPicture(
      at,
      {id: 'undo', name: copy['editor.cancel']},
      (_, target) => deps.back(opening, target),
      closeView,
      deps,
    );
    // A put-back that failed, or found no picture, keeps the editor open with its line; one that
    // found the opening state already on the page closes as one that wrote it.
    if (done === null || done.kind === 'failed') {
      return;
    }
  }
  await closeEditor(closeView, deps);
}

/**
 * «Close», and Back outside a pen mode: the page keeps every edit; the preview goes. Nothing
 * while an edit runs. Erase strokes shown erased are kept on the page first, as «Apply» does (#278).
 */
export async function closeEditor(
  closeView: () => void,
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const before = state;
  if (
    before.phase === 'ready' &&
    before.busy === null &&
    before.draw === 'erase' &&
    before.marks.length > 0
  ) {
    await finishErase(closeView, deps);
  }
  const at = state;
  if (at.phase === 'opening' || (at.phase === 'ready' && at.busy !== null)) {
    return;
  }
  setState({phase: 'idle'});
  if (at.phase === 'ready') {
    await dropPreview(at, deps);
    await dropStrokes(at, deps);
  }
  closeView();
  // The open's read made a copy even when no edit ran.
  await deps.dropCopies();
}

/**
 * The host's Settings entry (#717): a Styles grid or an editor left open by an earlier press closes
 * as its «Close» does, keeping every edit on the page, and the view stays for Settings. Nothing
 * closes while the grid is being made or an edit runs: that screen ends by itself.
 */
export async function leaveImageEditing(
  deps: EditorDeps = EDITOR_DEVICE,
): Promise<void> {
  const stay = () => {};
  await closeStyles(stay);
  await closeEditor(stay, deps);
}

/** The editor's state back to idle, for tests. */
export function resetEditorForTests(): void {
  state = {phase: 'idle'};
  renders = Promise.resolve();
  listeners.clear();
}
