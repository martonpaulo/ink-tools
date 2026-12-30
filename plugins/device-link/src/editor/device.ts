/**
 * The tablet behind the editor helper's EditHost (#312): each method one sn-adapter call, no rule
 * of its own. The request file is read with Device Link's own `RelayLocalSend.readText`.
 */
import {
  buildElement,
  deleteElements,
  deleteKeyWord,
  getPageKeyWords,
  elementBounds,
  deletePageElements,
  getCurrentFilePath,
  getCurrentPageNum,
  getElementDropping as getElement,
  getNoteTotalPageNum,
  insertElements,
  insertKeyWord,
  insertNotePage,
  insertPageElements,
  lassoElements,
  listFolder,
  modifyElements,
  modifyPageElements,
  nativeTimers,
  noteSystemTemplates,
  onLayer,
  placeElement,
  removeNotePage,
  restyleElement,
  restrokeElement,
  retextElement,
  saveCurrentNote,
  setLassoTitle,
  timerWait,
  transformElement,
  ACTION_FILE,
  getPluginDirPath,
  type Result,
} from '@ink-tools/sn-adapter/official';
import {type Relay, TICKS_MODULE} from '../native';
import {EDITOR_FOLDER, PAGE, type EditHost} from './operations';
import {EditLedger} from './ledger';
import type {PenGate} from './penGate';
import type {TemplateHost} from './templates';
import type {CurrentHost} from './current';

/** Where inkctl writes the request: `ACTION_PLUGINS['device-link']` in cli/inkctl/src/inkctl. */
export const EDITOR_ACTION_PATH = `${EDITOR_FOLDER}${ACTION_FILE}`;

/** The request file's text, null when there is none; a failed read throws, and the channel reads again later. */
export async function readEditorRequest(native: Relay): Promise<string | null> {
  const text = await native.readText(EDITOR_ACTION_PATH);
  if (!text.ok) {
    throw new Error(text.message);
  }
  return text.value;
}

/**
 * The ledger of edit ids (#888), in the plugin's private folder: Free in Settings › Storage empties
 * EDITOR_FOLDER, and an emptied ledger would say an edit never arrived.
 */
export function deviceEditLedger(native: Relay, pluginDir: () => Promise<Result<string>> = getPluginDirPath): EditLedger {
  const inFolder = async <T>(call: (path: string) => Promise<Result<T>>): Promise<Result<T>> => {
    const dir = await pluginDir();
    return dir.ok ? call(`${dir.value}/edits.json`) : dir;
  };
  return new EditLedger({
    read: () => inFolder(path => native.readText(path)),
    write: text => inFolder(path => native.writeText(path, text)),
  });
}

export function deviceEditHost(pen: PenGate): EditHost & TemplateHost & CurrentHost {
  return {
    openNote: getCurrentFilePath,
    currentPage: getCurrentPageNum,
    saveOpenNote: saveCurrentNote,
    pageCount: getNoteTotalPageNum,
    build: buildElement,
    getElement,
    place: placeElement,
    retext: retextElement,
    restyle: restyleElement,
    restroke: restrokeElement,
    transform: (element, page, matrix) => transformElement(element, page, matrix, PAGE),
    insertOpen: (page, elements, layer) => insertPageElements(elements, page, layer),
    insertByPath: (path, page, elements, layer) => insertElements(path, page, onLayer(elements, layer)),
    modifyOpen: (page, elements, layer) => modifyPageElements(elements, page, layer ?? null),
    modifyByPath: (path, page, elements, layer) => modifyElements(path, page, onLayer(elements, layer)),
    deleteOpen: (page, nums) => deletePageElements(nums, page),
    deleteByPath: deleteElements,
    insertPage: insertNotePage,
    removePage: removeNotePage,
    insertKeyword: insertKeyWord,
    deleteKeyword: deleteKeyWord,
    keywords: getPageKeyWords,
    bounds: elementBounds,
    lasso: lassoElements,
    setTitle: setLassoTitle,
    penIdle: () => pen.idle(),
    wait: ms => timerWait(nativeTimers(TICKS_MODULE), ms),
    systemTemplates: noteSystemTemplates,
    listFolder,
  };
}
