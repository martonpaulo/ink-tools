/** Bridge's opt-in switches over the sync-core Settings rules (#40). */
import {Notice, type Fix} from '@ink-tools/ui-kit';
import {HELPER_FIXES, type ModuleNeeds} from '../src/needs';
import React from 'react';
import {Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {
  activePlan,
  addIcsFeed,
  BridgeSettings,
  defaultSettings,
  MAX_ICS_FEEDS,
  setModule,
  setProvider,
  setTodoIntervals,
} from '@ink-tools/sync-core/settings';
import {allSections} from '@ink-tools/ui-kit/splitSettingsTest';
import {calendarPages, defaultCalendarChoices, intervalRows, intervalText, settingsSections, tabletOnlyNotice, type SettingsFormProps} from '../src/SettingsForm';
import {copy, format} from '../src/copy';

/** Every section's rows at once, as the two panes show them one at a time (#705). */
const SettingsForm = (props: SettingsFormProps) => allSections(settingsSections(props));

/** One page of the Calendar section, as its row opens it (#715); `close` is the page's return. */
function renderPage(key: 'defaultCalendar' | 'icsFeeds', settings: BridgeSettings, onChange = jest.fn(), row?: Parameters<typeof calendarPages>[2], close = jest.fn()) {
  const page = calendarPages(settings, onChange, row).pages?.find(p => p.key === key);
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<>{typeof page?.content === 'function' ? page.content(close) : page?.content}</>);
  });
  return {tree, onChange, close};
}

function render(settings: BridgeSettings, onChange = jest.fn()) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <SettingsForm settings={settings} onChange={onChange} />,
    );
  });
  return {tree, onChange};
}

const toggle = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    node =>
      node.props.accessibilityRole === 'switch' &&
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
const state = (tree: ReactTestRenderer, label: string) =>
  toggle(tree, label).props.accessibilityState;

// Each module's switch says «Sync <module>», so it never repeats the group caption above it (#411).
const ALL = [
  'Sync To-Do',
  'Sync Calendar',
  'Google',
  'iCloud',
  'ICS',
  'Sync Digest',
];

