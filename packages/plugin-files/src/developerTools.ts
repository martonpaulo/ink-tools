/**
 * The Developer Tools every plugin's Settings shows behind one switch (#766, owner 2026-12-09):
 * the stored switch and the «Detailed Logs» level, the run log newest first, and «Export Logs».
 * ui-kit's `useDeveloperTools` draws the section over what `developerTools` returns; each plugin
 * binds it to its own file module, so this tier names no module.
 *
 * The switch lives in `developer-tools.json` in the plugin's private folder, apart from the
 * plugin's own `settings.json`, so a plugin's reset never turns it off, as Leve's «Show Debug tab»
 * survives Restore Defaults. A missing file is the defaults; an unreadable one is kept aside and
 * never written over (`loadSettings`, #94, #99).
 */
import {
  EXPORT_FOLDER,
  fail,
  hasPermission,
  isGranted,
  MODULE_CODE,
  ok,
  PERMISSION_FILE_WRITE,
  requestPermission,
  type Result,
} from '@ink-tools/sn-adapter/official';
import {readText, writeText} from './files';
import {log, logLines, onLog, setDetailedLogs} from './log';
import {safeFileName} from './paths';
import {pluginFolder} from './session';
import {loadSettings, type SettingsCodec} from './settings';
import {StorageError, type TextStore} from './text';

export type DeveloperToolsSettings = {
  /** «Show Developer Tools» in About: the section shows while it is on. */
  show: boolean;
  /** «Detailed Logs»: the log's detailed level (`setDetailedLogs`). */
  detailed: boolean;
};

export const DEVELOPER_TOOLS_FILE = 'developer-tools.json';

export const defaultDeveloperTools = (): DeveloperToolsSettings => ({show: false, detailed: false});

const KEYS = ['show', 'detailed'] as const;

/** The file's codec: each key a boolean, a missing or wrong one its default, and the problem logged. */
export const DEVELOPER_TOOLS_CODEC: SettingsCodec<DeveloperToolsSettings> = {
  parse: text => {
    const settings = defaultDeveloperTools();
    if (text === null) {
      return {settings, problems: []};
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return {settings, problems: ['developer tools: the file is not JSON; the defaults are used']};
    }
    const problems: string[] = [];
    for (const key of KEYS) {
      const value = (raw as Record<string, unknown> | null)?.[key];
      if (typeof value === 'boolean') {
        settings[key] = value;
      } else if (value !== undefined) {
        problems.push(`developer tools: ${key} ${JSON.stringify(value)} is ignored`);
      }
    }
    return {settings, problems};
  },
  serialize: settings => `${JSON.stringify(settings, null, 2)}\n`,
  describe: settings => `developer tools ${settings.show ? 'shown' : 'hidden'}, detailed logs ${settings.detailed ? 'on' : 'off'}`,
};

/**
 * The file calls the tools need, from the plugin's own file module: `readText` answers null for a
 * file that is not there. Every plugin's module has these three, whatever its name.
 */
export type DeveloperToolsFiles = {
  privateDir: () => Promise<Result<string>>;
  readText: (path: string) => Promise<Result<string | null>>;
  writeText: (path: string, text: string) => Promise<Result<unknown>>;
  /**
   * Whether the plugin may write in shared storage, asking the person when it may not: the export
   * folder needs FILE:WRITE, which the host refuses with no dialog when nobody asked (Account Sync,
   * Manta, 2026-12-09). Absent, `askFileWrite`.
   */
  askWrite?: () => Promise<Result<boolean>>;
};

/** FILE:WRITE granted now, or asked for once while the view shows; true when the host allows it. */
export async function askFileWrite(): Promise<Result<boolean>> {
  const has = await hasPermission(PERMISSION_FILE_WRITE);
  if (has.ok && has.value) {
    return has;
  }
  const asked = await requestPermission(PERMISSION_FILE_WRITE);
  return asked.ok ? ok(isGranted(asked.value)) : asked;
}

