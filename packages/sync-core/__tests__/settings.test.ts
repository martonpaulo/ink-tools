import {
  activePlan,
  MODULE_PROVIDERS,
  addIcsFeed,
  icsFeedName,
  MAX_ICS_FEEDS,
  removeIcsFeed,
  defaultSettings,
  parseSettings,
  serializeSettings,
  setModule,
  setProvider,
  setDefaultCalendar,
  setSendTabletOnly,
  setTestMode,
  setTitleMarks,
  forgetEarlierTitleMarks,
  MAX_EARLIER_TITLE_MARKS,
  titleMarksOf,
  DEFAULT_TODO_INTERVALS,
  restoreTodoIntervals,
  setTodoIntervals,
  TODO_INTERVAL_STEPS,
  todoIntervalProblems,
  todoIntervalsOf,
} from '../src/settings';
import {DEFAULT_TITLE_MARKS, type TitleMarks} from '../src/titles';

test('everything is off by default', () => {
  const s = defaultSettings();
  expect(Object.values(s.modules).concat(Object.values(s.providers)).some(Boolean)).toBe(false);
});

test('a provider needs its module on; an off module keeps its providers but runs none', () => {
  let s = defaultSettings();
  expect(() => setProvider(s, 'google', true)).toThrow(/calendar module/);
  s = setProvider(setModule(s, 'calendar', true), 'google', true);
  s = setModule(s, 'calendar', false);
  expect(s.providers.google).toBe(true);
  const proof = {available: true, canWrite: true};
  expect(activePlan(s, {calendar: proof, todo: proof}).providers).toEqual([]);
});

test('setModule turns To-Do\'s one provider on and off with it (#779)', () => {
  const on = setModule(defaultSettings(), 'todo', true);
  expect(on.providers.todoist).toBe(true);
  expect(setModule(on, 'todo', false).providers.todoist).toBe(false);
  // Calendar has several services, so its module never sets them.
  expect(setModule(defaultSettings(), 'calendar', true).providers).toMatchObject({google: false, icloud: false, ics: false});
  // Todoist follows To-Do, so a switch that would disagree is refused.
  expect(() => setProvider(on, 'todoist', false)).toThrow(/follows the todo module/);
  expect(setProvider(on, 'todoist', true)).toEqual(on);
});

test('an old file with To-Do on and Todoist off reads To-Do off; both on reads on (#779)', () => {
  const file = (todo: boolean, todoist: boolean) =>
    parseSettings(JSON.stringify({schema: 1, modules: {todo}, providers: {todoist}}));
  expect(file(true, false).modules.todo).toBe(false);
  expect(file(true, false).providers.todoist).toBe(false);
  expect(file(false, true).modules.todo).toBe(false);
  expect(file(false, true).providers.todoist).toBe(false);
  expect(file(true, true).modules.todo).toBe(true);
  expect(file(true, true).providers.todoist).toBe(true);
});

test('serialize then parse round-trips; unknown keys drop; bad input throws', () => {
  const s = setModule(defaultSettings(), 'todo', true);
  expect(parseSettings(serializeSettings(s))).toEqual(s);
  const withExtra = JSON.stringify({...s, modules: {...s.modules, extra: true}});
  expect(parseSettings(withExtra)).toEqual(s);
  expect(() => parseSettings('{"schema":2}')).toThrow(/schema/);
  expect(() => parseSettings('{"schema":1,"modules":{"todo":"yes"},"providers":{}}')).toThrow(/boolean/);
  expect(() => parseSettings('{"schema":1}')).toThrow(/modules missing/);
});

test('the plan runs only opted-in modules the probe proved, and reports the blocked ones', () => {
  let s = setProvider(setModule(defaultSettings(), 'calendar', true), 'google', true);
  s = setModule(s, 'todo', true);
  const proved = {available: true, canWrite: true};
  expect(activePlan(s, {calendar: proved, todo: {available: false, canWrite: false}})).toEqual({
    modules: ['calendar'],
    providers: ['google'],
    blocked: ['todo'],
    sendTabletOnly: {todo: true, calendar: true},
  });
  // no probe answer at all: nothing runs
  expect(activePlan(s, {})).toEqual({modules: [], providers: [], blocked: ['todo', 'calendar'], sendTabletOnly: {todo: true, calendar: true}});
});

