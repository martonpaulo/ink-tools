/**
 * The Developer Tools' store, log level and export (#766): off by default, kept in its own file,
 * an unreadable file never written over, the logs newest first, and one export file named by its
 * path.
 */
import '../testing/profile';
import {EXPORT_FOLDER, fail, MODULE_CODE, ok, type Result} from '@ink-tools/sn-adapter/official';
import {
  DEVELOPER_TOOLS_FILE,
  developerTools,
  diagnosticsText,
  exportPath,
  type DeveloperToolsFiles,
} from '../src/developerTools';
import {BRIEF_DETAILED_MAX, detailedLogs, log, logged, logLines, setDetailedLogs, startLog} from '../src/log';

const DIR = '/private/plugin';
const FILE = `${DIR}/${DEVELOPER_TOOLS_FILE}`;
const PLUGIN = {name: 'Smart Pen', versionName: '0.2.0 beta 1'};
const AT = new Date(2026, 11, 9, 17, 5, 3);

function files(
  disk: Record<string, string> = {},
  options: {noDir?: boolean; unreadable?: boolean; unwritable?: boolean; writeRefused?: boolean} = {},
): DeveloperToolsFiles & {disk: Record<string, string>} {
  return {
    disk,
    askWrite: async () => ok(!options.writeRefused),
    privateDir: async () => (options.noDir ? fail(MODULE_CODE, 'no folder') : ok(DIR)),
    readText: async (path): Promise<Result<string | null>> =>
      options.unreadable ? fail(MODULE_CODE, 'IO: locked') : ok(disk[path] ?? null),
    writeText: async (path, text) => {
      if (options.unwritable) {
        return fail(MODULE_CODE, 'OUTSIDE_ROOTS: refused');
      }
      disk[path] = text;
      return ok(null);
    },
  };
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  startLog();
  setDetailedLogs(false);
});
afterEach(() => jest.restoreAllMocks());

describe('the stored switch', () => {
  it('is off by default, with normal logs', async () => {
    const tools = developerTools(PLUGIN, files());
    expect(await tools.read()).toEqual({show: false, detailed: false});
    expect(detailedLogs()).toBe(false);
  });

  it('is kept in its own file and read back on the next runtime', async () => {
    const port = files();
    expect(await developerTools(PLUGIN, port).save({show: true, detailed: true})).toEqual(ok(true));
    expect(JSON.parse(port.disk[FILE])).toEqual({show: true, detailed: true});
    setDetailedLogs(false);
    expect(await developerTools(PLUGIN, port).read()).toEqual({show: true, detailed: true});
    expect(detailedLogs()).toBe(true);
  });

  it('never writes over a file it could not read, and says so', async () => {
    const port = files({[FILE]: '{"show": true}'}, {unreadable: true});
    const tools = developerTools(PLUGIN, port);
    expect(await tools.read()).toEqual({show: false, detailed: false});
    const saved = await tools.save({show: true, detailed: false});
    expect(saved.ok).toBe(false);
    expect(port.disk[FILE]).toBe('{"show": true}');
    // The change still lasts for the session.
    expect(await tools.read()).toEqual({show: true, detailed: false});
  });

  it('uses the defaults with no private folder, and refuses the write', async () => {
    const port = files({}, {noDir: true});
    const tools = developerTools(PLUGIN, port);
    expect(await tools.read()).toEqual({show: false, detailed: false});
    expect((await tools.save({show: true, detailed: false})).ok).toBe(false);
    expect(port.disk).toEqual({});
  });

  it('ignores a value that is not a boolean, and logs it', async () => {
    const tools = developerTools(PLUGIN, files({[FILE]: '{"show": "yes", "detailed": true}'}));
    expect(await tools.read()).toEqual({show: false, detailed: true});
    expect(logLines().some(line => line.includes('show "yes" is ignored'))).toBe(true);
  });
});

describe('Detailed Logs', () => {
  const long = {text: 'x'.repeat(500)};

  it('keeps a call answer whole at the detailed level, cut at the normal one', async () => {
    await logged('recognizeElements', async () => ok(long));
    expect(logLines()[1]).toContain('…(');
    const port = files();
    await developerTools(PLUGIN, port).save({show: true, detailed: true});
    await logged('recognizeElements', async () => ok(long));
    expect(logLines()[logLines().length - 1]).toContain(JSON.stringify(long));
    expect(BRIEF_DETAILED_MAX).toBeGreaterThan(JSON.stringify(long).length);
  });
});