describe('SettingsForm (#40)', () => {
  it('shows a toggle per module and per provider, all off at first start', () => {
    const {tree} = render(defaultSettings());
    for (const label of ALL) {
      expect(state(tree, label).checked).toBe(false);
    }
  });

  // Owner D101 A: a settings screen shows its rows at once with their defaults, not a loading line.
  it('while loading shows each module switch at its default, grey, and nothing else (#528)', () => {
    const onChange = jest.fn();
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <SettingsForm settings={defaultSettings()} onChange={onChange} loading />,
      );
    });
    for (const label of ['Sync To-Do', 'Sync Calendar', 'Sync Digest']) {
      expect(state(tree, label)).toMatchObject({checked: false, disabled: true});
      act(() => toggle(tree, label).props.onPress());
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(toggle(tree, 'Google')).toBeUndefined();
    expect(screenBreaks(tree.root)).toEqual([]);
  });

  it('keeps a provider disabled until its module is on', () => {
    const off = render(defaultSettings()).tree;
    expect(state(off, 'Google').disabled).toBe(true);
    const on = render(setModule(defaultSettings(), 'calendar', true)).tree;
    expect(state(on, 'Google').disabled).toBe(false);
    expect(state(off, 'iCloud').disabled).toBe(true);
  });

  it('turns a module on, then a provider, through the model', () => {
    const {tree, onChange} = render(defaultSettings());
    act(() => toggle(tree, 'Sync Calendar').props.onPress());
    expect(onChange).toHaveBeenLastCalledWith(
      setModule(defaultSettings(), 'calendar', true),
    );
    const calendarOn = setModule(defaultSettings(), 'calendar', true);
    const next = render(calendarOn);
    act(() => toggle(next.tree, 'iCloud').props.onPress());
    expect(next.onChange).toHaveBeenLastCalledWith(
      setProvider(calendarOn, 'icloud', true),
    );
  });

  it('turning a module off keeps its provider switches, shown disabled (#565)', () => {
    const on = setProvider(
      setModule(defaultSettings(), 'calendar', true),
      'icloud',
      true,
    );
    const {tree, onChange} = render(on);
    expect(state(tree, 'iCloud').checked).toBe(true);
    act(() => toggle(tree, 'Sync Calendar').props.onPress());
    const off = onChange.mock.calls[0][0];
    expect(off.modules.calendar).toBe(false);
    expect(off.providers.icloud).toBe(true);
    expect(state(render(off).tree, 'iCloud').disabled).toBe(true);
  });

  it('To-Do has one switch: Todoist follows it, with no row of its own (#779)', () => {
    const {tree, onChange} = render(defaultSettings());
    expect(toggle(tree, 'Todoist')).toBeUndefined();
    act(() => toggle(tree, 'Sync To-Do').props.onPress());
    expect(onChange.mock.calls[0][0].providers.todoist).toBe(true);
  });

  it('«Sync To-Do» off stops To-Do\'s sync, on starts it, and the To-Do page holds that one switch (#779)', () => {
    const page = (settings: BridgeSettings, onChange = jest.fn()) => {
      const section = settingsSections({settings, onChange}).find(s => s.key === 'todo')!;
      let tree!: ReactTestRenderer;
      act(() => {
        tree = renderer.create(<>{section.content}</>);
      });
      const found = tree.root.findAll(n => n.props.accessibilityRole === 'switch' && typeof n.props.onPress === 'function');
      // A switch is found at each layer that carries its props: one label is one switch.
      return {labels: [...new Set(found.map(n => n.props.accessibilityLabel))], press: () => act(() => found[0].props.onPress()), onChange};
    };
    const writable = {todo: {available: true, canWrite: true}};
    const off = page(defaultSettings());
    expect(off.labels).toEqual(['Sync To-Do']);
    off.press();
    const started = off.onChange.mock.calls[0][0] as BridgeSettings;
    expect(activePlan(started, writable)).toMatchObject({modules: ['todo'], providers: ['todoist']});
    const on = page(started);
    expect(on.labels).toEqual(['Sync To-Do']);
    on.press();
    const stopped = on.onChange.mock.calls[0][0] as BridgeSettings;
    expect(activePlan(stopped, writable)).toMatchObject({modules: [], providers: []});
  });

  it('holds no «Send Tablet-Only Items» row on the To-Do or Calendar page (#768, #779)', () => {
    const on = setModule(setModule(defaultSettings(), 'todo', true), 'calendar', true);
    const {tree} = render(on);
    const shown = tree.root.findAllByType(Text).map(n => n.props.children);
    expect(shown).not.toContain(copy['sendTabletOnly.button']);
    expect(tree.root.findAll(n => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.includes(copy['sendTabletOnly.button']))).toHaveLength(0);
  });

  it('gives each module a section of its name, with no caption on its rows (#275, #274, #30, #705, #715)', () => {
    expect(settingsSections({settings: defaultSettings(), onChange: () => {}}).map(section => section.label)).toEqual([
      'To-Do',
      'Calendar',
      'Digest',
      'Storage',
    ]);
    const {tree} = render(defaultSettings());
    const headings = tree.root.findAll(
      n => n.type === Text && n.props.accessibilityRole === 'header',
    );
    // Storage's own caption is the section's bar title (#705); the ICS feeds are a page (#715).
    expect(headings.map(h => h.props.children)).toEqual([]);
  });

  it('never repeats a group caption as the title of a row under it (device round 6, #411)', () => {
    const {tree} = render(defaultSettings());
    const captions = new Set(
      tree.root.findAll(n => n.type === Text && n.props.accessibilityRole === 'header').map(h => h.props.children),
    );
    const switches = tree.root.findAll(n => n.props.accessibilityRole === 'switch' && typeof n.props.onPress === 'function');
    expect(switches.length).toBeGreaterThan(0);
    expect(switches.map(n => n.props.accessibilityLabel).filter(label => captions.has(label))).toEqual([]);
  });

  it('says what Digest saves from Telegram, and that Telegram cannot connect yet (#42)', () => {
    const {tree} = render(defaultSettings());
    const shown = tree.root.findAllByType(Text).map(n => n.props.children);
    expect(shown).toContain('Saves your Telegram Saved Messages to Digest. Telegram cannot connect on the tablet yet.');
  });

  it('a disabled provider switch never changes the settings', () => {
    const {tree, onChange} = render(defaultSettings());
    expect(toggle(tree, 'Google').props.disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the size rules', () => {
    expect(screenBreaks(render(defaultSettings()).tree.root)).toEqual([]);
    expect(
      screenBreaks(
        render(setModule(defaultSettings(), 'calendar', true)).tree.root,
      ),
    ).toEqual([]);
  });
});

