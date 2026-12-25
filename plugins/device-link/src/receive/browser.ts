/**
 * Ink Pages' browser extension over Wi-Fi (#972): the requests that `BrowserLink.java` decrypted from a
 * paired extension, answered here, and encrypted by Java into the body of the same request. Java owns
 * the pairing, the keys, the counter and the `Origin` and `Host` checks (`docs/security.md` › Ink Pages
 * over Wi-Fi); this file only decides what each request does.
 *
 * Requests (the decrypted JSON), each answered with its `status`:
 * - `{"request": "pull", "path": ...}`: 200 with the note's `bytes` and `sha256`; Java sends the note
 *   after the JSON.
 * - `{"request": "look", "path": ...}`: 200 with the note's `sha256` alone, so the extension asks whether
 *   a note changed with no pull (#493).
 * - `{"request": "list"}`: 200 with `folder`, the tablet's Note folder, `notes`, the path of each note
 *   under it, and `more`, true when the rest did not fit one answer (#493).
 * - `{"request": "page"}`: 200 with the note open on the tablet and its page from 0, the action `current`.
 * - `{"request": "edit", "args": {...}, "base": ...}`: the editor helper's action `edit`, as over the
 *   LocalSend route (`remote.ts`); with `base`, the SHA-256 of the copy the edit was made on, a note
 *   that changed since is refused 409 `changed` with nothing written. With no note open on the tablet
 *   it is refused 422 `no-note-open`, with nothing written, and the same edit can be sent again (#878).
 *   A `modifyElements` that moves a picture has its bytes as `png`, in base64, and no `file` (#995), and so has
 *   each picture of an `insertElements` the extension inserts (#264).
 * - `{"request": "edit-result", "edit": ...}`: the ledger's state of an edit's id (#888).
 * - `{"request": "forget"}`: 200, and Java deletes the pairing.
 *
 * A whole note is saved in three requests, as `save.js` of Ink Pages' extension asks (#994):
 * - `{"request": "stage", "path", "offset", "data", "last"}`: `data`, base64, is a part of the note's new
 *   copy, written hidden beside the note (`stagedPath`); offset 0 starts the copy anew, any other offset
 *   must be where the copy ends, else 409 `offset`. A part is at most `STAGE_MOST.bytes`, so a call stays
 *   under `BrowserLink.MAX_CALL_BYTES`. With `last`, 200 also has the copy's `sha256` as read back.
 * - `{"request": "swap", "path", "part", "replacing"}`: puts the copy, whose SHA-256 must be `part`, in
 *   the place of the note in one rename, only while the note has the SHA-256 `replacing` (null: none
 *   there). 409 `changed` when the note is another by now, 409 `open` while the note is the one open on
 *   the tablet, 404 `no-copy` when no copy has `part`; nothing moves in any of them.
 * - `{"request": "discard", "path"}`: 200 once the copy a stopped try left is gone.
 *
 * shortcut: `base` is read just before the edit runs, so a change the person makes on the tablet in the
 * moment between is not seen; the ledger and the helper's own checks still hold. A read of the note
 * inside the helper's write would close it, when the helper owns the base check.
 */
import {ActionRefused, type ActionResult, type FolderEntry, type Result} from '@ink-tools/sn-adapter/official';
import {EDITOR_FOLDER, isNotePath, NOTES_FOLDER} from '../editor/operations';
import {MAX_FILE_BYTES} from '../localsend/protocol';
import {Relay} from '../native';
import {STATUS, type RemoteEdit} from './remote';

/** What the browser route runs: the same actions as the action channel and the LocalSend route. */
export type BrowserActions = {
  edit: RemoteEdit;
  editResult: (args: Record<string, unknown>) => Promise<ActionResult>;
  current: () => Promise<ActionResult>;
  /** The entries straight in a folder, sn-adapter's official `listFolder`. */
  listFolder: (path: string) => Promise<Result<FolderEntry[]>>;
};

/** One answer: the JSON, a note to send after it, and whether the pairing ends. */
export type BrowserAnswer = {body: string; file: string | null; forget: boolean};

/** A SHA-256 as the extension writes it: 64 lowercase hex digits. */
const SHA256 = /^[0-9a-f]{64}$/;
/**
 * The most a list holds: what one answer carries, under `BrowserLink.MAX_ANSWER_JSON` (64 KiB), and the
 * folders read. shortcut: a Note folder with more notes than fit one answer lists the first only, with
 * `more`; a request that names where to go on comes when a person has that many notes.
 */
