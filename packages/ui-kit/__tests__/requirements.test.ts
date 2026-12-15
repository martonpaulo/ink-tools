/** The shared requirement checkers (#778): each state over a fake platform, and the status line. */
import {
  accountNeed,
  appNeed,
  checkNeeds,
  clockNeed,
  deviceCheckNeed,
  freeSpaceNeed,
  helperNeed,
  hiddenNeeds,
  internetNeed,
  knownFailureLine,
  permissionNeed,
  permissionsNeed,
  type HelperState,
  type NeedState,
} from '../src';

const yes = async () => true;
const no = async () => false;
const what = (state: NeedState) => (state.status === 'missing' ? state.problem.what : null);
const INSTALL = {steps: ['Install Ink Tools Helper.']};
const TURN_ON = {steps: ['Turn on its service.']};

describe('each checker', () => {
  it('internet: ready online, a plain sentence offline', async () => {
    await expect(internetNeed(yes).check()).resolves.toEqual({status: 'ready'});
    expect(what(await internetNeed(no).check())).toBe('no internet connection');
  });

  it('account: ready connected, names the account with its fix otherwise', async () => {
    await expect(accountNeed('Todoist', yes).check()).resolves.toEqual({status: 'ready'});
    const state = await accountNeed('Todoist', no, INSTALL).check();
    expect(what(state)).toBe('Todoist is not connected');
    expect(state.status === 'missing' && state.problem.fix).toBe(INSTALL);
  });

  it('app: missing, older than needed, and ready at or past the version', async () => {
    expect(what(await appNeed('To-Do', async () => null).check())).toBe('To-Do is not installed');
    expect(what(await appNeed('To-Do', async () => '1.9', {minVersion: '1.10'}).check())).toBe('To-Do is older than version 1.10');
    await expect(appNeed('To-Do', async () => '1.10.2', {minVersion: '1.10'}).check()).resolves.toEqual({status: 'ready'});
    await expect(appNeed('To-Do', async () => '2.0').check()).resolves.toEqual({status: 'ready'});
  });

  it('permission, free space, clock and device check', async () => {
    expect(what(await permissionNeed('Files', no).check())).toBe('Files is not allowed');
    await expect(permissionNeed('Files', yes).check()).resolves.toEqual({status: 'ready'});
    expect(what(await permissionsNeed(['Read', 'Write'], no, 'Settings').check())).toBe('allow Read and Write in Settings');
    await expect(permissionsNeed(['Read', 'Write'], yes, 'Settings').check()).resolves.toEqual({status: 'ready'});
    const low = await freeSpaceNeed(async () => 1024, 50 * 1024 * 1024).check();
    expect(low.status === 'missing' && low.problem.reason).toBe('Free at least 50 MB on the tablet.');
    await expect(freeSpaceNeed(async () => 60 * 1024 * 1024, 50 * 1024 * 1024).check()).resolves.toEqual({status: 'ready'});
    expect(what(await clockNeed(() => 0, 1_700_000_000_000).check())).toBe('the date and time are wrong');
    await expect(clockNeed(() => 1_800_000_000_000, 1_700_000_000_000).check()).resolves.toEqual({status: 'ready'});
    expect(what(await deviceCheckNeed('To-Do', no).check())).toBe('To-Do changed after a Supernote update');
  });

  it('helper: «Install…» when missing, «Turn On…» when off, ready when on', async () => {
    const helper = (state: HelperState) => helperNeed(async () => state, {install: INSTALL, turnOn: TURN_ON});
    const missing = await helper('missing').check();
    expect(missing.status === 'missing' && missing.problem.fix).toBe(INSTALL);
    const off = await helper('off').check();
    expect(off.status === 'missing' && off.problem.fix).toBe(TURN_ON);
    await expect(helper('ready').check()).resolves.toEqual({status: 'ready'});
    expect(helper('ready').kind).toBe('hidden');
  });
});

describe('checkNeeds and the status line', () => {
  it('a known need that passes adds no line; failing, one plain sentence', async () => {
    expect(knownFailureLine(await checkNeeds([internetNeed(yes)]))).toBeNull();
    expect(knownFailureLine(await checkNeeds([internetNeed(no)]))).toBe('On, but not running: no internet connection.');
  });

  it('two failing known needs give one sentence, the first in declared order', async () => {
    const line = knownFailureLine(await checkNeeds([clockNeed(() => 0, 1), internetNeed(no)]));
    expect(line).toBe('On, but not running: the date and time are wrong.');
  });

  it('a hidden need never fills the status line, and has its own row', async () => {
    const results = await checkNeeds([helperNeed(async () => 'missing', {install: INSTALL, turnOn: TURN_ON}), internetNeed(yes)]);
    expect(knownFailureLine(results)).toBeNull();
    expect(hiddenNeeds(results).map(result => result.id)).toEqual(['helper']);
  });

  it('a checker that throws reads unknown with its reason, fills no status line, and the others still answer', async () => {
    const broken = {id: 'broken', kind: 'known' as const, check: async (): Promise<NeedState> => Promise.reject(new Error('no FILE:READ'))};
    const results = await checkNeeds([broken, internetNeed(yes)]);
    expect(results[0].state).toEqual({status: 'unknown', reason: 'no FILE:READ'});
    expect(results[1].state).toEqual({status: 'ready'});
    expect(knownFailureLine(results)).toBeNull();
  });

  it('starts no timer: an hour on a fake clock runs no check', async () => {
    jest.useFakeTimers();
    try {
      const online = jest.fn(yes);
      internetNeed(online);
      jest.advanceTimersByTime(60 * 60 * 1000);
      expect(online).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
