/**
 * Image Editing's native modules (#136, #717): its own edits under Lasso Actions' name for them,
 * and Lasso Actions' file module (#142); `native-modules.json` names both, so the two plugins
 * installed side by side never register one name twice. Each call is a Result; a rejection keeps
 * the module's text code (`NOT_FOUND`, `TOO_LARGE`, `IO`) in `moduleCode`.
 */
import {NativeModules} from 'react-native';
import {
  fail,
  MODULE_CODE,
  ok,
  Result,
} from '@ink-tools/sn-adapter/official';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import nativeModules from '../../native-modules.json';

export const IMAGE_MODULE = nativeModules.retouch;
export const FILES_MODULE = nativeModules.files;

/** The edits the Java side runs; Undo and Restore Original need no pixel work. */
export type PixelEdit =
  | 'enhance'
  | 'lighter'
  | 'darker'
  | 'rotate'
  | 'mirror'
  | 'flip'
  | 'invert'
  | 'trim'
  | 'background'
  | 'sticker'
  | 'document'
  | 'crop'
  | 'erase'
  | StyleId;

/**
 * The grid's styles (#133), each ending on the screen's greys. The registry item
 * `image-editing.styles` owns the list, which Note Editor reads too (#356).
 */
export type StyleId = (typeof REGISTRY.imageEditingStyles.styles)[number];

/** The names of a style's options, from the same registry item. */
export type StyleOption = (typeof REGISTRY.imageEditingStyles.options)[number];

/**
 * A style's two options (#133): `transparent` clears near-white pixels so the page template shows
 * through; `thick` widens Line Art's lines. The other edits ignore them.
 */
export type StyleOptions = Record<StyleOption, boolean>;

export const NO_OPTIONS: StyleOptions = {transparent: false, thick: false};

/**
 * The result's size, and where its top left sits in the picture it came from: 0, 0 for every edit
 * but Trim, which cuts the margin off, and Crop, which cuts to the drawn box (#132).
 */
export type Edited = {
  width: number;
  height: number;
  left: number;
  top: number;
  ms: number;
  /** Document's page corners from the top left clockwise, or `none` (#137). */
  quad?: string;
};

type Native = {
  edit(
    edit: PixelEdit,
    srcPath: string,
    beforePath: string,
    destPath: string,
    width: number,
    height: number,
    pageWidth: number,
    transparent: boolean,
    thick: boolean,
  ): Promise<Edited>;
  crop(
    srcPath: string,
    beforePath: string,
    destPath: string,
    width: number,
    height: number,
    boxLeft: number,
    boxTop: number,
    boxWidth: number,
    boxHeight: number,
  ): Promise<Edited>;
  erase(
    srcPath: string,
    beforePath: string,
    destPath: string,
    width: number,
    height: number,
    points: number[],
    ends: number[],
  ): Promise<Edited>;
  /** The debug switch's folder, or null to turn it off (#134). */
  setDebugFolder(folder: string | null): Promise<boolean>;
  /**
   * The picture's own PNG from the saved note, for the picture whose frame lies within `tolerance`
   * of the rect, written to `destPath` at `width` x `height`, its size on the page (#522); `path`
   * is empty when no saved picture lies there.
   */
  notePicture(
    notePath: string,
    page: number,
    pageWidth: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
    tolerance: number,
    width: number,
    height: number,
    destPath: string,
  ): Promise<NotePicture>;
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<null>;
  deleteFile(path: string): Promise<boolean>;
  /** The names in a folder, or null when it does not exist (#182). */
  listDir(path: string): Promise<string[] | null>;
  /** Each entry of a folder with its bytes, or null when it does not exist (#645). */
  listSizes(path: string): Promise<{name: string; bytes: number}[] | null>;
};

const MODULE_OF: Record<keyof Native, string> = {
  edit: IMAGE_MODULE,
  crop: IMAGE_MODULE,
  erase: IMAGE_MODULE,
  setDebugFolder: IMAGE_MODULE,
  notePicture: IMAGE_MODULE,
  readText: FILES_MODULE,
  writeText: FILES_MODULE,
  deleteFile: FILES_MODULE,
  listDir: FILES_MODULE,
  listSizes: FILES_MODULE,
};

/** A picture read from the saved note: its file, empty when none, and its size (#522). */
export type NotePicture = {path: string; ms: number};

/** Every call as a Result; MISSING when PluginHost did not load the module. */
export type RetouchNative = {
  [K in keyof Native]: (
    ...args: Parameters<Native[K]>
  ) => Promise<Result<Awaited<ReturnType<Native[K]>>>>;
};

export function retouchNative(
  modules: Record<string, unknown> = NativeModules,
): RetouchNative {
  const call =
    <K extends keyof Native>(name: K) =>
    async (...args: Parameters<Native[K]>) => {
      const moduleName = MODULE_OF[name];
      const native = modules[moduleName] as Native | undefined;
      if (!native) {
        return fail(
          MODULE_CODE,
          `MISSING: ${moduleName} is not loaded; check reactPackages`,
          'MISSING',
        );
      }
      try {
        const run = native[name] as (...a: unknown[]) => Promise<unknown>;
        return ok(await run(...args));
      } catch (error) {
        const code = (error as {code?: string}).code ?? 'IO';
        const message = (error as {message?: string}).message ?? code;
        return fail(MODULE_CODE, message, code);
      }
    };
  return {
    edit: call('edit'),
    crop: call('crop'),
    erase: call('erase'),
    setDebugFolder: call('setDebugFolder'),
    notePicture: call('notePicture'),
    readText: call('readText'),
    writeText: call('writeText'),
    deleteFile: call('deleteFile'),
    listDir: call('listDir'),
    listSizes: call('listSizes'),
  } as RetouchNative;
}
