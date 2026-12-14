import {
  listPath,
  restoreLinks,
  shortenLinks,
  noteLine,
  withNoteLine,
  withoutNoteLine,
  DEFAULT_TITLE_MARKS,
  TABLET_TITLE_MAX,
  PARENT_LENGTH_CHOICES,
  TITLE_MARK_GRIDS,
  FORMER_DEFAULT_TITLE_MARKS,
  UNTITLED,
  createTodoistProvider,
  cutText,
  fromTodoist,
  parentLabel,
  readTabletTitle,
  sameName,
  serviceName,
  syncTasks,
  tabletTitle,
  titleMarksProblems,
  toTodoistBody,
  updateBody,
} from '../src';
import {defaultSettings, setTitleMarks, titleMarksOf} from '../src/settings';
import type {DeviceTask, DeviceTaskStore, RemoteTask, TaskContent, TaskProvider, TitleMarks} from '../src';

const parts = {name: 'Pagar com milhas', priority: 1};

describe('the tablet title (#680)', () => {
  test("shows the owner's example", () => {
    expect(tabletTitle({name: 'Pagar com milhas', priority: 4, parent: 'Comprar passagem', recurring: true, comments: 1, attachments: 2}))
      .toBe('!!! Comprar passagem ❯ Pagar com milhas 🔁 🗨1 📎2');
  });

  test('priority: P1 to P3 as 3 to 1 marks, P4 as nothing', () => {
    expect([4, 3, 2, 1].map(priority => tabletTitle({...parts, priority}))).toEqual([
      '!!! Pagar com milhas',
      '!! Pagar com milhas',
      '! Pagar com milhas',
      'Pagar com milhas',
    ]);
  });

  test('parent: whole words until 8 characters, never past 16', () => {
    expect(parentLabel('Comprar passagem aérea')).toBe('Comprar passagem');
    expect(parentLabel('Organizar a casa')).toBe('Organizar');
    expect(parentLabel('Ir ao mercado amanhã')).toBe('Ir ao mercado');
    expect(parentLabel('Desenvolvimentalmente')).toBe('Desenvolvimenta…');
    expect(parentLabel('Pé Desenvolvimentalmente')).toBe('Pé Desenvolvime…');
    expect(Array.from(parentLabel('Desenvolvimentalmente'))).toHaveLength(16);
  });

  test('a long title is cut in its name, within 199 units, marks kept and no character split', () => {
    const title = tabletTitle({name: `${'a'.repeat(190)}😀😀😀`, priority: 4, recurring: true});
    expect(title.length).toBeLessThanOrEqual(TABLET_TITLE_MAX);
    expect(title.startsWith('!!! ')).toBe(true);
    expect(title.endsWith('… 🔁')).toBe(true);
    expect(cutText('ab😀', 3)).toBe('ab…');
    expect(cutText('abc', 3)).toBe('abc');
  });
});

describe('reading a tablet title back (#680)', () => {
  test('text after the last separator is the name', () => {
    expect(readTabletTitle('!!! Comprar passagem ❯ Pagar com milhas 🔁 💬1 📎2', true)).toEqual({priority: 4, name: 'Pagar com milhas'});
  });

  test('only a group of 1 to 3 marks and a space at the very start is a priority', () => {
    expect(readTabletTitle('!Atenção', false)).toEqual({priority: 1, name: '!Atenção'});
    expect(readTabletTitle('!!!! x', false)).toEqual({priority: 1, name: '!!!! x'});
    expect(readTabletTitle('! Atenção', false)).toEqual({priority: 2, name: 'Atenção'});
    expect(readTabletTitle('Ligar já !', false)).toEqual({priority: 1, name: 'Ligar já !'});
  });

  test('a removed parent or mark is ignored', () => {
    expect(readTabletTitle('Pagar com milhas', true).name).toBe('Pagar com milhas');
    expect(readTabletTitle('Pagar com milhas 💬', false).name).toBe('Pagar com milhas 💬');
    expect(readTabletTitle('Pagar 💬3 com milhas', false).name).toBe('Pagar 💬3 com milhas');
  });

  test('a cut name, the start of the service name, is the same name', () => {
    expect(sameName('Pagar com…', 'Pagar com milhas')).toBe(true);
    expect(sameName('Pagar com', 'Pagar com milhas')).toBe(true);
    expect(sameName('Pagar sem', 'Pagar com milhas')).toBe(false);
    expect(sameName('', 'Pagar')).toBe(false);
  });

  test('an empty name goes as (untitled); past 500 the rest goes to the description', () => {
    expect(serviceName('', 500)).toEqual({name: UNTITLED, overflow: ''});
    const long = serviceName(`${'a'.repeat(499)}😀b`, 500);
    expect(long.name).toBe('a'.repeat(499));
    expect(long.overflow).toBe('😀b');
  });
});

