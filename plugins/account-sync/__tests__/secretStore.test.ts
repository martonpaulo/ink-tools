/** The sign-in files Settings and `inkctl secret set` write, read and deleted in the private folder (#90, #487). */
import {ok, fail, THROWN_CODE} from '@ink-tools/sn-adapter/official';
import {signInState} from '@ink-tools/sync-core/secrets';
import {TextFiles} from '../src/files';
import {
  createSecretStore,
  importSecretDrops,
  readGoogleClient,
  SECRET_DROP_FOLDER,
  signOutOf,
} from '../src/secretStore';
import {credentialText, exchangeCode, TODOIST_CLIENT} from '@ink-tools/sync-core';
import {fakeTodoistOAuth} from '../../../packages/sync-core/testing/todoistOAuth';

const DIR = '/data/data/com.ratta.supernote.pluginhost/files/plugins/bridge/';
const folder = async () => ok(DIR);

function disk(start: Record<string, string> = {}) {
  const files = {...start};
  const native: TextFiles = {
    readText: async p => files[p] ?? null,
    writeText: async (p, text) => {
      files[p] = text;
      return null;
    },
    deleteFile: async p => {
      delete files[p];
      return true;
    },
  };
  return {files, native};
}

test('reads the file inkctl writes, by sync-core name, dropping the pipe newline', async () => {
  const {native} = disk({[`${DIR}todoist.secret`]: 'tok-1234\n'});
  const store = createSecretStore(folder, native);
  expect(await store.read('todoist')).toBe('tok-1234');
  expect(await store.read('google')).toBeNull();
  expect(await signInState(store, 'todoist')).toEqual({state: 'signedIn', pasted: true});
});

test('a broken file or a refused read is never signed out', async () => {
  const empty = createSecretStore(
    folder,
    disk({[`${DIR}google.secret`]: '\n'}).native,
  );
  await expect(empty.read('google')).rejects.toThrow(/empty/);
  const refused: TextFiles = {
    readText: () => Promise.reject(new Error('EACCES')),
    writeText: async () => null,
  };
  expect(
    await signInState(createSecretStore(folder, refused), 'icloud'),
  ).toEqual({
    state: 'unreadable',
    reason: 'EACCES',
  });
  const noFolder = createSecretStore(
    async () => fail(THROWN_CODE, 'no folder'),
    disk().native,
  );
  await expect(noFolder.read('todoist')).rejects.toThrow('no folder');
});

test('sign out deletes the file; a delete that did not happen throws', async () => {
  const {files, native} = disk({[`${DIR}todoist.secret`]: 'tok-1234'});
  await createSecretStore(folder, native).remove('todoist');
  expect(files).toEqual({});
  const stuck = {...native, deleteFile: async () => false};
  await expect(
    createSecretStore(folder, stuck).remove('todoist'),
  ).rejects.toThrow('the todoist sign-in was not deleted');
});

test('a sign-in typed on the tablet is saved where the sync reads it (#487)', async () => {
  const {files, native} = disk();
  const store = createSecretStore(folder, native);
  await store.write('todoist', 'tok-SYNTHETIC-5678');
  expect(files[`${DIR}todoist.secret`]).toBe('tok-SYNTHETIC-5678');
  expect(await store.read('todoist')).toBe('tok-SYNTHETIC-5678');
  await expect(store.write('icloud', '')).rejects.toThrow(/empty/);
  const refused = {...native, writeText: () => Promise.reject(new Error('EACCES'))};
  await expect(createSecretStore(folder, refused).write('todoist', 'tok')).rejects.toThrow('EACCES');
});

const DROP = `${SECRET_DROP_FOLDER}/todoist.secret`;

