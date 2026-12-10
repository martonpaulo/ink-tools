/** Ink Tools Helper's three states from the apps module and the foreground file (#778). */
import {helperAppState, nativeApps, type AppsPort} from '../src/official/apps';
import {FOREGROUND_REASONS, type ForegroundState} from '../src/official/foreground';

const AVAILABLE: ForegroundState = {status: 'available', app: null, at: 1};
const NO_FILE: ForegroundState = {status: 'not-available', reason: FOREGROUND_REASONS.missing};
const OFF: ForegroundState = {status: 'not-available', reason: FOREGROUND_REASONS.off};

const apps = (version: string | null, service: boolean): AppsPort => ({
  version: async () => version,
  serviceEnabled: async () => service,
});

describe('helperAppState', () => {
  test('not installed reads missing', async () => {
    await expect(helperAppState(apps(null, false), NO_FILE)).resolves.toBe('missing');
  });

  test('installed but never turned on, with no file, reads off, not missing', async () => {
    await expect(helperAppState(apps('0.1.0', false), NO_FILE)).resolves.toBe('off');
  });

  test('service on but no file reads off: the storage permission is off', async () => {
    await expect(helperAppState(apps('0.1.0', true), NO_FILE)).resolves.toBe('off');
  });

  test('installed, service on and the file read is ready', async () => {
    await expect(helperAppState(apps('0.1.0', true), AVAILABLE)).resolves.toBe('ready');
  });

  test('a package hidden from the host while the file reads is ready', async () => {
    await expect(helperAppState(apps(null, false), AVAILABLE)).resolves.toBe('ready');
  });

  test('with no module, the file alone decides', async () => {
    await expect(helperAppState(null, NO_FILE)).resolves.toBe('missing');
    await expect(helperAppState(null, OFF)).resolves.toBe('off');
    await expect(helperAppState(null, AVAILABLE)).resolves.toBe('ready');
  });

  test('a port that throws falls back to the file', async () => {
    const broken: AppsPort = {version: async () => Promise.reject(new Error('denied')), serviceEnabled: async () => true};
    await expect(helperAppState(broken, OFF)).resolves.toBe('off');
  });
});

test('nativeApps is null when the plugin did not register the module', () => {
  expect(nativeApps('BridgeApps', {})).toBeNull();
  const module = {version: jest.fn(), serviceEnabled: jest.fn()};
  expect(nativeApps('BridgeApps', {BridgeApps: module})).toBe(module);
});
