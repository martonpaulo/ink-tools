/**
 * Which apps are installed and which accessibility services are on (#778), level 1: the public
 * Android `PackageManager` and `Settings.Secure`, through the native `AppsModule` a plugin registers
 * under its own name (`com.inktools.apps.AppsModule`). With it, Ink Tools Helper's three states
 * read apart: not installed, installed with its service or its storage permission off, ready.
 *
 * Without the module (an older build), or when Android hides another app's package from the host
 * process, the state comes from the foreground file alone (`foreground.ts`).
 */
import {NativeModules} from 'react-native';
import {FOREGROUND_REASONS, type ForegroundState} from './foreground';

/**
 * Ink Tools Helper's package and its accessibility service, as `apps/ink-tools-helper/scripts/build.cjs`
 * names them;
 * Account Sync's `__tests__/nativeModules.test.ts` fails when the two differ.
 */
export const HELPER_APP = {
  package: 'com.martonpaulo.inktools.bridge',
  service: 'com.martonpaulo.inktools.bridge/.ForegroundService',
} as const;

export interface AppsPort {
  /** The installed version name, null when the app is not installed or hidden from the host. */
  version(app: string): Promise<string | null>;
  /** Whether the accessibility service `component` («package/.Class») is on. */
  serviceEnabled(component: string): Promise<boolean>;
}

/** The module registered as `name`, or null when the plugin did not register it. */
export function nativeApps(name: string, modules: Record<string, unknown> = NativeModules): AppsPort | null {
  const module = modules[name] as Partial<AppsPort> | undefined;
  return module && typeof module.version === 'function' && typeof module.serviceEnabled === 'function'
    ? (module as AppsPort)
    : null;
}

export type HelperAppState = 'missing' | 'off' | 'ready';

/** The state the foreground file alone tells: no file is not installed, a file that says off is off. */
function fromForeground(foreground: ForegroundState): HelperAppState {
  if (foreground.status === 'available') {
    return 'ready';
  }
  return foreground.reason === FOREGROUND_REASONS.missing ? 'missing' : 'off';
}

/**
 * Helper's state. Installed with its service on but no readable foreground file means the storage
 * permission is off, since Helper writes the file only with it. A port that throws, or a package the
 * host cannot see while the file reads, falls back to the file.
 */
export async function helperAppState(apps: AppsPort | null, foreground: ForegroundState): Promise<HelperAppState> {
  if (apps === null) {
    return fromForeground(foreground);
  }
  try {
    const version = await apps.version(HELPER_APP.package);
    if (version === null) {
      return foreground.status === 'available' ? 'ready' : 'missing';
    }
    if (!(await apps.serviceEnabled(HELPER_APP.service))) {
      return 'off';
    }
    return foreground.status === 'available' ? 'ready' : 'off';
  } catch {
    return fromForeground(foreground);
  }
}