describe('the logs', () => {
  it('lists the run log newest first, and tells each new line', async () => {
    const tools = developerTools(PLUGIN, files());
    log('first');
    log('second');
    expect(tools.lines()[0]).toMatch(/second$/);
    const seen: string[][] = [];
    const stop = tools.onLines(lines => seen.push(lines));
    log('third');
    stop();
    log('fourth');
    expect(seen).toHaveLength(1);
    expect(seen[0][0]).toMatch(/third$/);
  });

  it('exports the run log to one file in the export folder and answers its path', async () => {
    const port = files();
    const tools = developerTools(PLUGIN, port, () => AT);
    log('a line');
    const done = await tools.exportLogs();
    const path = `${EXPORT_FOLDER}/smart-pen-logs-20261209-170503.txt`;
    expect(done).toEqual(ok(path));
    expect(exportPath(PLUGIN.name, AT)).toBe(path);
    const text = port.disk[path];
    expect(text.split('\n')[0]).toBe('Smart Pen 0.2.0 beta 1, logs exported 20261209-170503, 1 lines');
    expect(text).toContain('a line');
  });

  it('exports a text of its own kind beside the logs, as written (#790)', async () => {
    const port = files();
    const done = await developerTools(PLUGIN, port, () => AT).exportText('verify', 'matched: 1\n');
    const path = `${EXPORT_FOLDER}/smart-pen-verify-20261209-170503.txt`;
    expect(done).toEqual(ok(path));
    expect(port.disk[path]).toBe('matched: 1\n');
  });

  it('exports an empty log as a file with its header, never as nothing', async () => {
    const port = files();
    const done = await developerTools(PLUGIN, port, () => AT).exportLogs();
    expect(done.ok).toBe(true);
    expect(port.disk[(done as {value: string}).value]).toContain('0 lines');
  });

  it('answers why an export failed', async () => {
    const done = await developerTools(PLUGIN, files({}, {unwritable: true}), () => AT).exportLogs();
    expect(done).toMatchObject({ok: false, message: 'OUTSIDE_ROOTS: refused'});
  });

  it('asks for FILE:WRITE first and writes nothing when it is refused', async () => {
    const port = files({}, {writeRefused: true});
    const done = await developerTools(PLUGIN, port, () => AT).exportLogs();
    expect(done).toMatchObject({ok: false, message: 'FILE:WRITE was not allowed'});
    expect(port.disk).toEqual({});
  });
});

describe('Copy Diagnostics (#778)', () => {
  const TOKEN = 'fixture-token-0123456789';
  const ACCOUNT = 'sync-user@example.invalid';
  const TITLE = 'Buy milk for the party';

  test('names each need and last run from the allow-list, and no token, account or task title', () => {
    // The fixture slips each private value in where a careless caller could: an id, a module name,
    // and fields the type does not have.
    const text = diagnosticsText({
      plugin: {name: 'Account Sync', versionName: '0.9.0 beta 3'},
      at: AT,
      needs: [
        {module: 'todo', id: 'helper', status: 'missing'},
        {module: 'calendar', id: 'internet', status: 'ready'},
        {module: 'todo', id: TITLE, status: 'unknown'},
        {module: ACCOUNT, id: 'clock', status: 'ready'},
      ],
      runs: [
        {module: 'todo', at: AT.getTime(), added: 2, changed: 1, removed: 0, errors: 1, warnings: 0, ...{error: TOKEN, title: TITLE}},
        {module: 'digest', at: AT.getTime(), added: 0, changed: 0, removed: 0, errors: 0, warnings: 0, notRun: true},
      ],
      ...{token: TOKEN, account: ACCOUNT},
    });
    for (const secret of [TOKEN, ACCOUNT, TITLE, 'fixture-token', 'example.invalid', 'milk']) {
      expect(text).not.toContain(secret);
    }
    expect(text.split('\n')).toEqual([
      'Account Sync 0.9.0 beta 3, diagnostics 20261209-170503',
      'Needs:',
      '- todo helper: missing',
      '- calendar internet: ready',
      '- todo other: unknown',
      '- other clock: ready',
      'Last runs:',
      '- todo 20261209-170503: added 2, changed 1, removed 0, errors 1, warnings 0',
      '- digest 20261209-170503: not run, errors 0, warnings 0',
      '',
    ]);
  });

  test('with nothing checked and no run yet, it still says so', () => {
    const text = diagnosticsText({plugin: PLUGIN, at: AT, needs: [], runs: []});
    expect(text).toBe('Smart Pen 0.2.0 beta 1, diagnostics 20261209-170503\nNeeds:\n- none checked\nLast runs:\n- none yet\n');
  });
});