test('the plan blocks a module whose reads pass but whose writes are refused (#67)', () => {
  const s = setModule(setModule(defaultSettings(), 'calendar', true), 'todo', true);
  expect(activePlan(s, {calendar: {available: true, canWrite: false}, todo: {available: true, canWrite: true}})).toEqual({
    modules: ['todo'],
    providers: ['todoist'],
    blocked: ['calendar'],
    sendTabletOnly: {todo: true, calendar: true},
  });
});

describe('Test Mode (#768)', () => {
  const proved = {available: true, canWrite: true};
  const both = setModule(setModule(defaultSettings(), 'calendar', true), 'todo', true);

  test('outside Test Mode both modules always send tablet-only items, whatever the stored switches say', () => {
    expect(activePlan(both, {calendar: proved, todo: proved}).sendTabletOnly).toEqual({todo: true, calendar: true});
  });

  test("inside Test Mode each module sends them only as Test Mode's own switch says", () => {
    const test = setSendTabletOnly(setTestMode(both, true), 'calendar', true);
    expect(activePlan(test, {calendar: proved, todo: proved}).sendTabletOnly).toEqual({todo: false, calendar: true});
  });

  test('on writes the key, off leaves none, and both round-trip', () => {
    const on = setTestMode(defaultSettings(), true);
    expect(on.testMode).toBe(true);
    expect(parseSettings(serializeSettings(on))).toEqual(on);
    const off = setTestMode(on, false);
    expect('testMode' in off).toBe(false);
    expect(parseSettings(serializeSettings(off))).toEqual(defaultSettings());
  });

  test("a round's project of #423 left in the file reads as Test Mode on, and the old key is dropped", () => {
    const read = parseSettings(JSON.stringify({schema: 1, modules: {}, providers: {}, todoistProject: 'teste ink-tools'}));
    expect(read.testMode).toBe(true);
    expect('todoistProject' in read).toBe(false);
    expect(parseSettings(JSON.stringify({schema: 1, modules: {}, providers: {}, testMode: false, todoistProject: 'x'})).testMode).toBeUndefined();
  });

  test('a wrong type throws, never reads as off', () => {
    expect(() => parseSettings(JSON.stringify({schema: 1, modules: {}, providers: {}, testMode: 'yes'}))).toThrow('settings: testMode is not a boolean');
    expect(() => parseSettings(JSON.stringify({schema: 1, modules: {}, providers: {}, todoistProject: ' '}))).toThrow('settings: todoistProject is not a project name');
  });
});

test('«Send tablet-only items» is off by default, round-trips, and a wrong type throws', () => {
  expect(defaultSettings().sendTabletOnly).toEqual({todo: false, calendar: false});
  const on = setSendTabletOnly({...defaultSettings(), firstLinked: {todo: 1000}}, 'todo', true);
  expect(parseSettings(serializeSettings(on))).toEqual(on);
  expect(parseSettings(JSON.stringify({schema: 1, modules: {}, providers: {}})).sendTabletOnly).toEqual({todo: false, calendar: false});
  expect(() => parseSettings(JSON.stringify({schema: 1, modules: {}, providers: {}, sendTabletOnly: {todo: 'yes'}}))).toThrow('settings: sendTabletOnly.todo is not a boolean');
});

test('an ICS feed is named by its place and host, never its path (#30)', () => {
  expect(icsFeedName('webcal://feeds.example.com/private/token-1/a.ics', 0)).toBe('ICS 1 (feeds.example.com)');
  expect(icsFeedName('https://cal.example.org/b.ics?key=secret', 2)).toBe('ICS 3 (cal.example.org)');
});

test('ICS feed addresses: none by default, https or webcal kept once, round-trip, a bad one throws (#30)', () => {
  expect(defaultSettings().icsFeeds).toEqual([]);
  let s = addIcsFeed(defaultSettings(), ' webcal://feeds.example.com/a.ics ');
  s = addIcsFeed(addIcsFeed(s, 'https://feeds.example.com/b.ics'), 'https://feeds.example.com/b.ics');
  expect(s.icsFeeds).toEqual(['webcal://feeds.example.com/a.ics', 'https://feeds.example.com/b.ics']);
  expect(parseSettings(serializeSettings(s)).icsFeeds).toEqual(s.icsFeeds);
  expect(removeIcsFeed(s, 'https://feeds.example.com/b.ics').icsFeeds).toEqual(['webcal://feeds.example.com/a.ics']);
  expect(() => addIcsFeed(s, 'http://feeds.example.com/c.ics')).toThrow('https: or webcal:');
  expect(() => addIcsFeed(s, 'feeds.example.com/c.ics')).toThrow('https: or webcal:');
  const stored = JSON.parse(serializeSettings(s));
  expect(() => parseSettings(JSON.stringify({...stored, icsFeeds: 'x'}))).toThrow('icsFeeds');
  expect(() => parseSettings(JSON.stringify({...stored, icsFeeds: [3]}))).toThrow('icsFeeds');
  expect(() => parseSettings(JSON.stringify({...stored, icsFeeds: ['ftp://x/y']}))).toThrow('https: or webcal:');
  const {icsFeeds: _gone, ...older} = stored;
  expect(parseSettings(JSON.stringify(older)).icsFeeds).toEqual([]);
  let full = defaultSettings();
  for (let i = 0; i < MAX_ICS_FEEDS; i++) full = addIcsFeed(full, `https://feeds.example.com/${i}.ics`);
  expect(() => addIcsFeed(full, 'https://feeds.example.com/more.ics')).toThrow(`at most ${MAX_ICS_FEEDS}`);
});

