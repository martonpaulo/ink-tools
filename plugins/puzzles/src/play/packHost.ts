/**
 * The pack store's host port on the tablet for Puzzles (#503, #506): plugin-files' file module,
 * registered as `PuzzlesFiles` and held to the Ink Tools shared folder, sizes, hashes and reads an
 * installed pack, so puzzle-core's `readWordPack` checks a pack before it reads it. Puzzles only
 * reads packs: it has no `INTERNET` permission, so a download, a move, a delete or a write is
 * refused with its reason, never answered as done; the plugin with that permission installs them.
 */
import {NativeModules} from 'react-native';
import type {HostResult, PackHost} from '@ink-tools/pack-store';

/** The module's name; `PuzzlesPackage.java` `PACK_FILES_MODULE` names the same. */
export const PACK_FILES_MODULE = 'PuzzlesFiles';

/** The file module's calls a pack read uses (`Ink2PicFilesModule.java`). */
type PackFiles = {
  sha256File: (path: string) => Promise<string>;
  fileSize: (path: string) => Promise<number>;
  readText: (path: string) => Promise<string | null>;
};

/** Why every call that changes the store is refused here. */
export const READ_ONLY = 'Puzzles only reads installed language packs; it cannot download, move or write one';

const refused = async (): Promise<HostResult<never>> => ({ok: false, message: READ_ONLY});

/** `PackHost` over the module `modules` holds as `PACK_FILES_MODULE`; a missing module is each call's failure. */
export function devicePackHost(modules: Record<string, unknown> = NativeModules): PackHost {
  const call = async <T>(run: (files: PackFiles) => Promise<T>): Promise<HostResult<T>> => {
    const native = modules[PACK_FILES_MODULE] as PackFiles | undefined;
    if (!native) {
      return {ok: false, message: `MISSING: ${PACK_FILES_MODULE} is not loaded; check reactPackages in PluginConfig.json`};
    }
    try {
      return {ok: true, value: await run(native)};
    } catch (error) {
      const code = (error as {code?: string}).code ?? 'IO';
      return {ok: false, message: `${code}: ${error instanceof Error ? error.message : String(error)}`};
    }
  };
  return {
    sha256: path => call(files => files.sha256File(path)),
    size: path => call(files => files.fileSize(path)),
    readText: path => call(files => files.readText(path)),
    download: refused,
    move: refused,
    remove: refused,
    writeText: refused,
    makeFolder: refused,
  };
}
