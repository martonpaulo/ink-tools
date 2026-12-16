/** The ledger of edit ids (#888): what survives a restart, what is trimmed, and what is never guessed. */
import {fail, ok} from '@ink-tools/sn-adapter/official';
import {deviceEditLedger} from '../src/editor/device';
import {EditLedger, editSum, LEDGER_LIMITS} from '../src/editor/ledger';
import type {Relay} from '../src/native';

const id = (number: number) => number.toString(16).padStart(32, '0');
const answer = (results: object[] = []) => ({open: false, written: results.length, partial: false, results});

function disk(text: string | null = null) {
  const file = {text};
  const port = {
    read: async () => ok(file.text),
    write: async (value: string) => {
      file.text = value;
      return ok(true);
    },
  };
  return {file, port};
}

describe('the ledger of edit ids (#888)', () => {
  it('keeps an entry for a new instance that reads the file', async () => {
    const {port} = disk();
    const ledger = new EditLedger(port, () => 5);
    await ledger.begin(id(1), 'a');
    expect(await new EditLedger(port).find(id(1))).toEqual({edit: id(1), sum: 'a', at: 5, state: 'started'});
    await ledger.finish(id(1), 'a', 'done', answer());
    expect(await new EditLedger(port).find(id(1))).toMatchObject({state: 'done', answer: {written: 0}});
    expect(await new EditLedger(port).find(id(2))).toEqual({state: 'none'});
  });

  it('forgets a dropped entry and no other', async () => {
    const {port} = disk();
    const ledger = new EditLedger(port);
    await ledger.begin(id(1), 'a');
    await ledger.begin(id(2), 'b');
    await ledger.drop(id(1));
    expect(await ledger.find(id(1))).toEqual({state: 'none'});
    expect(await ledger.find(id(2))).toMatchObject({state: 'started'});
  });

  it('keeps both of two changes made at once', async () => {
    const {port} = disk();
    const ledger = new EditLedger(port);
    await Promise.all([ledger.begin(id(1), 'a'), ledger.begin(id(2), 'b')]);
    expect(await ledger.find(id(1))).toMatchObject({sum: 'a'});
    expect(await ledger.find(id(2))).toMatchObject({sum: 'b'});
  });

  it(`keeps the newest ${LEDGER_LIMITS.entries} entries`, async () => {
    const {port} = disk();
    const ledger = new EditLedger(port);
    for (let number = 0; number <= LEDGER_LIMITS.entries; number++) {
      await ledger.finish(id(number), 'a', 'done', answer());
    }
    expect(await ledger.find(id(0))).toEqual({state: 'none'});
    expect(await ledger.find(id(1))).toMatchObject({state: 'done'});
    expect(await ledger.find(id(LEDGER_LIMITS.entries))).toMatchObject({state: 'done'});
  });

  it('stays under its size, oldest out first', async () => {
    const {file, port} = disk();
    const ledger = new EditLedger(port);
    const results = Array.from({length: 64}, () => ({ok: true, op: 'transformElements', ms: 120, page: 3, nums: [1, 2, 3]}));
    for (let number = 0; number < 20; number++) {
      await ledger.finish(id(number), 'a', 'done', answer(results));
    }
    expect(file.text!.length).toBeLessThan(LEDGER_LIMITS.bytes);
    expect(await ledger.find(id(0))).toEqual({state: 'none'});
    expect(await ledger.find(id(19))).toMatchObject({state: 'done'});
  });

  it.each([
    ['missing', null],
    ['cut short', '{"version":1,"entries":[{"edit":"'],
    ['of another shape', '{"version":1,"entries":[{"edit":7}]}'],
    ['of another version', '{"version":2,"entries":[]}'],
  ])('a file that is %s is no-ledger, and the next edit starts a new one', async (_name, text) => {
    const ledger = new EditLedger(disk(text).port);
    expect(await ledger.find(id(1))).toEqual({state: 'no-ledger'});
    await ledger.begin(id(2), 'a');
    expect(await ledger.find(id(1))).toEqual({state: 'none'});
  });

  it('a file that does not read is no-ledger, and begin refuses without replacing it', async () => {
    const write = jest.fn(async () => ok(true));
    const ledger = new EditLedger({read: async () => fail(-1, 'no access'), write});
    expect(await ledger.find(id(1))).toEqual({state: 'no-ledger'});
    await expect(ledger.begin(id(1), 'a')).rejects.toThrow('the edit ledger did not read: no access');
    expect(write).not.toHaveBeenCalled();
  });

  it('a started entry that does not save refuses', async () => {
    const ledger = new EditLedger({read: async () => ok(null), write: async () => fail(-1, 'no space left')});
    await expect(ledger.begin(id(1), 'a')).rejects.toThrow('the edit ledger did not save: no space left');
  });

  it('the checksum tells another note and other operations apart', () => {
    const ops = [{op: 'deletePage', page: 1}];
    expect(editSum('/a.note', ops)).toBe(editSum('/a.note', [{op: 'deletePage', page: 1}]));
    expect(editSum('/b.note', ops)).not.toBe(editSum('/a.note', ops));
    expect(editSum('/a.note', [{op: 'deletePage', page: 2}])).not.toBe(editSum('/a.note', ops));
  });

  it("lives in the plugin's private folder, not in the one Free empties", async () => {
    const paths: string[] = [];
    const native = {
      readText: async (path: string) => {
        paths.push(path);
        return ok(null);
      },
      writeText: async (path: string) => {
        paths.push(path);
        return ok(true);
      },
    } as unknown as Relay;
    await deviceEditLedger(native, async () => ok('/private/plugin')).begin(id(1), 'a');
    expect(paths).toEqual(['/private/plugin/edits.json', '/private/plugin/edits.json']);
    await expect(deviceEditLedger(native, async () => fail(-1, 'no folder')).begin(id(1), 'a')).rejects.toThrow('no folder');
  });
});
