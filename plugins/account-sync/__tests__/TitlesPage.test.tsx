/**
 * «Task Titles ›» (#681, #779): a page of To-Do whose marks each open their own page, every level of
 * a mark with its own symbol grid, a choice that would be refused disabled with its reason, and
 * Restore Default per mark beside Restore Defaults for all.
 */
import React from 'react';
import {Dimensions, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {TOOL_POPUP_ID} from '@ink-tools/ui-kit/ToolPopup';
import {ok} from '@ink-tools/sn-adapter/official';
import {DEFAULT_TITLE_MARKS, TITLE_MARK_GRIDS, type TitleMarks} from '@ink-tools/sync-core';
import {defaultSettings, setModule} from '@ink-tools/sync-core/settings';
import {markValues, refusalOf, symbolsFor, titlesPage} from '../src/TitlesPage';
import {SettingsShell} from '../src/SettingsShell';
import {settingsSections} from '../src/SettingsForm';
import {copy, format} from '../src/copy';
import type {Ask} from '../src/SettingsShell';

/** Account Sync's Settings with To-Do on and «Task Titles ›» in it, as App draws them. */
function Settings({marks, saved, ask}: {marks: TitleMarks; saved: TitleMarks[]; ask?: Ask}) {
  const settings = setModule(defaultSettings(), 'todo', true);
  const titles = titlesPage(marks, next => saved.push(next), ask);
  return <SettingsShell state={{kind: 'ready'}} onClose={() => {}} sections={onConnect => settingsSections({settings, onChange: () => {}, onConnect, titles})} />;
}

function render(marks: TitleMarks = DEFAULT_TITLE_MARKS, ask?: Ask) {
  const saved: TitleMarks[] = [];
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<Settings marks={marks} saved={saved} ask={ask} />);
  });
  return {tree, saved};
}
const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => String(node.props.children));
const buttons = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => typeof node.props.accessibilityLabel === 'string' && typeof node.props.onPress === 'function' && node.props.accessibilityRole === 'button');
/** The button whose label is `label`, or starts with it as a sub-page row's does («Priority, !!! !! !»). */
const button = (tree: ReactTestRenderer, label: string) =>
  buttons(tree).find(node => node.props.accessibilityLabel === label || node.props.accessibilityLabel.startsWith(`${label}, `))!;
const press = (tree: ReactTestRenderer, label: string) => act(() => button(tree, label).props.onPress());
const open = (tree: ReactTestRenderer, ...labels: string[]) => labels.forEach(label => press(tree, label));
/** A symbol's cell in one mark's grid. */
const cell = (tree: ReactTestRenderer, symbol: string, field: string) =>
  tree.root.find(node => node.props.accessibilityLabel === format('titles.choose.symbol', {symbol, field}) && typeof node.props.onPress === 'function');
const TODO_TITLES = [copy['module.todo'], copy['titles.title']];
/** Lays out each priority row as a device does, so its popup can stand by it, then opens the row `label`. */
const openLevel = (tree: ReactTestRenderer, label: string) => {
  for (const row of tree.root.findAll(node => node.props.collapsable === false && typeof node.props.onLayout === 'function')) {
    act(() => row.props.onLayout({nativeEvent: {layout: {x: 0, y: 300, width: 900, height: 120}}}));
  }
  press(tree, label);
};

beforeEach(() => {
  // The Manta's window, as the renders draw it.
  jest.spyOn(Dimensions, 'get').mockReturnValue({width: 1024, height: 1365.3, scale: 1.875, fontScale: 1});
});
afterEach(() => {
  jest.restoreAllMocks();
});