test('a drop file inkctl left moves into the private folder and is deleted at once (#116)', async () => {
  const {files, native} = disk({[DROP]: 'tok-SYNTHETIC-1234\n'});
  expect(await importSecretDrops(folder, native)).toEqual([
    {provider: 'todoist', moved: true},
  ]);
  expect(files[DROP]).toBeUndefined();
  expect(files[`${DIR}todoist.secret`]).toBe('tok-SYNTHETIC-1234');
  expect(await importSecretDrops(folder, native)).toEqual([]);
});

test('a broken drop file is deleted too, and its problem never holds the value', async () => {
  const {files, native} = disk({[DROP]: 'tok\tSYNTHETIC'});
  const [drop] = await importSecretDrops(folder, native);
  expect(drop).toMatchObject({provider: 'todoist', moved: false});
  expect(JSON.stringify(drop)).not.toContain('SYNTHETIC');
  expect(files[DROP]).toBeUndefined();
  expect(files[`${DIR}todoist.secret`]).toBeUndefined();
});

test('a drop file that cannot be deleted is a problem, not a move', async () => {
  const {files, native} = disk({[DROP]: 'tok-SYNTHETIC-1234'});
  // The module answers false only for a file still there: a missing file is gone, so true.
  native.deleteFile = async p => p !== DROP && delete files[p];
  const [drop] = await importSecretDrops(folder, native);
  expect(drop).toEqual({
    provider: 'todoist',
    moved: false,
    problem: 'the drop file was not deleted: it is still there',
  });
});

test('the Google client reads from its own file; absent is null, broken throws (#200)', async () => {
  const client = JSON.stringify({client_id: 'id-fixture', client_secret: 'fixture'});
  const {native} = disk({[`${DIR}google-client.secret`]: `${client}\n`});
  expect(await readGoogleClient(createSecretStore(folder, native))).toEqual({
    clientId: 'id-fixture',
    clientSecret: 'fixture',
  });
  expect(await readGoogleClient(createSecretStore(folder, disk().native))).toBeNull();
  const broken = disk({[`${DIR}google-client.secret`]: JSON.stringify({client_id: 'x'})});
  await expect(readGoogleClient(createSecretStore(folder, broken.native))).rejects.toThrow('no client_secret');
});

test('a Google client drop file moves in like the other secrets (#200)', async () => {
  const drop = `${SECRET_DROP_FOLDER}/google-client.secret`;
  const {files, native} = disk({[drop]: '{"client_id":"c","client_secret":"s"}'});
  expect(await importSecretDrops(folder, native)).toEqual([{provider: 'google-client', moved: true}]);
  expect(files[drop]).toBeUndefined();
  expect(files[`${DIR}google-client.secret`]).toBe('{"client_id":"c","client_secret":"s"}');
});

test('inkctl writes the drop files where Bridge reads them', () => {
  const fs = require('fs');
  const path = require('path');
  const cli = fs.readFileSync(
    path.join(__dirname, '../../../cli/inkctl/src/inkctl'),
    'utf8',
  );
  // Both sides read registry item storage.sign-in-drop-folder (#294).
  expect(cli).toContain('SIGN_IN_DROP_FOLDER = REGISTRY["storage.sign-in-drop-folder"]["folder"]');
  expect(cli).toContain(`"folder": "${SECRET_DROP_FOLDER}"`);
});

import config from '../PluginConfig.json';

/**
 * The permission the host asks for each file call outside the private folder, which needs none
 * (Supernote's Plugin Permissions page): a delete needs `FILE:DELETE` even with `FILE:READ` and
 * `FILE:WRITE` granted (docs/supernote.md, #116).
 */
const NEEDS = {
  read: 'plugin.permission.FILE:READ',
  write: 'plugin.permission.FILE:WRITE',
  delete: 'plugin.permission.FILE:DELETE',
} as const;