describe('Todoist bodies with the marks stripped (#680)', () => {
  const raw = {id: '7', content: 'Pagar com milhas', description: '', checked: false, due: null, priority: 1, parent_id: 'p'};
  const c = (title: string): TaskContent => ({title, detail: '', due: null, completed: false});

  test('a new tablet task is a plain task, its priority read', () => {
    expect(toTodoistBody(c('!! Ligar 🔁'))).toEqual({content: 'Ligar', description: '', priority: 3, due: null});
    expect(toTodoistBody(c(''))).toMatchObject({content: UNTITLED});
  });

  test('marks, parent and a cut name send nothing; a new name or priority is sent', () => {
    expect(updateBody(raw, c('Outro ❯ Pagar com… 🔁'))).toEqual({});
    expect(updateBody(raw, c('!!! Comprar ❯ Pagar no cartão'))).toEqual({content: 'Pagar no cartão', priority: 4});
    expect(updateBody({...raw, priority: 4}, c('Comprar ❯ Pagar com milhas'))).toEqual({priority: 1});
    expect(updateBody(raw, c('Comprar ❯ '))).toEqual({content: UNTITLED});
  });

  test('the provider names a subtask by its parent, listed or read alone', async () => {
    const tasks = [
      {id: 'p', content: 'Comprar passagem', priority: 1},
      {id: '7', content: 'Pagar com milhas', priority: 4, parent_id: 'p', due: {date: '2026-12-01', is_recurring: true}},
    ];
    const provider = createTodoistProvider({
      token: 't',
      fetch: async url => {
        const body = url.endsWith('/projects') ? {results: []} : url.endsWith('/tasks') ? {results: tasks} : tasks.find(t => url.endsWith(`/tasks/${t.id}`));
        return {ok: true, status: 200, json: async () => body, text: async () => ''};
      },
    });
    expect((await provider.list()).map(t => t.title)).toEqual(['Comprar passagem', '!!! Comprar passagem ❯ Pagar com milhas 🔁']);
    expect((await provider.get('7'))?.title).toBe('!!! Comprar passagem ❯ Pagar com milhas 🔁');
    expect(fromTodoist({id: '8', content: 'x'}).title).toBe('x');
  });
});

test('a mark the tablet removed comes back on the same pass, and nothing is sent for it (#680)', async () => {
  const shown = '!!! Pagar com milhas 🔁';
  const remote: RemoteTask = {remoteId: 'r', title: shown, detail: '', due: null, completed: false, modified: 1};
  let device: DeviceTask = {localId: 'l', title: 'Pagar com milhas', detail: '', due: null, completed: false, modified: 5, deleted: false};
  const sent: TaskContent[] = [];
  const provider: TaskProvider = {
    list: async () => [remote],
    get: async () => remote,
    create: async () => remote,
    update: async (_id, c) => {
      sent.push(c);
      return remote; // the service kept its marks: the name was the same
    },
    remove: async () => undefined,
  };
  const store: DeviceTaskStore = {
    list: async () => [device],
    create: async () => device,
    update: async (_id, c) => (device = {...device, ...c}),
    remove: async () => undefined,
  };
  const link = {remoteId: 'r', localId: 'l', fingerprint: JSON.stringify([shown, '', null, false])};
  const result = await syncTasks(provider, store, [link]);
  expect(sent).toHaveLength(1);
  expect(device.title).toBe(shown);
  expect(result.links[0].fingerprint).toBe(JSON.stringify([shown, '', null, false]));
});

