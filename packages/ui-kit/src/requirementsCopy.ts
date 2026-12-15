/**
 * The sentences of the shared requirement checkers (#778), one owner per sentence (#529): a plugin
 * names a need's subject (an app, an account, a permission), never writes the sentence itself.
 */

/** A module's status line when a need people already know fails (#778). */
export const notRunningLine = (what: string) => `On, but not running: ${what}.`;

/** «A», «A and B», «A, B and C». */
const listed = (names: readonly string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');

export const NEEDS_COPY = {
  noInternet: 'no internet connection',
  internetReason: 'It needs the internet to reach your account.',
  accountMissing: (account: string) => `${account} is not connected`,
  accountReason: (account: string) => `Connect ${account} in Settings to sync.`,
  appMissing: (app: string) => `${app} is not installed`,
  appOld: (app: string, needed: string) => `${app} is older than version ${needed}`,
  permissionMissing: (permission: string) => `${permission} is not allowed`,
  /** Permissions a module needs together, with where the tablet sets them (#866). */
  permissionsMissing: (names: readonly string[], where: string) => `allow ${listed(names)} in ${where}`,
  lowSpace: 'the tablet is almost full',
  lowSpaceReason: (needed: string) => `Free at least ${needed} on the tablet.`,
  clockWrong: 'the date and time are wrong',
  clockReason: 'Set the date and time in the tablet Settings.',
  deviceCheckFailed: (app: string) => `${app} changed after a Supernote update`,
  checkFailed: 'a check could not run',
  helperMissing: 'Ink Tools Helper is not installed',
  helperOff: 'Ink Tools Helper is not turned on',
} as const;