describe('the Ink Tools Helper row (#771, #778)', () => {
  const helper = (fix?: Fix): ModuleNeeds => ({
    todo: [{id: 'helper', kind: 'hidden', state: fix ? {status: 'missing', problem: {what: 'Helper', fix}} : {status: 'ready'}}],
  });
  const mount = (props: Partial<SettingsFormProps>, settings: BridgeSettings) => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SettingsForm settings={settings} onChange={() => {}} {...props} />);
    });
    return tree;
  };
  const shown = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));
  const press = (tree: ReactTestRenderer, label: string) =>
    act(() => tree.root.find(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function').props.onPress());
  const todoOn = setModule(defaultSettings(), 'todo', true);

  const STEPS = [`1. ${copy['helper.downloadStep']}`, `2. ${copy['helper.installStep']}`];
  const COMMAND = 'adb install -r ink-tools-helper-*.apk';

  it('reads «Install…» when Helper is missing; its button shows the steps and the command, and a second press hides them', () => {
    const tree = mount({needs: helper(HELPER_FIXES.install)}, todoOn);
    expect(shown(tree)).toEqual(expect.arrayContaining([copy['helper.title'], copy['helper.about'], copy['helper.install']]));
    expect(shown(tree)).not.toContain(STEPS[0]);
    expect(shown(tree)).not.toContain(COMMAND);
    press(tree, `Install ${copy['helper.title']}`);
    expect(shown(tree)).toEqual(expect.arrayContaining([...STEPS, COMMAND]));
    press(tree, `Install ${copy['helper.title']}`);
    expect(shown(tree)).not.toContain(STEPS[0]);
    expect(shown(tree)).not.toContain(COMMAND);
  });

  it('reads «Turn On…» when Helper is off, with no note; its button shows and hides the turn-on step', () => {
    const tree = mount({needs: helper(HELPER_FIXES.turnOn)}, todoOn);
    expect(shown(tree)).toContain(copy['helper.turnOn']);
    expect(shown(tree)).not.toContain(copy['helper.install']);
    expect(shown(tree)).not.toContain(copy['helper.about']);
    press(tree, `Turn On ${copy['helper.title']}`);
    expect(shown(tree)).toContain(`1. ${copy['helper.turnOnStep']}`);
    expect(shown(tree)).not.toContain(COMMAND);
    press(tree, `Turn On ${copy['helper.title']}`);
    expect(shown(tree)).not.toContain(`1. ${copy['helper.turnOnStep']}`);
  });

  it('reads «Installed», with no action and no note, when Helper is ready', () => {
    const tree = mount({needs: helper()}, todoOn);
    expect(shown(tree)).toEqual(expect.arrayContaining([copy['helper.title'], copy['helper.installed']]));
    expect(shown(tree)).not.toContain(copy['helper.about']);
  });

  it('shows no row while not read yet, with To-Do off, and while the settings load', () => {
    for (const tree of [
      mount({}, todoOn),
      mount({needs: helper(HELPER_FIXES.install)}, defaultSettings()),
      mount({needs: helper(HELPER_FIXES.install), loading: true}, todoOn),
    ]) {
      expect(shown(tree)).not.toContain(copy['helper.title']);
    }
  });
});