describe('configured title marks (#681)', () => {
  const custom: TitleMarks = {
    ...DEFAULT_TITLE_MARKS,
    priority: {p1: {show: true, text: '★★'}, p2: {show: true, text: '★'}, p3: {show: false, text: '!'}},
    repeat: {show: true, text: '↻↻'},
    comments: {show: true, text: '✎', count: false},
    attachments: {show: true, text: '⧉', count: true},
    parent: {show: true, separator: '»', min: 4, max: 6, cut: '~'},
    time: {show: true, format: '12h'},
    labels: {show: true, text: '@'},
  };

  test('custom multi-character marks, separator, parent length and cut, time and labels', () => {
    const title = tabletTitle(
      {name: 'Pagar com milhas', priority: 4, parent: 'Comprar passagem', recurring: true, comments: 2, attachments: 3, time: '15:05', labels: ['casa', 'viagem']},
      custom,
    );
    expect(title).toBe('★★ Compr~ » Pagar com milhas ↻↻ ✎ ⧉3 3:05 PM @casa @viagem');
    expect(readTabletTitle(title, true, custom, [], {time: true, labels: true})).toEqual({priority: 4, name: 'Pagar com milhas'});
  });

  test('P3 switched off shows nothing; a hidden parent shows no separator', () => {
    const plain = {...custom, parent: {...custom.parent, show: false}};
    expect(tabletTitle({name: 'Ler', priority: 2, parent: 'Casa'}, plain)).toBe('Ler');
  });

  test('a 24-hour time shows as it is; time and labels are display only', () => {
    const marks = {...DEFAULT_TITLE_MARKS, time: {show: true, format: '24h' as const}, labels: {show: true, text: '#'}};
    const title = tabletTitle({name: 'Ler', priority: 1, time: '09:30', labels: ['casa']}, marks);
    expect(title).toBe('Ler 09:30 #casa');
    expect(readTabletTitle(title, false, marks, [], {time: true, labels: true}).name).toBe('Ler');
  });

  test('a trailing time or #word is text unless the task has a time or labels', () => {
    const marks = {...DEFAULT_TITLE_MARKS, time: {show: true, format: '24h' as const}, labels: {show: true, text: '#'}};
    expect(readTabletTitle('Call at 9:30', false, marks).name).toBe('Call at 9:30');
    expect(readTabletTitle('Fix issue #12', false, marks).name).toBe('Fix issue #12');
    expect(toTodoistBody({title: 'Fix issue #12', detail: '', due: null, completed: false}, {marks}).content).toBe('Fix issue #12');
    const before = {id: '1', content: 'Call', due: {date: '2026-12-01T09:30:00'}, labels: ['casa']};
    expect(updateBody(before, {title: 'Call 09:30 #casa', detail: '', due: null, completed: false}, {marks}).content).toBeUndefined();
  });

  test('a name cut with a custom cut mark stays the whole service name', () => {
    const marks = {...DEFAULT_TITLE_MARKS, parent: {...DEFAULT_TITLE_MARKS.parent, cut: '~'}};
    const content = 'palavra '.repeat(40).trim();
    const title = tabletTitle({name: content, priority: 1}, marks);
    expect(title.endsWith('~')).toBe(true);
    expect(updateBody({id: '1', content}, {title, detail: '', due: null, completed: false}, {marks})).toEqual({});
  });

  test('typing !, !! or !!! always sets P3, P2 or P1, whatever the marks; a configured mark sets it too', () => {
    expect(readTabletTitle('!!! Ler', false, custom).priority).toBe(4);
    expect(readTabletTitle('! Ler', false, custom).priority).toBe(2);
    expect(readTabletTitle('★ Ler', false, custom)).toEqual({priority: 3, name: 'Ler'});
    expect(readTabletTitle('★★ Ler', false, custom)).toEqual({priority: 4, name: 'Ler'});
    expect(readTabletTitle('★Ler', false, custom)).toEqual({priority: 1, name: '★Ler'});
  });

  test('a title written with the earlier marks is read whole, then shown again with the new ones', () => {
    const old = tabletTitle({name: 'Pagar com milhas', priority: 3, parent: 'Comprar passagem', recurring: true, comments: 1}, DEFAULT_TITLE_MARKS);
    expect(readTabletTitle(old, true, custom, [DEFAULT_TITLE_MARKS])).toEqual({priority: 3, name: 'Pagar com milhas'});
    const before = {id: '1', content: 'Pagar com milhas', priority: 3, parent_id: '9', due: {date: '2026-12-01', is_recurring: true}, note_count: 1};
    expect(updateBody(before, {title: old, detail: '', due: null, completed: false}, {marks: custom, earlier: [DEFAULT_TITLE_MARKS]})).toEqual({});
    expect(fromTodoist(before, 'Comprar passagem', {comments: 1, attachments: 0}, {marks: custom}).title).toBe('★ Compr~ » Pagar com milhas ↻↻ ✎');
  });

  test('each validation refusal names its field or its two fields', () => {
    expect(titleMarksProblems(DEFAULT_TITLE_MARKS)).toEqual([]);
    const at = (marks: TitleMarks) => titleMarksProblems(marks);
    expect(at({...DEFAULT_TITLE_MARKS, repeat: {show: true, text: ' '}})).toEqual([{problem: 'empty', fields: ['repeat']}]);
    expect(at({...DEFAULT_TITLE_MARKS, repeat: {show: false, text: ''}})).toEqual([]);
    expect(at({...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '📎'}})).toEqual([{problem: 'same', fields: ['repeat', 'attachments']}]);
    expect(at({...DEFAULT_TITLE_MARKS, repeat: {show: true, text: '🗨🗨'}})).toEqual([{problem: 'contains', fields: ['repeat', 'comments']}]);
    expect(at({...DEFAULT_TITLE_MARKS, parent: {...DEFAULT_TITLE_MARKS.parent, separator: '🔁'}})).toEqual([{problem: 'separator', fields: ['separator', 'repeat']}]);
    expect(at({...DEFAULT_TITLE_MARKS, parent: {...DEFAULT_TITLE_MARKS.parent, min: 9, max: 8}})).toEqual([{problem: 'length', fields: ['parentLength']}]);
    const p1Bang = {...DEFAULT_TITLE_MARKS, priority: {...DEFAULT_TITLE_MARKS.priority, p1: {show: true, text: '!'}, p3: {show: true, text: '★'}}};
    expect(at(p1Bang)).toContainEqual({problem: 'reserved', fields: ['p1', 'p3']});
  });

  test("each mark's grid is the owner's set of 2026-12-10, its default in it, each symbol once (#779)", () => {
    const {priority, repeat, comments, attachments, labels, parent} = DEFAULT_TITLE_MARKS;
    expect(TITLE_MARK_GRIDS.p1).toEqual(['!!!', '!!', '!', '‼', '❗', '①', '❶', '★', '☆', '⚑', '🚩', '🔥']);
    expect(TITLE_MARK_GRIDS.p2).toEqual(['!!!', '!!', '!', '‼', '❗', '②', '❷', '★', '☆', '⚑', '🚩', '🔥']);
    expect(TITLE_MARK_GRIDS.p3).toEqual(['!!!', '!!', '!', '‼', '❗', '③', '❸', '★', '☆', '⚑', '🚩', '🔥']);
    expect(TITLE_MARK_GRIDS.repeat).toEqual(['🔁', '↻', '↺', '🔄']);
    expect(TITLE_MARK_GRIDS.comments).toEqual(['🗨', '✎', '✍', '❝']);
    expect(TITLE_MARK_GRIDS.attachments).toEqual(['📎', '+', '⧉', '📁']);
    expect(TITLE_MARK_GRIDS.labels).toEqual(['#', '🏷', '§', '⌗']);
    expect(TITLE_MARK_GRIDS.separator).toEqual(['❯', '»', '▶', '➜']);
    expect(TITLE_MARK_GRIDS.cut).toEqual(['…', '⋯']);
    // The default is first, except priority, whose three grids keep one order.
    const firsts = [repeat.text, comments.text, attachments.text, labels.text, parent.separator, parent.cut];
    expect([TITLE_MARK_GRIDS.repeat, TITLE_MARK_GRIDS.comments, TITLE_MARK_GRIDS.attachments, TITLE_MARK_GRIDS.labels, TITLE_MARK_GRIDS.separator, TITLE_MARK_GRIDS.cut].map(grid => grid[0])).toEqual(firsts);
    for (const key of ['p1', 'p2', 'p3'] as const) expect(TITLE_MARK_GRIDS[key]).toContain(priority[key].text);
    for (const grid of Object.values(TITLE_MARK_GRIDS)) expect(new Set(grid).size).toBe(grid.length);
    expect(Object.values(TITLE_MARK_GRIDS).flat()).not.toEqual(expect.arrayContaining(['❕']));
    expect(TITLE_MARK_GRIDS.cut).not.toEqual(expect.arrayContaining(['~']));
    expect(titleMarksProblems(DEFAULT_TITLE_MARKS)).toEqual([]);
  });

  test('two priority levels never hold the same symbol, and Restore Defaults stays valid (#779)', () => {
    const both = (p1: string, p2: string): TitleMarks => ({...DEFAULT_TITLE_MARKS, priority: {...DEFAULT_TITLE_MARKS.priority, p1: {show: true, text: p1}, p2: {show: true, text: p2}}});
    for (const symbol of ['★', '🔥', '‼', '❗']) expect(titleMarksProblems(both(symbol, symbol))).toContainEqual({problem: 'same', fields: ['p1', 'p2']});
    expect(titleMarksProblems(both('①', '②'))).toEqual([]);
    // Every symbol of P2's grid that P1 holds now is refused for P2.
    for (const symbol of TITLE_MARK_GRIDS.p2.filter(text => !text.startsWith('!'))) {
      expect(titleMarksProblems(both(symbol, symbol)).length).toBeGreaterThan(0);
    }
  });

  test('a title written before a mark changed reaches Todoist with no mark, current or earlier (#779)', () => {
    const before = {id: '1', content: 'Pagar com milhas', priority: 4, parent_id: '9', due: {date: '2026-12-01', is_recurring: true}, note_count: 1};
    const task = (title: string) => ({title, detail: '', due: null, completed: false});
    // The person chooses ✎ for comments, then ★ for P1: the tablet still shows the titles of the default.
    let s = setTitleMarks(defaultSettings(), {...DEFAULT_TITLE_MARKS, comments: {...DEFAULT_TITLE_MARKS.comments, text: '✎'}});
    s = setTitleMarks(s, {...titleMarksOf(s), priority: {...DEFAULT_TITLE_MARKS.priority, p1: {show: true, text: '★'}}});
    const titles = {marks: titleMarksOf(s), earlier: s.earlierTitleMarks};
    const parts = {name: 'Pagar com milhas', priority: 4, parent: 'Comprar passagem', recurring: true, comments: 1};
    const old = tabletTitle(parts, DEFAULT_TITLE_MARKS);
    const middle = tabletTitle(parts, s.earlierTitleMarks![0]);
    for (const title of [old, middle, tabletTitle(parts, titles.marks)]) {
      expect(readTabletTitle(title, true, titles.marks, titles.earlier)).toEqual({priority: 4, name: 'Pagar com milhas'});
      expect(updateBody(before, task(title), titles)).toEqual({});
      // The person renames the task on the tablet: the new name goes, never a mark.
      expect(updateBody(before, task(title.replace('Pagar com milhas', 'Pagar em dinheiro')), titles)).toEqual({content: 'Pagar em dinheiro'});
    }
    // A title of the former default, 💬, from before any choice was saved, after a pass forgot the earlier sets.
    const former = tabletTitle(parts, FORMER_DEFAULT_TITLE_MARKS[0]);
    expect(former).toContain('💬1');
    expect(updateBody(before, task(former.replace('Pagar com milhas', 'Pagar em dinheiro')), {marks: titles.marks})).toEqual({content: 'Pagar em dinheiro'});
    expect(toTodoistBody(task(former), {marks: titles.marks}).content).toBe('Comprar passagem ❯ Pagar com milhas');
  });

  test('the parent lengths offered hold the default, 8 to 16, each in order (#779)', () => {
    expect(PARENT_LENGTH_CHOICES).toContainEqual({min: 8, max: 16});
    for (const {min, max} of PARENT_LENGTH_CHOICES) {
      expect(titleMarksProblems({...DEFAULT_TITLE_MARKS, parent: {...DEFAULT_TITLE_MARKS.parent, min, max}})).toEqual([]);
    }
  });
});

