/**
 * The device side of the pack store's host ports (#503, #728): `PackHost` and `PackNeedsHost` bound
 * to Lasso Actions' native file module (`LookupFiles`), which hashes, sizes, moves and downloads a
 * pack and reads the network and the free bytes, and to sn-adapter's shared folder probe. A failed
 * check never reads as ready: no network is offline, an unknown network is metered and unknown free
 * space is `null`, which the store counts as not enough.
 */
import {
  HostResult,
  PACK_CONFIG,
  PackHost,
  PackNeedsHost,
  PackResult,
  RemotePack,
  openPack,
  packFail,
  parseRemoteCatalog,
} from '@ink-tools/pack-store';
import {fetchTextWith, type PackOpener} from '@ink-tools/ink-core';
import {USER_AGENT} from './userAgent';
import {makeFolder, probeSharedFolder, SHARED_FOLDER, type Result} from '@ink-tools/sn-adapter/official';
import {callModule, deleteFile, LOOKUP_PROFILE, readText, writeText} from './profile';

/** The native module's pack methods (`Ink2PicFilesModule.java`). */
export type PackNative = {
  downloadPack: (url: string, path: string, maxBytes: number) => Promise<number>;
  sha256File: (path: string) => Promise<string>;
  fileSize: (path: string) => Promise<number>;
  moveFile: (from: string, to: string) => Promise<null>;
  freeBytes: (path: string) => Promise<number>;
  networkState: () => Promise<{online: boolean; metered: boolean}>;
};

/** What the binding calls; the tests give their own. */
export type PackDevice = {
  native: <T>(run: (native: PackNative) => Promise<T>) => Promise<Result<T>>;
  remove: (path: string) => Promise<Result<boolean>>;
  readText: (path: string) => Promise<Result<string | null>>;
  writeText: (path: string, text: string) => Promise<Result<null>>;
  makeFolder: (path: string) => Promise<Result<boolean>>;
  sharedFolderReady: () => Promise<boolean>;
};

const DEVICE: PackDevice = {
  native: run => callModule(LOOKUP_PROFILE.filesModule, run),
  remove: deleteFile,
  readText,
  writeText,
  makeFolder,
  sharedFolderReady: async () => {
    const probe = await probeSharedFolder();
    return probe.ok && probe.value.status === 'ready';
  },
};

function host<T>(result: Result<T>): HostResult<T> {
  return result.ok ? {ok: true, value: result.value} : {ok: false, message: result.message};
}

/** `PackHost` on the tablet. */
export function devicePackHost(device: PackDevice = DEVICE): PackHost {
  return {
    download: async (url, path) =>
      host(await device.native(files => files.downloadPack(url, path, PACK_CONFIG.maxPackBytes))),
    sha256: async path => host(await device.native(files => files.sha256File(path))),
    size: async path => host(await device.native(files => files.fileSize(path))),
    move: async (from, to) => host(await device.native(files => files.moveFile(from, to))),
    remove: async path => host(await device.remove(path)),
    readText: async path => host(await device.readText(path)),
    writeText: async (path, text) => host(await device.writeText(path, text)),
    makeFolder: async path => {
      const made = await device.makeFolder(path);
      if (!made.ok) {
        return {ok: false, message: made.message};
      }
      return made.value ? {ok: true, value: null} : {ok: false, message: `the folder ${path} was not made`};
    },
  };
}

/** `PackNeedsHost` on the tablet. */
export function devicePackNeeds(device: PackDevice = DEVICE): PackNeedsHost {
  const network = () => device.native(files => files.networkState());
  return {
    online: async () => {
      const state = await network();
      return state.ok && state.value.online;
    },
    metered: async () => {
      const state = await network();
      return !state.ok || state.value.metered;
    },
    sharedFolder: () => device.sharedFolderReady(),
    freeBytes: async () => {
      const free = await device.native(files => files.freeBytes(SHARED_FOLDER));
      return free.ok ? free.value : null;
    },
  };
}

/**
 * The packs one can download, read from the catalog URL (#728); a failed request is `BAD_CATALOG`,
 * never an empty list.
 */
export async function fetchPackCatalog(fetcher: typeof fetch = fetch): Promise<PackResult<RemotePack[]>> {
  try {
    return parseRemoteCatalog(await fetchTextWith(fetcher, USER_AGENT)(PACK_CONFIG.catalogUrl));
  } catch (error) {
    return packFail('BAD_CATALOG', `the catalog could not be read: ${String(error)}`);
  }
}

/**
 * Lookup's reader of an installed pack (#830): the store checks its size and hash, then the text is
 * read. No pack of the language is `null`, so the press can show the download step; any other
 * failure throws with its code, so the definition chain logs it and asks the next source.
 */
export function packOpener(store: PackHost = devicePackHost()): PackOpener {
  return async language => {
    const opened = await openPack(store, language);
    if (!opened.ok) {
      if (opened.code === 'NOT_INSTALLED') {
        return null;
      }
      throw new Error(`${opened.code}: ${opened.message}`);
    }
    const text = await store.readText(opened.value.path);
    if (!text.ok) {
      throw new Error(`HOST: read ${opened.value.path}: ${text.message}`);
    }
    if (text.value === null) {
      throw new Error(`HOST: ${opened.value.path} is gone`);
    }
    return text.value;
  };
}