describe('the ICS feeds field (#30)', () => {
  const ICS_ON = setProvider(
    setModule(defaultSettings(), 'calendar', true),
    'ics',
    true,
  );
  const SECRET = 'https://feeds.example.com/private/token-123/calendar.ics';
  const field = (tree: ReactTestRenderer) =>
    tree.root.findByProps({accessibilityLabel: copy['ics.field']});
  const button = (tree: ReactTestRenderer, label: string) =>
    tree.root.findAll(
      node =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === 'function',
    )[0];
  const texts = (tree: ReactTestRenderer) =>
    tree.root.findAllByType(Text).map(node => node.props.children);
  const renderFeeds = (settings: BridgeSettings, onChange = jest.fn()) => renderPage('icsFeeds', settings, onChange);

  it('adds a webcal address through the sync-core rule, and empties the field', () => {
    const {tree, onChange} = renderFeeds(ICS_ON);
    expect(button(tree, copy['ics.add']).props.disabled).toBe(true);
    act(() =>
      field(tree).props.onChangeText(' webcal://feeds.example.com/a.ics '),
    );
    expect(button(tree, copy['ics.add']).props.disabled).toBe(false);
    act(() => button(tree, copy['ics.add']).props.onPress());
    expect(onChange).toHaveBeenLastCalledWith(
      addIcsFeed(ICS_ON, 'webcal://feeds.example.com/a.ics'),
    );
    expect(field(tree).props.value).toBe('');
  });

  it('says why a wrong address is refused, and adds nothing', () => {
    const {tree, onChange} = renderFeeds(ICS_ON);
    act(() => field(tree).props.onChangeText('ftp://feeds.example.com/a.ics'));
    act(() => button(tree, copy['ics.add']).props.onPress());
    expect(onChange).not.toHaveBeenCalled();
    // ui-kit's inline notice, never a plain Text of the page's own (#528).
    expect(tree.root.findByType(Notice).props).toEqual({text: copy['ics.invalid'], error: true});
  });

  it('names a feed by its place and host only, and removes it', () => {
    const one = addIcsFeed(ICS_ON, SECRET);
    const {tree, onChange} = renderFeeds(one);
    const name = 'ICS 1 (feeds.example.com)';
    expect(texts(tree)).toContain(name);
    // The private path never shows (#30).
    expect(JSON.stringify(tree.toJSON())).not.toContain('token-123');
    act(() => button(tree, format('ics.removeLabel', {name})).props.onPress());
    expect(onChange.mock.calls[0][0].icsFeeds).toEqual([]);
  });

  it('acts only while Calendar and ICS are on, and says so', () => {
    const off = setProvider(ICS_ON, 'ics', false);
    const {tree} = renderFeeds({...off, icsFeeds: [SECRET]});
    expect(field(tree).props.editable).toBe(false);
    expect(button(tree, copy['ics.add']).props.disabled).toBe(true);
    expect(
      button(
        tree,
        format('ics.removeLabel', {name: 'ICS 1 (feeds.example.com)'}),
      ).props.disabled,
    ).toBe(true);
    expect(tree.root.findByType(Notice).props.text).toBe(copy['ics.off']);
  });

  it('stops at the limit and says why', () => {
    const icsFeeds = Array.from(
      {length: MAX_ICS_FEEDS},
      (_, i) => `https://feeds.example.com/${i}.ics`,
    );
    const {tree} = renderFeeds({...ICS_ON, icsFeeds});
    expect(button(tree, copy['ics.add']).props.disabled).toBe(true);
    expect(tree.root.findByType(Notice).props.text).toBe(
      format('ics.full', {max: String(MAX_ICS_FEEDS)}),
    );
  });

  it('keeps the size rules with feeds listed', () => {
    expect(screenBreaks(renderFeeds(addIcsFeed(ICS_ON, SECRET)).tree.root)).toEqual(
      [],
    );
  });
});

describe('the tablet-only notice, said once at its own setting (#411)', () => {
  const todoOn = setModule(defaultSettings(), 'todo', true);
  const calendarOn = setModule(defaultSettings(), 'calendar', true);
  const ran = (module: 'todo' | 'calendar', keptLocal: number) => ({
    id: module,
    name: module === 'todo' ? 'To-Do' : 'Calendar',
    status: {
      state: 'ran' as const,
      run: {module, at: 0, counts: {added: 0, changed: 0, removed: 0}, errors: [], warnings: [], keptLocal},
    },
  });

  it('says what the switch sends and to where before a pass counted, or with none left (device round 6)', () => {
    // A count read from the tablet alone before the first pass was twice the real one (486 for 233).
    expect(tabletOnlyNotice('todo', todoOn)).toBe(
      'Turn this on to send tasks that exist only on the tablet to Todoist.',
    );
    expect(tabletOnlyNotice('todo', todoOn, ran('todo', 0))).toBe(
      'Turn this on to send tasks that exist only on the tablet to Todoist.',
    );
    expect(tabletOnlyNotice('calendar', calendarOn)).toBe(
      'Turn this on to send events that exist only on the tablet to Google and iCloud.',
    );
    const sending = {...calendarOn, sendTabletOnly: {...calendarOn.sendTabletOnly, calendar: true}};
    expect(tabletOnlyNotice('calendar', sending)).toBe(
      'Sends events that exist only on the tablet to Google and iCloud at each sync.',
    );
    expect(tabletOnlyNotice('todo', defaultSettings())).toBeUndefined();
  });

  it('names one item in the singular and more in the plural, never «task(s)»', () => {
    expect(tabletOnlyNotice('todo', todoOn, ran('todo', 1))).toBe(
      '1 task exists only on the tablet. Turn this on to send it to Todoist.',
    );
    expect(tabletOnlyNotice('todo', todoOn, ran('todo', 233))).toBe(
      '233 tasks exist only on the tablet. Turn this on to send them to Todoist.',
    );
    expect(tabletOnlyNotice('calendar', calendarOn, ran('calendar', 2))).toBe(
      '2 events exist only on the tablet. Turn this on to send them to Google and iCloud.',
    );
  });

  it('says where the items go once the switch is on', () => {
    const sending = {...todoOn, sendTabletOnly: {...todoOn.sendTabletOnly, todo: true}};
    expect(tabletOnlyNotice('todo', sending, ran('todo', 1))).toBe('1 task goes to Todoist at the next sync.');
  });

  it('shows no count and no «Send Tablet-Only Items» on the module page: both live in Test Mode (#768)', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SettingsForm settings={todoOn} onChange={() => {}} modules={[ran('todo', 233)]} />);
    });
    const shown = tree.root.findAllByType(Text).map(n => n.props.children).filter(t => typeof t === 'string');
    expect(shown.filter(t => (t as string).includes('233'))).toHaveLength(0);
    expect(shown).not.toContain(copy['sendTabletOnly.button']);
  });
});

