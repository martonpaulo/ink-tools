/**
 * The sign-in secrets in Bridge's private plugin folder (#90, owner D16 A): one file per provider,
 * named by sync-core's `secretFileName`, that Settings writes when a person connects on the tablet
 * (#487) and `inkctl secret set <provider>` writes over ADB (#116). Bridge reads them through its
 * `BridgeFiles` module, as it reads its Settings (#40), and deletes one to sign out. A refused read throws with the module's reason: an unreadable secret is
 * never shown as signed out, and never sent to a service.
 */
import {durableTempPath, oneAtATime, readDurableText} from '@ink-tools/plugin-files';
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {
  parseGoogleClient,
  parseSecret,
  secretPath,
  SECRET_PROVIDERS,
  SecretProvider,
  SecretStore,
} from '@ink-tools/sync-core/secrets';
import {UnreachableError, type HttpFetch} from '@ink-tools/sync-core';
import {revokeGoogleSignIn} from '@ink-tools/sync-core/googleSignIn';
import {revokeTodoistSignIn} from '@ink-tools/sync-core/todoistSignIn';
import {callFiles, TextFiles} from './files';
import {Folder} from './settingsStore';

/** Deletes `target`; throws `stillThere` when the module answers the file is still there. */
async function deleteOrThrow(target: string, stillThere: string, files?: TextFiles) {
  const removed = await callFiles(f => {
    if (!f.deleteFile) {
      throw new Error('the file module cannot delete a file');
    }
    return f.deleteFile(target);
  }, files);
  if (!removed.ok) {
    throw new Error(removed.message);
  }
  // The module answers false when the file is still there after the delete.
  if (removed.value === false) {
    throw new Error(stillThere);
  }
}

/**
 * Writes a whole sign-in over `file` after the writes queued before it (#811): Connect on the
 * tablet, typed or sent from the phone (#791), and the drop-file import. A `.tmp` a stopped `replace` left goes first, as a read takes
 * the `.tmp` before the file, so it would hide this newer sign-in (#815).
 */
async function writeSecret(file: string, secret: string, files?: TextFiles) {
  await oneAtATime(file, async () => {
    await deleteOrThrow(durableTempPath(file), 'an older one is still beside it', files);
    const written = await callFiles(f => f.writeText(file, secret), files);
    if (!written.ok) {
      throw new Error(written.message);
    }
  });
}

/** The module's move, refused by a module that has none. */
const moverOf = (f: TextFiles) => (from: string, to: string) => {
  if (!f.moveFile) {
    throw new Error('the file module cannot move a file');
  }
  return f.moveFile(from, to);
};

export function createSecretStore(
  folder: Folder,
  files?: TextFiles,
): SecretStore {
  const path = async (provider: SecretProvider) => {
    const dir = await folder();
    if (!dir.ok) {
      throw new Error(dir.message);
    }
    return secretPath(dir.value, provider);
  };
  return {
    async read(provider) {
      const file = await path(provider);
      // A `replace` a crash stopped leaves the rotated sign-in in the `.tmp`, the newer one (#808, #815).
      const read = await callFiles(
        f => readDurableText({readText: p => f.readText(p), moveFile: moverOf(f)}, file),
        files,
      );
      if (!read.ok) {
        throw new Error(read.message);
      }
      return read.value === null ? null : parseSecret(read.value);
    },
    async write(provider, value) {
      // The value read back must be the value written: an empty one or a control character throws.
      const secret = parseSecret(value);
      try {
        await writeSecret(await path(provider), secret, files);
      } catch (e) {
        throw new Error(`the ${provider} sign-in was not saved: ${(e as Error).message}`);
      }
    },
    async replace(provider, value) {
      const secret = parseSecret(value);
      const file = await path(provider);
      const temp = durableTempPath(file);
      await oneAtATime(file, async () => {
        // A rotation replaces a sign-in that is there: one gone was signed out while a pass was
        // refreshing it, so the pass's save throws and never writes it back (#809).
        const current = await callFiles(
          f => readDurableText({readText: p => f.readText(p), moveFile: moverOf(f)}, file),
          files,
        );
        if (!current.ok) {
          throw new Error(current.message);
        }
        if (current.value === null) {
          throw new Error(`the ${provider} sign-in was signed out, so its refresh is not saved`);
        }
        const written = await callFiles(f => f.writeText(temp, secret), files);
        if (!written.ok) {
          throw new Error(written.message);
        }
        const moved = await callFiles(f => moverOf(f)(temp, file), files);
        if (!moved.ok) {
          throw new Error(moved.message);
        }
      });
    },
    async remove(provider) {
      const file = await path(provider);
      await oneAtATime(file, async () => {
        // The `.tmp` goes first: a sign-in a crash left there would come back on the next read (#808).
        for (const target of [durableTempPath(file), file]) {
          await deleteOrThrow(target, `the ${provider} sign-in was not deleted`, files);
        }
      });
    },
  };
}