test('the calendar for new tablet events: none by default, chosen, cleared, round-trips, a wrong one throws (#29)', () => {
  expect(defaultSettings().defaultCalendarId).toBeUndefined();
  const chosen = setDefaultCalendar(defaultSettings(), 'g1');
  expect(chosen.defaultCalendarId).toBe('g1');
  expect(parseSettings(serializeSettings(chosen))).toEqual(chosen);
  const cleared = setDefaultCalendar(chosen, undefined);
  expect('defaultCalendarId' in cleared).toBe(false);
  expect(parseSettings(serializeSettings(cleared))).toEqual(defaultSettings());
  const stored = JSON.parse(serializeSettings(defaultSettings()));
  expect(() => parseSettings(JSON.stringify({...stored, defaultCalendarId: 3}))).toThrow('defaultCalendarId');
  expect(() => parseSettings(JSON.stringify({...stored, defaultCalendarId: ''}))).toThrow('defaultCalendarId');
});

describe('the Todoist title marks (#681)', () => {
  const plus: TitleMarks = {...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '↻'}};
  const star: TitleMarks = {...DEFAULT_TITLE_MARKS, priority: {...DEFAULT_TITLE_MARKS.priority, p1: {show: true, text: '★'}}};

  test('absent marks are #680 set, and a saved set reads back', () => {
    expect(titleMarksOf(defaultSettings())).toEqual(DEFAULT_TITLE_MARKS);
    const saved = setTitleMarks(defaultSettings(), plus);
    expect(parseSettings(serializeSettings(saved))).toEqual(saved);
    expect(titleMarksOf(saved)).toEqual(plus);
  });

  test('a change keeps the set it replaced as earlier, newest first, once each', () => {
    const once = setTitleMarks(defaultSettings(), plus);
    expect(once.earlierTitleMarks).toEqual([DEFAULT_TITLE_MARKS]);
    const twice = setTitleMarks(once, star);
    expect(twice.earlierTitleMarks).toEqual([plus, DEFAULT_TITLE_MARKS]);
    // Restore Defaults: the defaults are the marks now, so they are no earlier set.
    const restored = setTitleMarks(twice, DEFAULT_TITLE_MARKS);
    expect(titleMarksOf(restored)).toEqual(DEFAULT_TITLE_MARKS);
    expect(restored.earlierTitleMarks).toEqual([star, plus]);
    expect(setTitleMarks(restored, DEFAULT_TITLE_MARKS)).toBe(restored);
  });

  test('earlier sets stay bounded, and a pass forgets only the ones it rewrote', () => {
    let s = defaultSettings();
    for (let i = 0; i < MAX_EARLIER_TITLE_MARKS + 3; i++) s = setTitleMarks(s, {...DEFAULT_TITLE_MARKS, labels: {show: true, text: `#${i}`}});
    expect(s.earlierTitleMarks).toHaveLength(MAX_EARLIER_TITLE_MARKS);
    // The oldest set, which the titles of the last pass carry, is never the one dropped (#779).
    expect(s.earlierTitleMarks![MAX_EARLIER_TITLE_MARKS - 1]).toEqual(DEFAULT_TITLE_MARKS);
    const [newest, ...older] = s.earlierTitleMarks!;
    expect(forgetEarlierTitleMarks(s, older).earlierTitleMarks).toEqual([newest]);
    expect(forgetEarlierTitleMarks(s, s.earlierTitleMarks!).earlierTitleMarks).toBeUndefined();
  });

  test('a set that cannot be read back is refused, saved or stored', () => {
    const same: TitleMarks = {...DEFAULT_TITLE_MARKS, comments: {...DEFAULT_TITLE_MARKS.comments, text: '🔁'}};
    expect(() => setTitleMarks(defaultSettings(), same)).toThrow('cannot be read back');
    const stored = JSON.parse(serializeSettings(defaultSettings()));
    expect(() => parseSettings(JSON.stringify({...stored, titleMarks: same}))).toThrow('titleMarks');
    expect(() => parseSettings(JSON.stringify({...stored, titleMarks: {...plus, time: {show: true, format: 'noon'}}}))).toThrow('titleMarks');
    expect(() => parseSettings(JSON.stringify({...stored, earlierTitleMarks: [plus, 'x']}))).toThrow('earlierTitleMarks');
  });
});

