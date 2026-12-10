/**
 * A JSON document a plugin keeps on disk across restarts, written atomically (#765): the new text
 * goes to `<file>.tmp`, then a move puts it in place, so a write cut off midway never leaves half a
 * file where the reader looks.
 *
 * The native move deletes the old file before its rename (`PackFiles.move`), so a crash between the
 * two leaves only the `.tmp`. The `.tmp` is always whole: the native `writeText` itself writes a
 * `.part` and renames it. So a read takes the file, and the `.tmp` only when the file is missing,
 * which it then moves in place (`readDurableText`, #808).
 *
 * A missing file is the codec's empty value, the migration from the in-memory start to the first
 * version. Any other unreadable file is an error, never a reset, and the store then refuses to
 * write over it, so the person's data stays for a fix.
 */

/** The file calls the store needs; each plugin's own files module fits it (BridgeFiles for Account Sync). */
export type DurableFiles = {
  /** Null when the file does not exist. */
  readText: (path: string) => Promise<string | null>;
  writeText: (path: string, text: string) => Promise<unknown>;
  /** Moves `from` over `to`, replacing it. */
  moveFile: (from: string, to: string) => Promise<unknown>;
  /** Succeeds when the file is gone afterwards, also when it never existed. */
  deleteFile: (path: string) => Promise<unknown>;
};

/** How one document reads and writes, and its schema version. */
export type DurableCodec<T> = {
  version: number;
  /** The value before any file exists. */
  empty: () => T;
  /** The data of a file of this version or older (`from`); throws on a malformed one. */
  decode: (data: unknown, from: number) => T;
  encode: (value: T) => unknown;
};

export type DurableLoad<T> =
  | {ok: true; value: T; from: 'file' | 'none'}
  | {ok: false; message: string};

export type DurableStore<T> = {
  path: string;
  load: () => Promise<DurableLoad<T>>;
  /** Writes the value; refused while the last load failed, and throws when a file call fails. */
  save: (value: T) => Promise<void>;
  /** Deletes the file and its temporary copy, and allows writes again. */
  clear: () => Promise<void>;
};

/** The temporary file a save writes before it moves it in place. */
export const durableTempPath = (path: string): string => `${path}.tmp`;

/**
 * The text of a file written through `<file>.tmp` and a move: the file, else the `.tmp` a crash
 * between the move's delete and its rename left alone, moved in place first so the file is there
 * again (#808). A `.tmp` beside the file is left as it is: it may be a save between its write and
 * its move, which that move still needs; the next save writes over it.
 */
export async function readDurableText(
  files: Pick<DurableFiles, 'readText' | 'moveFile'>,
  path: string,
): Promise<string | null> {
  const text = await files.readText(path);
  if (text !== null) {
    return text;
  }
  const temp = durableTempPath(path);
  const saved = await files.readText(temp);
  if (saved !== null) {
    await files.moveFile(temp, path);
  }
  return saved;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The value of one file's text, or why it does not read. */
function parse<T>(text: string, codec: DurableCodec<T>): T {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('it is not JSON');
  }
  const doc = raw as {version?: unknown; data?: unknown} | null;
  if (!doc || typeof doc !== 'object' || !Number.isInteger(doc.version) || !('data' in doc)) {
    throw new Error('it has no version and data');
  }
  const version = doc.version as number;
  if (version > codec.version) {
    throw new Error(`it is version ${version}, written by a newer build than this one (${codec.version})`);
  }
  if (version < 1) {
    throw new Error(`its version ${version} is not one this build reads`);
  }
  return codec.decode(doc.data, version);
}

export function createDurableStore<T>(files: DurableFiles, path: string, codec: DurableCodec<T>): DurableStore<T> {
  const temp = durableTempPath(path);
  /** Why the last load failed; while set, nothing is written over the file. */
  let unreadable: string | null = null;

  async function load(): Promise<DurableLoad<T>> {
    try {
      const text = await readDurableText(files, path);
      if (text === null) {
        unreadable = null;
        return {ok: true, value: codec.empty(), from: 'none'};
      }
      const value = parse(text, codec);
      unreadable = null;
      return {ok: true, value, from: 'file'};
    } catch (error) {
      unreadable = `${path} does not read: ${reason(error)}`;
      return {ok: false, message: unreadable};
    }
  }

  async function save(value: T): Promise<void> {
    if (unreadable !== null) {
      throw new Error(`not saved, as ${unreadable}`);
    }
    await files.writeText(temp, JSON.stringify({version: codec.version, data: codec.encode(value)}));
    await files.moveFile(temp, path);
  }

  async function clear(): Promise<void> {
    await files.deleteFile(path);
    await files.deleteFile(temp);
    unreadable = null;
  }

  return {path, load, save, clear};
}