describe('the note link line (#680)', () => {
  const link = {note: 'Week 49', page: 3};

  test('is the last detail line, added once, and goes with the link', () => {
    expect(noteLine(link)).toBe('Linked to Supernote › Week 49 › Page 3');
    expect(withNoteLine('', link)).toBe('Linked to Supernote › Week 49 › Page 3');
    expect(withNoteLine('Ask first', link)).toBe('Ask first\nLinked to Supernote › Week 49 › Page 3');
    expect(withNoteLine(withNoteLine('Ask first', link), link)).toBe('Ask first\nLinked to Supernote › Week 49 › Page 3');
    expect(withNoteLine('Ask first\nLinked to Supernote › Week 49 › Page 3', null)).toBe('Ask first');
    expect(withNoteLine('Linked to Supernote › Week 49 › Page 3', {note: 'Week 50', page: 1})).toBe('Linked to Supernote › Week 50 › Page 1');
  });

  test('drops a link line wherever it stands, so text added below it never doubles it (#680)', () => {
    expect(withoutNoteLine('Linked to Supernote › A › Page 1\nmore')).toBe('more');
    expect(withNoteLine('own\nLinked to Supernote › A › Page 1\nmore', {note: 'A', page: 1})).toBe('own\nmore\nLinked to Supernote › A › Page 1');
    expect(withoutNoteLine('Ask first')).toBe('Ask first');
  });
});