test('the declared permissions cover every file call the secrets mover makes (#116)', async () => {
  const calls: {op: keyof typeof NEEDS; path: string}[] = [];
  const {native} = disk({
    [`${SECRET_DROP_FOLDER}/todoist.secret`]: 'tok-1234\n',
    [`${SECRET_DROP_FOLDER}/google.secret`]: '\n',
  });
  const recording: TextFiles = {
    readText: p => {
      calls.push({op: 'read', path: p});
      return native.readText(p);
    },
    writeText: (p, t) => {
      calls.push({op: 'write', path: p});
      return native.writeText(p, t);
    },
    deleteFile: p => {
      calls.push({op: 'delete', path: p});
      return native.deleteFile!(p);
    },
  };
  await importSecretDrops(folder, recording);
  await createSecretStore(folder, recording).remove('todoist');
  // Each kind of call happened, so a new one cannot slip past this check unseen.
  expect(new Set(calls.map(c => c.op))).toEqual(new Set(['read', 'write', 'delete']));
  const needed = new Set(
    calls.filter(c => !c.path.startsWith(DIR)).map(c => NEEDS[c.op]),
  );
  expect(needed).toEqual(new Set([NEEDS.read, NEEDS.delete]));
  for (const permission of needed) {
    expect(config['uses-permissions']).toContain(permission);
  }
});

