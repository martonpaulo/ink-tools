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
 * - `{"request": "edit-result", "edit": ...}`: the ledger's state of an edit's id (#888).
 * - `{"request": "forget"}`: 200, and Java deletes the pairing.
 *
 * shortcut: `base` is read just before the edit runs, so a change the person makes on the tablet in the
 * moment between is not seen; the ledger and the helper's own checks still hold. A read of the note
 * inside the helper's write would close it, when the helper owns the base check.
 */
import {ActionRefused, type ActionResult, type FolderEntry, type Result} from '@ink-tools/sn-adapter/official';
import {isNotePath, NOTES_FOLDER} from '../editor/operations';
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
  return run(() => apply(args));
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