const LIST_MOST = {answerChars: 60 * 1024, folders: 500};

/**
 * The most one `stage` part holds: 512 KiB of note, 700 KiB as base64, under the 1 MiB a call may be.
 * A note over `MAX_FILE_BYTES` is refused 413 as it is pulled.
 */
const STAGE_MOST = {bytes: 512 * 1024};
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
/** Base64 writes each 3 bytes as 4 characters. */
const BASE64_RATIO = {bytes: 3, chars: 4};

let actions: BrowserActions | null = null;

/** Lets the browser route run edits and reads; null turns them off again. */
export function serveBrowser(next: BrowserActions | null): void {
  actions = next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const reply = (status: number, body: object, file: string | null = null, forget = false): BrowserAnswer => ({
  body: JSON.stringify({status, ...body}),
  file,
  forget,
});

/** The result of an action, without the line meant for the tablet's log. */
function result({line: _line, ...rest}: ActionResult): object {
  return rest;
}

/** Answers one decrypted request. Logs only the request's name and its status, never a path or a body. */
export async function handleBrowser(native: Relay, text: string, log: (line: string) => void): Promise<BrowserAnswer> {
  let request: unknown;
  try {
    request = JSON.parse(text);
  } catch {
    request = null;
  }
  if (!isRecord(request) || typeof request.request !== 'string') {
    log('browser: a request of an unknown shape was refused');
    return reply(STATUS.badRequest, {refusal: 'bad-request'});
  }
  const answer = await answerOne(native, request, actions);
  log(`browser: ${request.request.slice(0, 16)} answered ${JSON.parse(answer.body).status}`);
  return answer;
}

async function answerOne(native: Relay, request: Record<string, unknown>, served: BrowserActions | null): Promise<BrowserAnswer> {
  switch (request.request) {
    case 'forget':
      return reply(STATUS.done, {forgotten: true}, null, true);
    case 'pull':
      return pull(native, request.path);
    case 'look':
      return look(native, request.path);
    case 'list':
      return served === null ? reply(STATUS.noEditor, {refusal: 'no-editor'}) : list(served.listFolder);
    case 'page':
      return served === null ? reply(STATUS.noEditor, {refusal: 'no-editor'}) : run(() => served.current());
    case 'stage':
      return stage(native, request);
    case 'swap':
      return swap(native, request, served);
    case 'discard':
      return discard(native, request.path);
    case 'edit-result':
      return served === null ? reply(STATUS.noEditor, {refusal: 'no-editor'}) : run(() => served.editResult({edit: request.edit}));
    case 'edit':
      return served === null ? reply(STATUS.noEditor, {refusal: 'no-editor'}) : edit(native, request, served.edit);
    default:
      return reply(STATUS.badRequest, {refusal: 'bad-request'});
  }
}

async function pull(native: Relay, path: unknown): Promise<BrowserAnswer> {
  if (!isNotePath(path)) {
    return reply(STATUS.badRequest, {refusal: 'not-a-note'});
  }
  const info = await native.fileInfo(path);
  if (!info.ok) {
    return reply(STATUS.missing, {refusal: 'no-note'});
  }
  if (info.value.size > MAX_FILE_BYTES) {
    return reply(STATUS.tooLarge, {refusal: 'too-large'});
  }
  return reply(STATUS.done, {bytes: info.value.size, sha256: info.value.sha256}, path);
}

async function look(native: Relay, path: unknown): Promise<BrowserAnswer> {
  if (!isNotePath(path)) {
    return reply(STATUS.badRequest, {refusal: 'not-a-note'});
  }
  const info = await native.fileInfo(path);
  return info.ok ? reply(STATUS.done, {sha256: info.value.sha256}) : reply(STATUS.missing, {refusal: 'no-note'});
}

/** The copy of the note at `path` being staged: hidden, beside the note, and never a note itself. */
export function stagedPath(path: string): string {
  const at = path.lastIndexOf('/') + 1;
  return `${path.slice(0, at)}.${path.slice(at)}.part`;
}

async function stage(native: Relay, request: Record<string, unknown>): Promise<BrowserAnswer> {
  const {path, offset, data, last} = request;
  if (!isNotePath(path)) {
    return reply(STATUS.badRequest, {refusal: 'not-a-note'});
  }
  if (!Number.isInteger(offset) || (offset as number) < 0 || typeof data !== 'string' || !BASE64.test(data) || (last !== undefined && typeof last !== 'boolean')) {
    return reply(STATUS.badRequest, {refusal: 'bad-request'});
  }
  // The `=` padding is no byte of the note: a full part of 512 KiB ends in one (#1003).
  const padding = data.length - data.replace(/[=]+$/, '').length;
  const size = Math.floor((data.length * BASE64_RATIO.bytes) / BASE64_RATIO.chars) - padding;
  if (size > STAGE_MOST.bytes) {
    return reply(STATUS.badRequest, {refusal: 'bad-request'});
  }
  if ((offset as number) + size > MAX_FILE_BYTES) {
    return reply(STATUS.tooLarge, {refusal: 'too-large'});
  }
  const copy = stagedPath(path);
  const written = await native.writePart(copy, data, offset as number);
  if (!written.ok) {
    return reply(STATUS.failed, {ok: false, message: written.message});
  }
  if (!written.value) {
    return reply(STATUS.changed, {refusal: 'offset'});
  }
  if (last !== true) {
    return reply(STATUS.done, {});
  }
  const info = await native.fileInfo(copy);
  return info.ok ? reply(STATUS.done, {bytes: info.value.size, sha256: info.value.sha256}) : reply(STATUS.failed, {ok: false, message: info.message});
}

async function swap(native: Relay, request: Record<string, unknown>, served: BrowserActions | null): Promise<BrowserAnswer> {
  const {path, part, replacing} = request;
  if (!isNotePath(path)) {
    return reply(STATUS.badRequest, {refusal: 'not-a-note'});
  }
  if (typeof part !== 'string' || !SHA256.test(part) || (replacing !== null && (typeof replacing !== 'string' || !SHA256.test(replacing)))) {
    return reply(STATUS.badRequest, {refusal: 'bad-request'});
  }
  // Whether the note is open is asked first, and a tablet that cannot say writes nothing.
  if (served === null) {
    return reply(STATUS.noEditor, {refusal: 'no-editor'});
  }
  let open: unknown;
  try {
    open = (await served.current()).openNote;
  } catch (error) {
    return reply(STATUS.failed, {ok: false, message: (error as Error).message});
  }
  if (open === path) {
    return reply(STATUS.changed, {refusal: 'open'});
  }
  const copy = stagedPath(path);
  const staged = await native.fileInfo(copy);
  if (!staged.ok || staged.value.sha256 !== part) {
    return reply(STATUS.missing, {refusal: 'no-copy'});
  }
  const now = await native.fileInfo(path);
  if (replacing === null ? now.ok : !now.ok || now.value.sha256 !== replacing) {
    return reply(STATUS.changed, {refusal: 'changed'});
  }
  const moved = await native.replace(copy, path);
  return moved.ok && moved.value ? reply(STATUS.done, {swapped: true}) : reply(STATUS.failed, {ok: false, message: 'the copy could not be put in place'});
}

async function discard(native: Relay, path: unknown): Promise<BrowserAnswer> {
  if (!isNotePath(path)) {
    return reply(STATUS.badRequest, {refusal: 'not-a-note'});
  }
  const removed = await native.remove(stagedPath(path));
  return removed.ok ? reply(STATUS.done, {}) : reply(STATUS.failed, {ok: false, message: removed.message});
}

/** Every note under the Note folder, folder by folder, in name order; a folder that cannot be read fails it. */
async function list(listFolder: BrowserActions['listFolder']): Promise<BrowserAnswer> {
  const notes: string[] = [];
  const folders = [NOTES_FOLDER];
  let size = JSON.stringify({status: STATUS.done, folder: NOTES_FOLDER, notes: [], more: true}).length;
  let more = false;
  for (let read = 0; read < folders.length && !more; read += 1) {
    if (read === LIST_MOST.folders) {
      more = true;
      break;
    }
    const listed = await listFolder(folders[read]);
    if (!listed.ok) {
      return reply(STATUS.failed, {ok: false, message: listed.message});
    }
    const entries = [...listed.value].sort((one, other) => (one.path < other.path ? -1 : 1));
    for (const entry of entries) {
      if (entry.folder) {
        folders.push(`${entry.path}/`);
        continue;
      }
      const note = entry.path.slice(NOTES_FOLDER.length);
      if (!isNotePath(entry.path)) {
        continue;
      }
      size += JSON.stringify(note).length + 1;
      if (size > LIST_MOST.answerChars) {
        more = true;
        break;
      }
      notes.push(note);
    }
  }
  return reply(STATUS.done, {folder: NOTES_FOLDER, notes, more});
}

async function edit(native: Relay, request: Record<string, unknown>, apply: RemoteEdit): Promise<BrowserAnswer> {
  const {args, base} = request;
  if (!isRecord(args) || (base !== undefined && (typeof base !== 'string' || !SHA256.test(base)))) {
    return reply(STATUS.badRequest, {refusal: 'bad-request'});
  }
  if (base !== undefined) {
    if (!isNotePath(args.path)) {
      return reply(STATUS.badRequest, {refusal: 'not-a-note'});
    }
    const info = await native.fileInfo(args.path);
    if (!info.ok) {
      return reply(STATUS.missing, {refusal: 'no-note'});
    }
    if (info.value.sha256 !== base) {
      return reply(STATUS.changed, {refusal: 'changed', ok: false, written: 0});
    }
  }
  return withPictures(native, args, ready => run(() => apply(ready)));
}

/** How a PNG's own first bytes read in base64. */
const PNG_START = 'iVBORw0KGgo';

/**
 * Runs `work` with every operation's `png` (#995), and every inserted element's (#264), a picture's bytes in
 * base64, as a file the helper reads: written to `EDITOR_FOLDER` before, removed after. The receive loop answers
 * one request at a time, so a name by the operation's place, and the element's, is never in use twice, and a
 * repeat of an edit asks for the same.
 */
async function withPictures(
  native: Relay,
  args: Record<string, unknown>,
  work: (ready: Record<string, unknown>) => Promise<BrowserAnswer>,
): Promise<BrowserAnswer> {
  const files: string[] = [];
  const ops: unknown[] = [];
  /** `holder` with its `png` as a file named `name`, or the answer of a refusal: no PNG, or a file named too. */
  const asFile = async (holder: Record<string, unknown>, name: string): Promise<{ready: Record<string, unknown>} | {refused: BrowserAnswer}> => {
    const {png, ...rest} = holder;
    if (typeof png !== 'string' || !png.startsWith(PNG_START) || !BASE64.test(png) || rest.file !== undefined) {
      return {refused: reply(STATUS.badRequest, {refusal: 'bad-request'})};
    }
    const file = `${EDITOR_FOLDER}${name}.png`;
    files.push(file);
    const written = await native.writePart(file, png, 0);
    if (!written.ok) {
      return {refused: reply(STATUS.failed, {ok: false, message: written.message})};
    }
    return {ready: {...rest, file}};
  };
  try {
    for (const op of Array.isArray(args.ops) ? args.ops : []) {
      const at = ops.length;
      if (isRecord(op) && Array.isArray(op.elements) && op.elements.some((element) => isRecord(element) && element.png !== undefined)) {
        const elements: unknown[] = [];
        for (const element of op.elements) {
          if (!isRecord(element) || element.png === undefined) {
            elements.push(element);
            continue;
          }
          const made = await asFile(element, `browser-${at}-${elements.length}`);
          if ('refused' in made) {
            return made.refused;
          }
          elements.push(made.ready);
        }
        ops.push({...op, elements});
        continue;
      }
      if (!isRecord(op) || op.png === undefined) {
        ops.push(op);
        continue;
      }
      const made = await asFile(op, `browser-${at}`);
      if ('refused' in made) {
        return made.refused;
      }
      ops.push(made.ready);
    }
    return await work(files.length === 0 ? args : {...args, ops});
  } finally {
    for (const file of files) {
      await native.remove(file);
    }
  }
}

/** Runs an action: 200 with its result, 422 with a named refusal, 500 for any other failure. */
async function run(action: () => Promise<ActionResult>): Promise<BrowserAnswer> {
  try {
    return reply(STATUS.done, {ok: true, ...result(await action())});
  } catch (error) {
    if (error instanceof ActionRefused) {
      return reply(STATUS.editRefused, {ok: false, message: error.message, ...error.detail});
    }
    return reply(STATUS.failed, {ok: false, message: (error as Error).message});
  }
}