describe('the calendar for new tablet events (#29)', () => {
  const calendarOn = setModule(defaultSettings(), 'calendar', true);
  const ran = (calendars: {calendarId: string; name: string; provider: 'google' | 'icloud'}[]) => ({
    id: 'calendar',
    name: 'Calendar',
    status: {
      state: 'ran' as const,
      run: {module: 'calendar' as const, at: 0, counts: {added: 0, changed: 0, removed: 0}, errors: [], warnings: [], calendars},
    },
  });
  const work = {calendarId: 'g1', name: 'Work', provider: 'google' as const};
  const radio = (tree: ReactTestRenderer, label: string) =>
    tree.root.findAll(
      node =>
        node.props.accessibilityRole === 'radio' &&
        node.props.accessibilityLabel === `${copy['defaultCalendar.title']}: ${label}` &&
        typeof node.props.onPress === 'function',
    )[0];

  it('offers none and each calendar the last pass listed; a saved one it did not list stays, named so', () => {
    expect(defaultCalendarChoices(calendarOn)).toEqual([{value: '', label: copy['defaultCalendar.none']}]);
    expect(defaultCalendarChoices(calendarOn, ran([work]))).toEqual([
      {value: '', label: copy['defaultCalendar.none']},
      {value: 'g1', label: 'Work (Google)'},
    ]);
    expect(defaultCalendarChoices({...calendarOn, defaultCalendarId: 'gone'}, ran([work]))[2]).toEqual({
      value: 'gone',
      label: copy['defaultCalendar.missing'],
    });
  });

  it('is a page only while Calendar is on, and a press saves the choice and returns to the section', () => {
    const {tree, onChange, close} = renderPage('defaultCalendar', calendarOn, jest.fn(), ran([work]));
    act(() => radio(tree, 'Work (Google)').props.onPress());
    expect(onChange).toHaveBeenLastCalledWith({...calendarOn, defaultCalendarId: 'g1'});
    expect(close).toHaveBeenCalledTimes(1);
    const chosen = renderPage('defaultCalendar', {...calendarOn, defaultCalendarId: 'g1'}, onChange, ran([work]));
    act(() => radio(chosen.tree, copy['defaultCalendar.none']).props.onPress());
    expect(onChange).toHaveBeenLastCalledWith(calendarOn);
    expect(calendarPages(defaultSettings(), jest.fn()).pages?.map(page => page.key)).toEqual(['icsFeeds']);
    // The section's own rows hold no choice (#715).
    expect(radio(render(calendarOn).tree, copy['defaultCalendar.none'])).toBeUndefined();
  });

  // On the Nomad the choices and the feeds under Calendar's own rows paged (device round, #715).
  it('opens the choice and the ICS feeds as pages that grow, each showing its value on its row (#715)', () => {
    const pages = calendarPages({...calendarOn, defaultCalendarId: 'g1'}, jest.fn(), ran([work])).pages ?? [];
    expect(pages.map(page => [page.label, page.value, page.grows])).toEqual([
      [copy['defaultCalendar.title'], 'Work (Google)', true],
      [copy['ics.caption'], copy['ics.offValue'], true],
    ]);
    const icsOn = setProvider(calendarOn, 'ics', true);
    expect(calendarPages(icsOn, jest.fn()).pages?.[1].value).toBe(copy['ics.none']);
    const feeds = addIcsFeed(addIcsFeed(icsOn, 'https://feeds.example.com/a.ics'), 'https://feeds.example.com/b.ics');
    expect(calendarPages(feeds, jest.fn()).pages?.[1].value).toBe('2 feeds');
    expect(calendarPages(addIcsFeed(icsOn, 'https://feeds.example.com/a.ics'), jest.fn()).pages?.[1].value).toBe('1 feed');
    // The page's controls are off with Calendar or ICS off, so the row says so (interface rule 16).
    expect(calendarPages(setModule(feeds, 'calendar', false), jest.fn()).pages?.[0].value).toBe(copy['ics.offValue']);
    expect(settingsSections({settings: calendarOn, onChange: jest.fn()}).find(section => section.key === 'calendar')?.grows).toBeFalsy();
  });
});