describe('To-Do intervals (#764)', () => {
  test('absent reads the owner\'s defaults: 5 minutes, 20 seconds', () => {
    expect(todoIntervalsOf(defaultSettings())).toEqual({backgroundMinutes: 5, openSeconds: 20});
    expect(DEFAULT_TODO_INTERVALS).toEqual({backgroundMinutes: 5, openSeconds: 20});
  });

  test('both edges are allowed and survive a save', () => {
    for (const edge of [{backgroundMinutes: 2, openSeconds: 10}, {backgroundMinutes: 60, openSeconds: 120}]) {
      const s = setTodoIntervals(defaultSettings(), edge);
      expect(todoIntervalsOf(parseSettings(serializeSettings(s)))).toEqual(edge);
    }
  });

  test('one past each edge is refused with its reason, never clamped', () => {
    expect(() => setTodoIntervals(defaultSettings(), {backgroundMinutes: 1, openSeconds: 20})).toThrow(/backgroundMinutes must be a whole number from 2 to 60/);
    expect(() => setTodoIntervals(defaultSettings(), {backgroundMinutes: 61, openSeconds: 20})).toThrow(RangeError);
    expect(() => setTodoIntervals(defaultSettings(), {backgroundMinutes: 5, openSeconds: 9})).toThrow(/openSeconds must be a whole number from 10 to 120/);
    expect(() => setTodoIntervals(defaultSettings(), {backgroundMinutes: 5, openSeconds: 121})).toThrow(RangeError);
    expect(() => setTodoIntervals(defaultSettings(), {backgroundMinutes: 5, openSeconds: 12.5})).toThrow(RangeError);
  });

  test('a stored value out of range or of the wrong type fails the load, never falls back to the defaults', () => {
    const stored = (todoIntervals: unknown) => JSON.stringify({...defaultSettings(), todoIntervals});
    expect(() => parseSettings(stored({backgroundMinutes: 1, openSeconds: 20}))).toThrow(/from 2 to 60/);
    expect(() => parseSettings(stored({backgroundMinutes: '5', openSeconds: 20}))).toThrow(/todoIntervals/);
    expect(() => parseSettings(stored(null))).toThrow(/todoIntervals/);
  });

  test('every step Settings offers is allowed and the defaults are steps; Restore Defaults stores none', () => {
    for (const key of ['backgroundMinutes', 'openSeconds'] as const) {
      expect(TODO_INTERVAL_STEPS[key]).toContain(DEFAULT_TODO_INTERVALS[key]);
      for (const step of TODO_INTERVAL_STEPS[key]) {
        expect(todoIntervalProblems({...DEFAULT_TODO_INTERVALS, [key]: step})).toEqual([]);
      }
    }
    const restored = restoreTodoIntervals(setTodoIntervals(defaultSettings(), {backgroundMinutes: 30, openSeconds: 10}));
    expect('todoIntervals' in restored).toBe(false);
    expect(restored).toEqual(defaultSettings());
  });
});

test('Digest\'s one provider is Telegram, and a file from before it existed keeps Digest as it was (#42)', () => {
  expect(MODULE_PROVIDERS.digest).toEqual(['telegram']);
  expect(setModule(defaultSettings(), 'digest', true).providers.telegram).toBe(true);
  const old = (digest: boolean) => parseSettings(JSON.stringify({schema: 1, modules: {digest}, providers: {todoist: false}}));
  expect(old(true).modules.digest).toBe(true);
  expect(old(true).providers.telegram).toBe(true);
  expect(old(false).providers.telegram).toBe(false);
  // Once the key is there, the two are read as for To-Do: both on, or off.
  const file = parseSettings(JSON.stringify({schema: 1, modules: {digest: true}, providers: {telegram: false}}));
  expect(file.modules.digest).toBe(false);
});
