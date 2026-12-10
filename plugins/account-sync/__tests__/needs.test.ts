/** Account Sync's declared needs (#778): which module needs what, and the shared reads run once. */
import {checkModules, CLOCK_EARLIEST, moduleNeeds} from '../src/needs';

const deps = {online: async () => true, helper: async () => 'ready' as const, now: () => CLOCK_EARLIEST + 1};

test('each module declares its needs in the order its status line names them', () => {
  expect(moduleNeeds('calendar', deps).map(need => need.id)).toEqual(['clock', 'internet']);
  expect(moduleNeeds('todo', deps).map(need => need.id)).toEqual(['clock', 'internet', 'helper']);
  expect(moduleNeeds('digest', deps).map(need => need.id)).toEqual(['clock']);
});

test('the internet and Helper are read once for every module', async () => {
  const online = jest.fn(async () => false);
  const helper = jest.fn(async () => 'missing' as const);
  const results = await checkModules({...deps, online, helper});
  expect(online).toHaveBeenCalledTimes(1);
  expect(helper).toHaveBeenCalledTimes(1);
  expect(results.calendar?.find(result => result.id === 'internet')?.state.status).toBe('missing');
  expect(results.todo?.find(result => result.id === 'helper')?.state.status).toBe('missing');
});

test('a clock before the earliest date is a known failure', async () => {
  const results = await checkModules({...deps, now: () => 0});
  expect(results.digest?.[0].state.status).toBe('missing');
});
