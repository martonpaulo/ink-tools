/** Smart Pen's Table module (#876): the button, the insert over a fake tablet, and the view. */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {buttonKindProblem, fail, ok, SHOW_FULL_VIEW} from '@ink-tools/sn-adapter/official';
import {tableBox, tableOutline} from '@ink-tools/ink-core';
import {pressables, shownTexts} from '@ink-tools/ui-kit/problemTest';
import App from '../App';
import {insertTable, type TableHost} from '../src/modules/table/insert';
import {TABLE_BUTTON_ID, tableButton} from '../src/modules/table/button';
import {copy} from '../src/modules/table/copy';
import {copy as shapesCopy} from '../src/modules/shapes/copy';
import {fileAccess} from '../src/modules/shapes/device';
import {openView} from '../src/view';

const PAGE = {width: 1920, height: 2560};

const fakeHost = (over: Partial<TableHost> = {}) => {
  const host: TableHost = {
    getCurrentFilePath: jest.fn(async () => ok('/storage/emulated/0/Note/Tests/table.note')),
    getCurrentPageNum: jest.fn(async () => ok(0)),
    getPageSize: jest.fn(async () => ok(PAGE)),
    getPenInfo: jest.fn(async () => ok({type: 10, color: 0, width: 300})),
    insertGeometry: jest.fn(async () => ok(true)),
    ensureAccess: jest.fn(async () => true),
    log: jest.fn(),
    ...over,
  };
  return host;
};

test('a table is one open polygon with the outline, the current pen, and selected after the insert', async () => {
  const host = fakeHost();
  await expect(insertTable(host, 3, 4)).resolves.toBeNull();
  expect(host.insertGeometry).toHaveBeenCalledTimes(1);
  expect(host.insertGeometry).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'GEO_polygon',
      points: tableOutline(3, 4, tableBox(3, PAGE)),
      penType: 10,
      penWidth: 300,
      showLassoAfterInsert: true,
    }),
  );
});

test('a pen that cannot be read draws with the default pen', async () => {
  const host = fakeHost({getPenInfo: jest.fn(async () => fail(1, 'no pen'))});
  await expect(insertTable(host, 1, 1)).resolves.toBeNull();
  expect(host.insertGeometry).toHaveBeenCalledWith(expect.objectContaining({penColor: 0, penWidth: 100}));
});

test('a table insert asks for the file permissions with Table\'s own reason', async () => {
  const host = fakeHost();
  await insertTable(host, 3, 4);
  expect(host.ensureAccess).toHaveBeenCalledWith(copy['toast.permission']);
  const requestPermission = jest.fn(async () => ok(2));
  await fileAccess(copy['toast.permission'], {hasPermission: jest.fn(async () => ok(false)), requestPermission});
  expect(requestPermission).toHaveBeenCalledWith(expect.anything(), copy['toast.permission']);
  expect(copy['toast.permission']).not.toBe(shapesCopy['toast.permission']);
});

test('a refused permission, page read or insert is a fixed reason, never a success, and the host message is logged', async () => {
  await expect(insertTable(fakeHost({ensureAccess: jest.fn(async () => false)}), 3, 4)).resolves.toBe(
    copy['error.permission'],
  );
  const noPage = fakeHost({getPageSize: jest.fn(async () => fail(2, 'raw host message'))});
  await expect(insertTable(noPage, 3, 4)).resolves.toBe(copy['error.page']);
  expect(noPage.log).toHaveBeenCalledWith(expect.stringContaining('raw host message'));
  await expect(insertTable(fakeHost({insertGeometry: jest.fn(async () => ok(false))}), 3, 4)).resolves.toBe(
    copy['error.refused'],
  );
  const refused = fakeHost({insertGeometry: jest.fn(async () => fail(1501, 'raw refusal'))});
  await expect(insertTable(refused, 3, 4)).resolves.toBe(copy['error.refused']);
  expect(refused.log).toHaveBeenCalledWith(expect.stringContaining('raw refusal'));
});

test('the button opens a full view, its name ends with «…», and only its own press opens the view', async () => {
  const register = jest.fn(async () => ok(true as const));
  const open = jest.fn();
  const button = tableButton({register, unregister: jest.fn(async () => ok(true as const)), open, icon: 'table.png', log: () => {}});
  await button.start();
  const [, , config] = (register.mock.calls[0] as unknown[]) as [number, string[], {showType: number; name: string}];
  expect(config.showType).toBe(SHOW_FULL_VIEW);
  expect(buttonKindProblem(config)).toBeNull();
  expect(button.press(100)).toBe(false);
  expect(open).not.toHaveBeenCalled();
  expect(button.press(TABLE_BUTTON_ID)).toBe(false);
  expect(open).toHaveBeenCalledTimes(1);
});

describe('the Table view', () => {
  const mount = async (insert: (rows: number, columns: number) => Promise<string | null>, close = jest.fn()) => {
    openView('table');
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App close={close} insertTable={insert} />);
    });
    mounted.push(tree);
    return {tree, close};
  };
  const press = async (tree: ReactTestRenderer, label: string) => {
    const [target] = pressables(tree.root, label);
    expect(target).toBeDefined();
    await act(async () => {
      target!.props.onPress();
    });
  };

  const mounted: ReactTestRenderer[] = [];
  afterEach(async () => {
    // Unmount first: Settings would load its file after the test ends.
    await act(async () => mounted.splice(0).forEach(tree => tree.unmount()));
    openView('settings');
  });

  test('opens at 3 x 4, inserts the chosen size and closes back to Settings', async () => {
    const insert = jest.fn(async () => null);
    const {tree, close} = await mount(insert);
    expect(shownTexts(tree.root)).toEqual(expect.arrayContaining([copy.title, copy.rows, '3', copy.columns, '4']));
    await press(tree, copy['more.label'].replace('{what}', 'rows'));
    await press(tree, copy['less.label'].replace('{what}', 'columns'));
    await press(tree, copy.insert);
    expect(insert).toHaveBeenCalledWith(4, 3);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('a failed insert shows the Error state with its reason', async () => {
    const {tree, close} = await mount(async () => copy['error.refused']);
    await press(tree, copy.insert);
    expect(shownTexts(tree.root)).toEqual(expect.arrayContaining([copy['error.what'], copy['error.refused']]));
    expect(close).not.toHaveBeenCalled();
  });

  test('while the insert runs the bar says «Inserting…» and − and + take no tap', async () => {
    let finish!: (reason: string | null) => void;
    const {tree} = await mount(() => new Promise(resolve => (finish = resolve)));
    await press(tree, copy.insert);
    expect(shownTexts(tree.root)).toContain(copy.inserting);
    const counts = tree.root.findAll(
      node => typeof node.props.accessibilityLabel === 'string' && /^(Fewer|More) /.test(node.props.accessibilityLabel) && typeof node.props.onPress === 'function',
    );
    expect(counts.length).toBeGreaterThan(0);
    counts.forEach(node => expect(node.props.disabled).toBe(true));
    await act(async () => finish(null));
  });
});