test('«Task Titles ›» is a page of To-Do, no section of the menu, each mark a row with its value (#779)', () => {
  const settings = setModule(defaultSettings(), 'todo', true);
  const sections = settingsSections({settings, onChange: () => {}, onConnect: () => {}, titles: titlesPage(DEFAULT_TITLE_MARKS, () => {})});
  expect(sections.map(section => section.label)).not.toContain(copy['titles.title']);
  // Its row opens To-Do's page, before the intervals.
  const todo = sections.find(section => section.label === copy['module.todo'])!;
  expect(todo.pages?.map(page => page.label)[0]).toBe(copy['titles.title']);
  const {tree} = render();
  open(tree, ...TODO_TITLES);
  const values = markValues(DEFAULT_TITLE_MARKS);
  const rows = buttons(tree).map(node => node.props.accessibilityLabel as string);
  for (const key of ['priority', 'repeat', 'comments', 'attachments', 'labels', 'time', 'parent'] as const) {
    expect(rows).toContain(`${copy[`titles.${key}`]}, ${values[key]}`);
  }
  expect(values.labels).toBe(copy['titles.off']);
  // The separator sits between two names, never alone beside the row's chevron.
  expect(values.parent).toBe(format('titles.parent.sample', {separator: DEFAULT_TITLE_MARKS.parent.separator}));
  expect(texts(tree)).toContain(copy['titles.saved']);
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('Priority shows its three levels as rows of their marks; a row opens its grid, «Off» first, in a popup (#779, D195 A)', () => {
  const {tree, saved} = render();
  open(tree, ...TODO_TITLES, copy['titles.priority']);
  for (const key of ['p1', 'p2', 'p3'] as const) {
    expect(button(tree, `${copy[`titles.field.${key}`]}, ${DEFAULT_TITLE_MARKS.priority[key].text}`) !== undefined).toBe(true);
  }
  const popups = () => tree.root.findAll(node => node.props.nativeID === TOOL_POPUP_ID).length;
  expect(popups()).toBe(0);
  expect(screenBreaks(tree.root)).toEqual([]);
  // The row's box, as a device lays it out, so the popup can stand by it.
  const row = tree.root.findAll(node => node.props.collapsable === false && typeof node.props.onLayout === 'function')[0];
  act(() => row.props.onLayout({nativeEvent: {layout: {x: 0, y: 300, width: 900, height: 120}}}));
  press(tree, `${copy['titles.field.p1']}, ${DEFAULT_TITLE_MARKS.priority.p1.text}`);
  expect(popups()).toBeGreaterThan(0);
  act(() => cell(tree, '★', copy['titles.field.p1']).props.onPress());
  expect(saved.at(-1)?.priority.p1).toEqual({show: true, text: '★'});
  // «Off» is the grid's first cell, in place of a switch.
  act(() => cell(tree, copy['titles.off'], copy['titles.field.p1']).props.onPress());
  expect(saved.at(-1)?.priority.p1).toEqual({...DEFAULT_TITLE_MARKS.priority.p1, show: false});
});

test('a choice another mark already holds, or that prefixes it, is disabled and says why (#681, #779)', () => {
  // Each mark's grid is its own, so only a kept symbol from outside its grid can meet another's.
  const marks: TitleMarks = {...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '✎'}};
  const {tree, saved} = render(marks);
  open(tree, ...TODO_TITLES, copy['titles.comments']);
  const taken = cell(tree, '✎', copy['titles.field.comments']);
  expect(taken.props.accessibilityState.disabled).toBe(true);
  expect(taken.props.accessibilityHint).toBe(refusalOf(marks, {...marks, comments: {...marks.comments, text: '✎'}}));
  expect(taken.props.accessibilityHint).toContain(copy['titles.field.repeat']);
  expect(saved).toEqual([]);
});

test('a mark that is off greys its grid, saying to turn it on (#779)', () => {
  const {tree} = render();
  open(tree, ...TODO_TITLES, copy['titles.labels']);
  const any = cell(tree, symbolsFor('labels', DEFAULT_TITLE_MARKS.labels.text)[0], copy['titles.field.labels']);
  expect(any.props.accessibilityHint).toBe(format('titles.offReason', {mark: copy['titles.show.labels']}));
});

test('a saved symbol outside its grid, such as ❕ or the former 💬, stays offered and chosen, never dropped (#779)', () => {
  expect(symbolsFor('repeat', '§')).toContain('§');
  expect(symbolsFor('repeat', DEFAULT_TITLE_MARKS.repeat.text)).not.toContain('§');
  const {tree, saved} = render({...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '§'}, comments: {...DEFAULT_TITLE_MARKS.comments, text: '💬'}});
  open(tree, ...TODO_TITLES, copy['titles.repeat']);
  expect(cell(tree, '§', copy['titles.field.repeat']).props.accessibilityState.selected).toBe(true);
  expect(saved).toEqual([]);
  const old = render({...DEFAULT_TITLE_MARKS, priority: {...DEFAULT_TITLE_MARKS.priority, p1: {show: true, text: '❕'}}});
  open(old.tree, ...TODO_TITLES, copy['titles.priority']);
  expect(button(old.tree, `${copy['titles.field.p1']}, ❕`) !== undefined).toBe(true);
  openLevel(old.tree, `${copy['titles.field.p1']}, ❕`);
  expect(cell(old.tree, '❕', copy['titles.field.p1']).props.accessibilityState.selected).toBe(true);
  expect(old.saved).toEqual([]);
});