/** The calls of a plugin whose file module is this package's, through its profile (Lasso Actions, Smart Pen). */
export const PROFILE_DEVELOPER_FILES: DeveloperToolsFiles = {privateDir: pluginFolder, readText, writeText};

/** What ui-kit's Developer Tools section reads and calls (ui-kit's `DeveloperToolsPort`). */
export type DeveloperTools = {
  /** The stored switch and level, read once per runtime; the level is set from it. */
  read: () => Promise<DeveloperToolsSettings>;
  /** Keeps `next` for the session and writes it; a failure says why, and the change still lasts. */
  save: (next: DeveloperToolsSettings) => Promise<Result<true>>;
  /** The run log, newest first. */
  lines: () => string[];
  /** Calls `listener` with the run log, newest first, at each new line; returns its stop. */
  onLines: (listener: (lines: string[]) => void) => () => void;
  /** Writes the run log to one file in the export folder; answers its path. */
  exportLogs: () => Promise<Result<string>>;
  /** Writes `text` to one `<plugin>-<kind>-<stamp>.txt` in the export folder, as `exportLogs` does (#790). */
  exportText: (kind: string, text: string) => Promise<Result<string>>;
};

/** A plugin as its PluginConfig.json names it. */
export type DeveloperToolsPlugin = {name: string; versionName: string};

const pad = (value: number) => String(value).padStart(2, '0');

/** `20261209-170503`, the local time, for a file name that sorts by time. */
export function exportStamp(at: Date): string {
  const day = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}`;
  return `${day}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
}

/** The export's path: `<EXPORT>/<plugin>-<kind>-<stamp>.txt`, the plugin's name in lower case with dashes. */
export function exportPath(plugin: string, at: Date, folder: string = EXPORT_FOLDER, kind = 'logs'): string {
  return `${folder}/${safeFileName(plugin.toLowerCase())}-${kind}-${exportStamp(at)}.txt`;
}

/** The port's Result calls as the TextStore `loadSettings` reads through: a failure throws. */
function textStore(files: DeveloperToolsFiles): TextStore {
  return {
    readText: async path => {
      const read = await files.readText(path);
      if (!read.ok) {
        throw new StorageError(read);
      }
      return read.value;
    },
    writeText: async (path, text) => {
      const written = await files.writeText(path, text);
      if (!written.ok) {
        throw new StorageError(written);
      }
    },
  };
}