/**
 * The Google «Desktop app» OAuth client the token refresh needs (#200), from its own file beside
 * `google.secret`; null when it is not on the tablet. A broken file throws with the reason.
 */
export async function readGoogleClient(
  store: SecretStore,
): Promise<{clientId: string; clientSecret: string} | null> {
  const raw = await store.read('google-client');
  return raw === null ? null : parseGoogleClient(raw);
}

/**
 * Where `inkctl secret set` leaves a sign-in secret (#116): `adb shell` cannot write the private
 * folder (Permission denied on the tablet, 2026-11-17), so the Mac writes a one-shot drop file in a
 * folder the plugin file guard allows and Supernote Cloud does not sync (hidden), and Bridge moves
 * it in. It is registry item storage.sign-in-drop-folder, which inkctl reads too (#294).
 * shortcut: the folder is not yet measured on the tablet; the #116 device round checks it.
 */
export const SECRET_DROP_FOLDER = REGISTRY.storageSignInDropFolder.folder;

/** What happened to one provider's drop file; the value is never in it. */
export type SecretDrop =
  | {provider: SecretProvider; moved: true}
  | {provider: SecretProvider; moved: false; problem: string};

/**
 * Moves each waiting drop file into the private folder and deletes the drop file at once, even a
 * broken one, so no secret stays in shared storage. Only providers with a drop file are listed.
 */
export async function importSecretDrops(
  folder: Folder,
  files?: TextFiles,
  dropFolder: string = SECRET_DROP_FOLDER,
): Promise<SecretDrop[]> {
  const done: SecretDrop[] = [];
  for (const provider of SECRET_PROVIDERS) {
    const drop = secretPath(dropFolder, provider);
    const read = await callFiles(f => f.readText(drop), files);
    if (read.ok && read.value === null) {
      continue;
    }
    let problem: string | undefined;
    if (!read.ok) {
      problem = `the drop file did not read: ${read.message}`;
    } else {
      let value: string | undefined;
      try {
        value = parseSecret(read.value!);
      } catch (e) {
        problem = (e as Error).message;
      }
      if (value !== undefined) {
        const dir = await folder();
        if (!dir.ok) {
          problem = dir.message;
        } else {
          try {
            await writeSecret(secretPath(dir.value, provider), value, files);
          } catch (e) {
            problem = `the secret was not saved: ${(e as Error).message}`;
          }
        }
      }
    }
    if (read.ok) {
      try {
        await deleteOrThrow(drop, 'it is still there', files);
      } catch (e) {
        problem = `${
          problem ? `${problem}; ` : ''
        }the drop file was not deleted: ${(e as Error).message}`;
      }
    }
    done.push(
      problem ? {provider, moved: false, problem} : {provider, moved: true},
    );
  }
  return done;
}

/** A failed revoke's status, for the log: the HTTP status, or whether the service was reached. */
function revokeStatus(e: unknown): string {
  const status = (e as {status?: unknown}).status;
  if (typeof status === 'number') {
    return `HTTP ${status}`;
  }
  return e instanceof UnreachableError ? 'unreachable' : 'failed';
}

/** The services whose sign-in Sign Out ends at the service first (#770, #788), each its adapter's call. */
const REVOKE: Partial<Record<SecretProvider, (fetch: HttpFetch, stored: string) => Promise<boolean>>> = {
  todoist: revokeTodoistSignIn,
  google: revokeGoogleSignIn,
};

/**
 * Sign Out (#90, #770): a sign-in its service can revoke is revoked there first, then the file is
 * deleted. A revoke that fails still deletes the file, so the tablet keeps no sign-in the person
 * asked to remove, and answers its status only (`HTTP 403`, `unreachable`, `failed`), never an
 * error's text, so the screen can say the service still lists the access and the log holds no part
 * of the sign-in. A delete that fails throws, as `remove` does.
 */
export async function signOutOf(
  store: SecretStore,
  provider: SecretProvider,
  fetch: HttpFetch,
): Promise<{notRevoked?: string}> {
  let notRevoked: string | undefined;
  const revoke = REVOKE[provider];
  if (revoke) {
    try {
      const stored = await store.read(provider);
      if (stored !== null) {
        await revoke(fetch, stored);
      }
    } catch (e) {
      notRevoked = revokeStatus(e);
    }
  }
  await store.remove(provider);
  return notRevoked === undefined ? {} : {notRevoked};
}