describe('links in a name (#856)', () => {
  const shown = (name: string) => tabletTitle({name, priority: 1});

  test.each([
    ['[Buy the ticket](https://www.example.com/offers/long/path)', 'Buy the ticket (example.com)'],
    ['https://www.example.com/offers/long/path', 'example.com'],
    ['Read [a](https://one.example/x) then https://two.example/y.', 'Read a (one.example) then two.example.'],
    ['[](https://example.com/x)', 'example.com'],
    ['[https://example.com/x](https://example.com/x)', 'example.com'],
    ['http://user@example.com:8080/a?b#c', 'example.com'],
    ['(see https://example.com/a_(b))', '(see example.com)'],
    ['[Página](https://bücher.example/ä)', 'Página (bücher.example)'],
  ])('%s shows as %s', (name, title) => {
    expect(shown(name)).toBe(title);
  });

  test('the 199 cut comes after the links are shortened', () => {
    const name = `${'a'.repeat(150)} [b](https://example.com/${'c'.repeat(200)})`;
    expect(shown(name)).toBe(`${'a'.repeat(150)} b (example.com)`);
  });

  test('a parent and a list name show their links the same way', () => {
    expect(tabletTitle({name: 'Pay', priority: 1, parent: '[Trip](https://example.com)'})).toBe('Trip (example.c… ❯ Pay');
    expect(listPath('[Home](https://example.com/h)', 'https://work.example')).toBe('work.example ❯ Home (example.com)');
  });

  test.each([
    ['Buy two tickets (example.com)', '[Buy two tickets](https://example.com/a)'],
    ['Buy the ticket (example.com) today', '[Buy the ticket](https://example.com/a) today'],
    ['Buy the ticket now', '[Buy the ticket](https://example.com/a) now'],
    ['Other words', 'Other words [Buy the ticket](https://example.com/a)'],
  ])('an edit to «%s» keeps the link', (edited, content) => {
    expect(restoreLinks(edited, '[Buy the ticket](https://example.com/a)')).toBe(content);
  });

  test('a lost link whose words are in an earlier link\'s address is put back at its own words (#864)', () => {
    const original = '[a](https://x.com/api) [api](https://y.com)';
    expect(shortenLinks(original)).toBe('a (x.com) api (y.com)');
    expect(restoreLinks('a (x.com) api', original)).toBe(original);
  });

  test('a lost link with the same words as an earlier link is put back at its own words (#864)', () => {
    const original = '[go](https://a.com) and [go](https://b.com)';
    expect(restoreLinks('go (a.com) and go', original)).toBe(original);
  });

  test('a lost link never wraps the same words inside a later link (#864)', () => {
    const original = '[docs](https://a.com) [api docs](https://x.com)';
    expect(shortenLinks(original)).toBe('docs (a.com) api docs (x.com)');
    expect(restoreLinks('api docs (x.com)', original)).toBe('[api docs](https://x.com) [docs](https://a.com)');
  });

  test('a bare address stays whole around edited words', () => {
    expect(restoreLinks('Now read example.com', 'Read https://example.com/a/b')).toBe('Now read https://example.com/a/b');
  });
});