export function developerTools(
  plugin: DeveloperToolsPlugin,
  files: DeveloperToolsFiles,
  now: () => Date = () => new Date(),
): DeveloperTools {
  let current: DeveloperToolsSettings | null = null;
  let path: string | null = null;
  /** Why this runtime could not read the file; while set, nothing is written over it. */
  let readFailure: string | null = null;

  const read = async (): Promise<DeveloperToolsSettings> => {
    if (current === null) {
      const dir = await files.privateDir();
      if (dir.ok) {
        path = `${dir.value.replace(/\/+$/, '')}/${DEVELOPER_TOOLS_FILE}`;
        const loaded = await loadSettings(DEVELOPER_TOOLS_CODEC, textStore(files), path, null);
        current = loaded.settings;
        readFailure = loaded.readFailure;
      } else {
        readFailure = `no private folder (${dir.message})`;
        log(`developer tools: ${readFailure}; the defaults are used`);
        current = defaultDeveloperTools();
      }
      setDetailedLogs(current.detailed);
    }
    return current;
  };

  const save = async (next: DeveloperToolsSettings): Promise<Result<true>> => {
    // The first read finds the file and whether it may be written over.
    await read();
    current = next;
    setDetailedLogs(next.detailed);
    log(`developer tools: ${DEVELOPER_TOOLS_CODEC.describe(next)}`);
    if (readFailure !== null || path === null) {
      return fail(MODULE_CODE, `not saved, the file could not be read (${readFailure}); the change lasts for this session`);
    }
    const written = await files.writeText(path, DEVELOPER_TOOLS_CODEC.serialize(next));
    return written.ok ? ok(true) : written;
  };

  const newestFirst = (lines: string[]) => [...lines].reverse();

  const exportText = async (kind: string, text: string, at: Date = now()): Promise<Result<string>> => {
    const target = exportPath(plugin.name, at, EXPORT_FOLDER, kind);
    const allowed = await (files.askWrite ?? askFileWrite)();
    if (!allowed.ok || !allowed.value) {
      const why = allowed.ok ? 'FILE:WRITE was not allowed' : `FILE:WRITE could not be asked: ${allowed.message}`;
      log(`developer tools: export failed: ${why}`);
      return fail(MODULE_CODE, why);
    }
    const written = await files.writeText(target, text);
    log(written.ok ? `developer tools: ${kind} exported to ${target}` : `developer tools: export failed: ${written.message}`);
    return written.ok ? ok(target) : written;
  };

  const exportLogs = (): Promise<Result<string>> => {
    const at = now();
    const lines = logLines();
    const header = `${plugin.name} ${plugin.versionName}, logs exported ${exportStamp(at)}, ${lines.length} lines`;
    return exportText('logs', [header, ...lines, ''].join('\n'), at);
  };

  return {
    read,
    save,
    lines: () => newestFirst(logLines()),
    onLines: listener => onLog(lines => listener(newestFirst(lines))),
    exportLogs,
    exportText: (kind, text) => exportText(kind, text),
  };
}

/** One need as Copy Diagnostics names it: its stable id and its state, never its sentence. */
export type DiagnosticsNeed = {module: string; id: string; status: 'ready' | 'missing' | 'unknown'};

/** One module's last run as Copy Diagnostics names it: its time and counts, never its error text. */
export type DiagnosticsRun = {
  module: string;
  at: number;
  added: number;
  changed: number;
  removed: number;
  errors: number;
  warnings: number;
  notRun?: boolean;
};

export type DiagnosticsInput = {
  plugin: DeveloperToolsPlugin;
  at: Date;
  needs: readonly DiagnosticsNeed[];
  runs: readonly DiagnosticsRun[];
};

/** An id or a module name as given when it is a plain identifier, else `other`: no free text gets through. */
const IDENTIFIER = /^[a-z0-9][a-z0-9:._-]{0,39}$/i;
const identifier = (text: string): string => (IDENTIFIER.test(text) ? text : 'other');
const count = (value: number): string => (Number.isFinite(value) ? String(Math.max(0, Math.trunc(value))) : '?');

/**
 * «Copy Diagnostics» (#778): plain text for a bug report, built from an allow-list of fields, each
 * need's id and state, the plugin's name and version, and each module's last run as its time and
 * counts. It takes no token, account name, task text or log line, so none can reach it; an id that
 * is not a plain identifier reads `other`.
 */
export function diagnosticsText({plugin, at, needs, runs}: DiagnosticsInput): string {
  const lines = [`${plugin.name} ${plugin.versionName}, diagnostics ${exportStamp(at)}`, 'Needs:'];
  lines.push(...(needs.length ? needs.map(need => `- ${identifier(need.module)} ${identifier(need.id)}: ${need.status}`) : ['- none checked']));
  lines.push('Last runs:');
  lines.push(
    ...(runs.length
      ? runs.map(run => {
          const when = Number.isFinite(run.at) ? exportStamp(new Date(run.at)) : '?';
          const what = run.notRun
            ? 'not run'
            : `added ${count(run.added)}, changed ${count(run.changed)}, removed ${count(run.removed)}`;
          return `- ${identifier(run.module)} ${when}: ${what}, errors ${count(run.errors)}, warnings ${count(run.warnings)}`;
        })
      : ['- none yet']),
  );
  return `${lines.join('\n')}\n`;
}