describe('an OAuth sign-in (#770)', () => {
  const NOW = Date.UTC(2026, 11, 9, 12);
  const VERIFIER = 'synthetic-verifier-0123456789-0123456789-0123456789';

  async function signedIn() {
    const server = fakeTodoistOAuth({now: () => NOW});
    const code = server.consent(VERIFIER);
    const credential = await exchangeCode(server.fetch, TODOIST_CLIENT, {code, verifier: VERIFIER, account: 'g'}, NOW);
    const moves: string[] = [];
    const {files, native} = disk({[`${DIR}todoist.secret`]: credentialText(credential)});
    native.moveFile = async (from, to) => {
      moves.push(`${from} -> ${to}`);
      files[to] = files[from];
      delete files[from];
      return null;
    };
    return {server, files, native, store: createSecretStore(folder, native), moves};
  }

  test('a rotated sign-in replaces the file through a temporary file and a move', async () => {
    const {files, store, moves} = await signedIn();
    await store.replace!('todoist', '{"version":1,"data":"next"}');
    expect(moves).toEqual([`${DIR}todoist.secret.tmp -> ${DIR}todoist.secret`]);
    expect(files[`${DIR}todoist.secret`]).toBe('{"version":1,"data":"next"}');
    expect(files[`${DIR}todoist.secret.tmp`]).toBeUndefined();
  });

  // The native move deletes the file, then renames the `.tmp`: a crash between the two leaves only
  // the `.tmp`, whose rotated token is the one Todoist still accepts (#808).
  test('a crash inside the move leaves the rotated sign-in in the .tmp, which the next read puts back (#808)', async () => {
    const {files, store} = await signedIn();
    const next = '{"version":1,"data":"next"}';
    delete files[`${DIR}todoist.secret`];
    files[`${DIR}todoist.secret.tmp`] = next;
    expect(await store.read('todoist')).toBe(next);
    expect(files[`${DIR}todoist.secret`]).toBe(next);
    expect(files[`${DIR}todoist.secret.tmp`]).toBeUndefined();
  });

  /** A store whose next move stops before it starts, as a host killed between the write and the move. */
  async function stoppedReplace() {
    const signed = await signedIn();
    const move = signed.native.moveFile!;
    let crash = true;
    signed.native.moveFile = async (from, to) => {
      if (crash) {
        crash = false;
        throw new Error('the host stopped');
      }
      return move(from, to);
    };
    await expect(signed.store.replace!('todoist', NEXT)).rejects.toThrow('the host stopped');
    return signed;
  }
  const NEXT = '{"version":1,"data":"next"}';

  test('a read after a replace stopped between its write and its move returns the new sign-in (#815)', async () => {
    const {files, store} = await stoppedReplace();
    expect(files[`${DIR}todoist.secret.tmp`]).toBe(NEXT);
    expect(await store.read('todoist')).toBe(NEXT);
  });

  test('a sign-in written after that stopped replace wins over its .tmp (#815)', async () => {
    const {files, store} = await stoppedReplace();
    await store.write('todoist', 'tok-SYNTHETIC-9012');
    expect(await store.read('todoist')).toBe('tok-SYNTHETIC-9012');
    expect(files[`${DIR}todoist.secret.tmp`]).toBeUndefined();
  });

  test('a sign-in the drop file brings after that stopped replace wins over its .tmp (#815)', async () => {
    const {files, native, store} = await stoppedReplace();
    files[DROP] = 'tok-SYNTHETIC-3456\n';
    expect(await importSecretDrops(folder, native)).toEqual([{provider: 'todoist', moved: true}]);
    expect(await store.read('todoist')).toBe('tok-SYNTHETIC-3456');
    expect(files[`${DIR}todoist.secret.tmp`]).toBeUndefined();
  });

  test('a write whose leftover .tmp cannot be deleted throws and writes nothing (#815)', async () => {
    const {files, native, store} = await stoppedReplace();
    const before = files[`${DIR}todoist.secret`];
    native.deleteFile = async () => false;
    await expect(store.write('todoist', 'tok-SYNTHETIC-9012')).rejects.toThrow(
      'the todoist sign-in was not saved: an older one is still beside it',
    );
    expect(files[`${DIR}todoist.secret`]).toBe(before);
    files[DROP] = 'tok-SYNTHETIC-3456';
    expect(await importSecretDrops(folder, native)).toEqual([
      {
        provider: 'todoist',
        moved: false,
        problem:
          'the secret was not saved: an older one is still beside it; the drop file was not deleted: it is still there',
      },
    ]);
    expect(files[`${DIR}todoist.secret`]).toBe(before);
  });

  test('a read during a replace takes its .tmp and leaves it for the move (#808, #815)', async () => {
    const {files, native, store} = await signedIn();
    const move = native.moveFile!;
    native.moveFile = async (from, to) => {
      // The replace wrote the `.tmp` and has not moved it yet: the newer sign-in wins, and stays.
      expect(await store.read('todoist')).toBe(NEXT);
      expect(files[`${DIR}todoist.secret.tmp`]).toBe(NEXT);
      return move(from, to);
    };
    await store.replace!('todoist', NEXT);
    expect(files[`${DIR}todoist.secret`]).toBe(NEXT);
    expect(files[`${DIR}todoist.secret.tmp`]).toBeUndefined();
  });

  test('two overlapping replaces both complete, and the later one is kept (#811)', async () => {
    const {files, store} = await signedIn();
    const later = '{"version":1,"data":"later"}';
    await Promise.all([store.replace!('todoist', NEXT), store.replace!('todoist', later)]);
    expect(files[`${DIR}todoist.secret`]).toBe(later);
    expect(files[`${DIR}todoist.secret.tmp`]).toBeUndefined();
  });

  test('a refresh a pass saves after Sign Out began leaves no sign-in file (#809)', async () => {
    const {server, files, native, store} = await signedIn();
    // The pass's refresh save comes while Sign Out deletes the file, so it runs after the delete.
    const remove = native.deleteFile!;
    let save: Promise<void> | undefined;
    native.deleteFile = async p => {
      save ??= store.replace!('todoist', NEXT);
      return remove(p);
    };
    await signOutOf(store, 'todoist', server.fetch);
    await expect(save).rejects.toThrow('the todoist sign-in was signed out, so its refresh is not saved');
    expect(files).toEqual({});
    expect(await store.read('todoist')).toBeNull();
  });

  test('Sign Out deletes a .tmp a crash left too, so the sign-in does not come back (#808)', async () => {
    const {files, store} = await signedIn();
    files[`${DIR}todoist.secret.tmp`] = '{"version":1,"data":"next"}';
    await store.remove('todoist');
    expect(files).toEqual({});
    expect(await store.read('todoist')).toBeNull();
  });

  test('Sign Out revokes at Todoist, then deletes the file', async () => {
    const {server, files, store} = await signedIn();
    expect(await signOutOf(store, 'todoist', server.fetch)).toEqual({});
    expect(server.log.revoked[0]).toBe('access_token');
    expect(server.live('synthetic-access-1')).toBe(false);
    expect(files[`${DIR}todoist.secret`]).toBeUndefined();
  });

  test('a revoke that cannot reach Todoist still deletes the file, and says why', async () => {
    const {server, files, store} = await signedIn();
    server.log.offline = true;
    const result = await signOutOf(store, 'todoist', server.fetch);
    expect(result.notRevoked).toBe('unreachable');
    expect(files[`${DIR}todoist.secret`]).toBeUndefined();
  });

  test('a revoke Todoist refuses still deletes the file, and answers its status only (#770, #789)', async () => {
    const {server, files, store} = await signedIn();
    // A sign-in Todoist no longer holds: its one revoke route answers 403.
    const gone = credentialText({...JSON.parse(files[`${DIR}todoist.secret`]).data, accessToken: 'synthetic-access-9'});
    files[`${DIR}todoist.secret`] = gone;
    const result = await signOutOf(store, 'todoist', server.fetch);
    expect(result).toEqual({notRevoked: 'HTTP 403'});
    expect(files[`${DIR}todoist.secret`]).toBeUndefined();
  });

  test('a sign-in of the earlier URL client sends no revoke, still deletes the file, and says so (#789)', async () => {
    const {server, files, store} = await signedIn();
    const old = JSON.parse(files[`${DIR}todoist.secret`]).data;
    files[`${DIR}todoist.secret`] = credentialText({...old, clientId: 'https://inktools.martonpaulo.com/oauth/todoist.json'});
    const fetch = jest.fn(server.fetch);
    expect(await signOutOf(store, 'todoist', fetch)).toEqual({notRevoked: 'failed'});
    expect(fetch).not.toHaveBeenCalled();
    expect(files[`${DIR}todoist.secret`]).toBeUndefined();
  });

  test('a personal token has no revoke call: Sign Out only deletes it', async () => {
    const {files, native} = disk({[`${DIR}todoist.secret`]: 'tok-1234'});
    const fetch = jest.fn();
    expect(await signOutOf(createSecretStore(folder, native), 'todoist', fetch)).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
    expect(files[`${DIR}todoist.secret`]).toBeUndefined();
  });

  test("Sign Out revokes the tablet's Google sign-in at Google, then deletes the file; the Mac's token only goes (#788)", async () => {
    const google = credentialText({
      clientId: 'synthetic-web.apps.example',
      clientSecret: 'synthetic-web-secret',
      accessToken: 'synthetic-google-access-1',
      refreshToken: 'synthetic-google-refresh-1',
      expiresAt: 0,
      scope: [],
      account: 'grant-g',
    });
    const {files, native} = disk({[`${DIR}google.secret`]: google});
    const sent: string[] = [];
    const fetch = jest.fn(async (url: string, init: {body?: string}) => {
      sent.push(`${url} ${init.body}`);
      return {ok: true, status: 200, json: async () => ({}), text: async () => ''};
    });
    expect(await signOutOf(createSecretStore(folder, native), 'google', fetch as never)).toEqual({});
    expect(sent).toEqual(['https://oauth2.googleapis.com/revoke token=synthetic-google-refresh-1']);
    expect(files[`${DIR}google.secret`]).toBeUndefined();
    const mac = disk({[`${DIR}google.secret`]: 'synthetic-mac-refresh'});
    fetch.mockClear();
    expect(await signOutOf(createSecretStore(folder, mac.native), 'google', fetch as never)).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
    expect(mac.files[`${DIR}google.secret`]).toBeUndefined();
  });
});