test('each mark offers its own grid; a symbol another priority level holds is unavailable, with the reason (#779)', () => {
  const marks: TitleMarks = {...DEFAULT_TITLE_MARKS, priority: {...DEFAULT_TITLE_MARKS.priority, p1: {show: true, text: '★'}}};
  const {tree, saved} = render(marks);
  open(tree, ...TODO_TITLES, copy['titles.priority']);
  openLevel(tree, `${copy['titles.field.p2']}, ${DEFAULT_TITLE_MARKS.priority.p2.text}`);
  for (const symbol of TITLE_MARK_GRIDS.p2) {expect(cell(tree, symbol, copy['titles.field.p2'])).toBeDefined();}
  const taken = cell(tree, '★', copy['titles.field.p2']);
  expect(taken.props.accessibilityState.disabled).toBe(true);
  expect(taken.props.accessibilityHint).toContain(copy['titles.field.p1']);
  act(() => taken.props.onPress());
  expect(saved).toEqual([]);
  // A typed `!!!` always reads as P1, so P2 cannot take it, and says why.
  expect(cell(tree, '!!!', copy['titles.field.p2']).props.accessibilityHint).toBe(format('titles.problem.reserved', {first: copy['titles.field.p2'], symbol: '!!!', level: copy['titles.show.p1']}));
  act(() => cell(tree, '②', copy['titles.field.p2']).props.onPress());
  expect(saved.at(-1)?.priority.p2).toEqual({show: true, text: '②'});
  // Comments offers its own four, not priority's.
  const comments = render();
  open(comments.tree, ...TODO_TITLES, copy['titles.comments']);
  for (const symbol of TITLE_MARK_GRIDS.comments) {expect(cell(comments.tree, symbol, copy['titles.field.comments'])).toBeDefined();}
  expect(comments.tree.root.findAll(node => node.props.accessibilityLabel === format('titles.choose.symbol', {symbol: '★', field: copy['titles.field.comments']}))).toEqual([]);
});

test('Restore Default puts back one mark; Restore Defaults, once confirmed, every mark (#779)', async () => {
  const asked: string[] = [];
  const ask: Ask = async question => {
    asked.push(question);
    return ok(true);
  };
  const changed: TitleMarks = {...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '§'}};
  const {tree, saved} = render(changed, ask);
  open(tree, ...TODO_TITLES, copy['titles.repeat']);
  press(tree, format('titles.restoreOne.label', {value: DEFAULT_TITLE_MARKS.repeat.text}));
  expect(saved.at(-1)).toEqual(DEFAULT_TITLE_MARKS);
  // A mark already at its default: its Restore Default does not act.
  const fresh = render(changed, ask);
  open(fresh.tree, ...TODO_TITLES, copy['titles.comments']);
  const comments = fresh.tree.root.find(node => node.props.accessibilityLabel === format('titles.restoreOne.label', {value: DEFAULT_TITLE_MARKS.comments.text}) && node.props.accessibilityState);
  expect(comments.props.accessibilityState).toEqual(expect.objectContaining({disabled: true}));
  const all = render(changed, ask);
  open(all.tree, ...TODO_TITLES);
  await act(async () => button(all.tree, copy['titles.restore.button']).props.onPress());
  expect(asked).toEqual([copy['titles.restore.confirm']]);
  expect(all.saved).toEqual([DEFAULT_TITLE_MARKS]);
});

test('Subtasks opens its separator, cut mark and parent length, each one page (#779)', () => {
  const {tree, saved} = render();
  open(tree, ...TODO_TITLES, copy['titles.parent'], copy['titles.field.parentLength']);
  expect(screenBreaks(tree.root)).toEqual([]);
  const choice = `${copy['titles.field.parentLength']}: ${format('titles.parent.lengthChoice', {min: '12', max: '24'})}`;
  act(() => tree.root.find(node => node.props.accessibilityLabel === choice && typeof node.props.onPress === 'function').props.onPress());
  expect(saved.at(-1)?.parent).toEqual({...DEFAULT_TITLE_MARKS.parent, min: 12, max: 24});
});

test('a save that failed is said in the slot, never «Saved» (#774)', () => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<>{titlesPage(DEFAULT_TITLE_MARKS, () => {}, undefined, 'Could not save the settings: disk full.').fixed}</>);
  });
  const shown = tree.root.findAllByType(Text).map(node => [node.props.children, node.props.accessibilityRole]);
  expect(shown).toContainEqual(['Could not save the settings: disk full.', 'alert']);
  expect(shown.map(([text]) => text)).not.toContain(copy['titles.saved']);
});