/** The automatic sync's two intervals at the end of the To-Do section (#764). */
describe('the interval pages', () => {
  const todoOn = setModule(defaultSettings(), 'todo', true);
  function page(settings: BridgeSettings, key: 'backgroundMinutes' | 'openSeconds') {
    const onChange = jest.fn();
    const close = jest.fn();
    const rows = intervalRows(settings, onChange);
    const found = rows.pages?.find(p => p.key === key);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<>{typeof found?.content === 'function' ? found.content(close) : found?.content}</>);
    });
    const radio = (label: string) =>
      tree.root.findAll(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === `${found?.label}: ${label}` && typeof node.props.onPress === 'function')[0];
    const radios = () => [...new Set(tree.root.findAll(node => node.props.accessibilityRole === 'radio' && typeof node.props.onPress === 'function').map(node => node.props.accessibilityLabel as string))];
    return {found, radio, radios, onChange, close};
  }

  it('are two pages of the To-Do section, each showing its value under its row', () => {
    const todo = settingsSections({settings: todoOn, onChange: jest.fn()}).find(s => s.key === 'todo');
    expect(todo?.pages?.map(p => [p.label, p.value])).toEqual([
      ['Background Interval', '5 minutes'],
      ['Interval With To-Do Open', '20 seconds'],
    ]);
  });

  it('a pick saves the interval through the sync-core rule and returns to the section', () => {
    const {radio, onChange, close} = page(todoOn, 'openSeconds');
    expect(radio('20 seconds').props.accessibilityState.checked).toBe(true);
    act(() => radio('60 seconds').props.onPress());
    expect(onChange).toHaveBeenCalledWith(setTodoIntervals(todoOn, {backgroundMinutes: 5, openSeconds: 60}));
    expect(close).toHaveBeenCalled();
  });

  it('offers only allowed steps, and a saved value outside them stays a choice', () => {
    const odd = setTodoIntervals(todoOn, {backgroundMinutes: 7, openSeconds: 20});
    const {radios, found} = page(odd, 'backgroundMinutes');
    expect(found?.value).toBe('7 minutes');
    expect(radios().map(label => label.replace(`${found?.label}: `, ''))).toEqual(
      ['2 minutes', '5 minutes', '7 minutes', '10 minutes', '15 minutes', '30 minutes', '60 minutes'],
    );
  });

  it('Restore Default Intervals is off at the defaults and puts them back after a change', () => {
    const restore = (settings: BridgeSettings) => {
      const onChange = jest.fn();
      let tree!: ReactTestRenderer;
      act(() => {
        tree = renderer.create(<>{intervalRows(settings, onChange).after}</>);
      });
      const button = tree.root.findAll(node => node.props.accessibilityLabel === copy['interval.restore'] && typeof node.props.onPress === 'function')[0];
      return {button, onChange};
    };
    expect(restore(todoOn).button.props.disabled).toBe(true);
    const changed = setTodoIntervals(todoOn, {backgroundMinutes: 30, openSeconds: 10});
    const {button, onChange} = restore(changed);
    expect(button.props.disabled).toBe(false);
    act(() => button.props.onPress());
    expect(onChange).toHaveBeenCalledWith(todoOn);
    expect(intervalText('backgroundMinutes', 1)).toBe('1 minute');
  });
});
