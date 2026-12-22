/**
 * Settings in two panes (#668): the section list on the left and the open section on the right on a
 * wide window, a list that opens each section as a page with a ‹ on a narrow one, the last section
 * remembered, the Back key going back before it closes, and every row within the size rules.
 */
import React from 'react';
import renderer, {act, ReactTestInstance, ReactTestRenderer} from 'react-test-renderer';
import {BackHandler, Dimensions, Text} from 'react-native';
import {BANNER_ID, forgetOpenSections, GROWS_ID, ListRow, MIN_SPLIT_WIDTH, shared, SECTIONS_PANE_ID, SplitSettings, type SettingsSection} from '../src';
import {BACK_LABEL} from '../src/controlsCopy';
import {CLOSE_TEXT} from '../src/problem';
import {screenBreaks} from '../src/screenBreaks';

const SECTIONS: SettingsSection[] = [
  {key: 'first', label: 'First sample', icon: 'todo', content: <Text style={shared.text}>First body</Text>},
  {key: 'second', label: 'Second sample', icon: 'calendar', content: <Text style={shared.text}>Second body</Text>},
  {key: 'third', label: 'Third sample', icon: 'digest', content: <Text style={shared.text}>Third body</Text>},
];

/** The Manta's window, in layout units, and the Nomad's (renders/html.ts). */
const MANTA = {width: 1024, height: 1365.3};
const NOMAD = {width: 748.8, height: 998.4};

function windowOf(size: {width: number; height: number}) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({...size, scale: 1.875, fontScale: 1});
}

function mount(onClose = jest.fn()): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(<SplitSettings title="Sample Tool" sections={SECTIONS} onClose={onClose} />);
  });
  return tree;
}

const texts = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(node => (node.type as unknown) === 'Text')
    .map(node => node.props.children)
    .filter(child => typeof child === 'string');
const pressable = (tree: ReactTestRenderer, label: string): ReactTestInstance =>
  tree.root.find(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function');
const press = (tree: ReactTestRenderer, label: string) => act(() => pressable(tree, label).props.onPress());
const sectionsPane = (tree: ReactTestRenderer) =>
  tree.root.findAll(node => node.props.nativeID === SECTIONS_PANE_ID && typeof node.type === 'string');

let backPress: (() => boolean | null | undefined) | undefined;

beforeEach(() => {
  forgetOpenSections();
  backPress = undefined;
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backPress = handler;
    return {remove: () => {}};
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('SplitSettings on a wide window (#668)', () => {
  beforeEach(() => windowOf(MANTA));

  it('shows the sections on the left and the first one open on the right', () => {
    const tree = mount();
    expect(sectionsPane(tree)).toHaveLength(1);
    const shown = texts(tree);
    expect(shown).toEqual(expect.arrayContaining(['Ink Tools', 'First sample', 'Second sample', 'Third sample', 'First body']));
    expect(shown).not.toContain('Second body');
    expect(pressable(tree, 'First sample').props.accessibilityState).toEqual({selected: true});
  });

  it('opens the pressed section on the right and marks it in the list', () => {
    const tree = mount();
    press(tree, 'Second sample');
    expect(texts(tree)).toContain('Second body');
    expect(texts(tree)).not.toContain('First body');
    expect(pressable(tree, 'Second sample').props.accessibilityState).toEqual({selected: true});
  });

  it('opens the last section again on the next open', () => {
    press(mount(), 'Third sample');
    expect(texts(mount())).toContain('Third body');
  });

  it('closes on the Back key', () => {
    const onClose = jest.fn();
    mount(onClose);
    act(() => {
      backPress?.();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps every text and button within the size rules', () => {
    expect(screenBreaks(mount().root)).toEqual([]);
  });

  it('never counts the list of sections and the open section as one row of buttons (#705)', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map(key => ({key, label: `Sample ${key}`, icon: 'general' as const, content: <Text style={shared.text}>Body</Text>}));
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SplitSettings title="Sample Tool" sections={many} onClose={jest.fn()} />);
    });
    expect(screenBreaks(tree.root)).toEqual([]);
  });

  it('splits from the Manta portrait width up, and lists on the Nomad', () => {
    expect(MIN_SPLIT_WIDTH).toBeLessThanOrEqual(MANTA.width);
    expect(MIN_SPLIT_WIDTH).toBeGreaterThan(NOMAD.width);
  });
});

describe('SplitSettings on a narrow window (#668)', () => {
  beforeEach(() => windowOf(NOMAD));

  it('lists the sections, no section open, under the plugin title', () => {
    const tree = mount();
    expect(sectionsPane(tree)).toHaveLength(0);
    const shown = texts(tree);
    expect(shown).toEqual(expect.arrayContaining(['Ink Tools', 'First sample', 'Second sample', 'Third sample']));
    expect(shown).not.toContain('First body');
  });

  it('opens a section as its own page with a back control, and goes back to the list', () => {
    const tree = mount();
    press(tree, 'Second sample');
    expect(texts(tree)).toEqual(expect.arrayContaining(['Second sample', 'Second body']));
    expect(texts(tree)).not.toContain('First sample');
    press(tree, BACK_LABEL);
    expect(texts(tree)).toContain('First sample');
    expect(texts(tree)).not.toContain('Second body');
  });

  it('goes back to the list on the Back key from a section, and closes from the list', () => {
    const onClose = jest.fn();
    const tree = mount(onClose);
    press(tree, 'Second sample');
    act(() => {
      backPress?.();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(texts(tree)).toContain('First sample');
    act(() => {
      backPress?.();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the × on a section page', () => {
    const onClose = jest.fn();
    const tree = mount(onClose);
    press(tree, 'Third sample');
    press(tree, CLOSE_TEXT);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps every text and button within the size rules, on the list and on a page', () => {
    const tree = mount();
    expect(screenBreaks(tree.root)).toEqual([]);
    press(tree, 'First sample');
    expect(screenBreaks(tree.root)).toEqual([]);
  });
});

describe('SplitSettings with a banner (#768)', () => {
  it.each([
    ['two panes', MANTA, undefined],
    ['the list', NOMAD, undefined],
    ['a section page', NOMAD, 'Second sample'],
  ])('shows the banner once, under the title bar, on %s, and no banner when none is given', (_layout, size, open) => {
    windowOf(size);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SplitSettings title="Sample Tool" sections={SECTIONS} onClose={jest.fn()} banner="Sample mode is on." />);
    });
    if (open) {
      press(tree, open);
    }
    const banners = tree.root.findAll(node => node.props.nativeID === BANNER_ID && typeof node.type === 'string');
    expect(banners).toHaveLength(1);
    expect(texts(tree)).toContain('Sample mode is on.');
    act(() => {
      tree.update(<SplitSettings title="Sample Tool" sections={SECTIONS} onClose={jest.fn()} />);
    });
    expect(tree.root.findAll(node => node.props.nativeID === BANNER_ID)).toHaveLength(0);
  });
});

describe('SplitSettings with a bar action and no footer (#705, #774)', () => {
  function mountWith(onAction: () => void): ReactTestRenderer {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <SplitSettings
          title="Sample Tool"
          sections={SECTIONS}
          onClose={jest.fn()}
          action={{label: 'Sample action', onPress: onAction}}
        />,
      );
    });
    return tree;
  }

  it.each([
    ['two panes', MANTA, undefined],
    ['the list', NOMAD, undefined],
    ['a section page', NOMAD, 'Second sample'],
  ])('shows the action on %s, and nothing under the panes', (_layout, size, open) => {
    windowOf(size);
    const onAction = jest.fn();
    const tree = mountWith(onAction);
    if (open) {
      press(tree, open);
    }
    expect(texts(tree)).toEqual(expect.arrayContaining(['Sample action']));
    press(tree, 'Sample action');
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('has no footer: a module says its state in its own row (#774)', () => {
    windowOf(MANTA);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        // @ts-expect-error SplitSettings has no footer prop any more (#774): typing one fails the type check.
        <SplitSettings title="Sample Tool" sections={SECTIONS} onClose={jest.fn()} footer={<Text style={shared.text}>Sample footer</Text>} />,
      );
    });
    expect(texts(tree)).not.toContain('Sample footer');
  });

  it.each([
    ['two panes', MANTA],
    ['a section page', NOMAD],
  ])("shows a section's fixed rows above its pages on %s", (_layout, size) => {
    windowOf(size);
    let tree!: ReactTestRenderer;
    const fixed = [{...SECTIONS[0], fixed: <Text style={shared.text}>Sample fixed</Text>}, SECTIONS[1]];
    act(() => {
      tree = renderer.create(<SplitSettings title="Sample Tool" sections={fixed} onClose={jest.fn()} />);
    });
    if (size === NOMAD) {
      press(tree, 'First sample');
    }
    expect(texts(tree)).toEqual(expect.arrayContaining(['Sample fixed', 'First body']));
    press(tree, size === NOMAD ? BACK_LABEL : 'Second sample');
    expect(texts(tree)).not.toContain('Sample fixed');
  });

  it('shows the first section when the open one leaves the list', () => {
    windowOf(MANTA);
    const tree = mount();
    press(tree, 'Third sample');
    act(() => {
      tree.update(<SplitSettings title="Sample Tool" sections={SECTIONS.slice(0, 2)} onClose={jest.fn()} />);
    });
    expect(texts(tree)).toContain('First body');
  });
});

describe('SplitSettings sections that grow (#715)', () => {
  beforeEach(() => windowOf(MANTA));
  afterEach(() => jest.restoreAllMocks());

  it('marks only an open section that grows, so the renders let it page', () => {
    const grown = (key: string) => SECTIONS.map(section => ({...section, grows: section.key === key}));
    const marks = (sections: SettingsSection[]) => {
      let tree!: ReactTestRenderer;
      act(() => {
        tree = renderer.create(<SplitSettings title="Sample Tool" sections={sections} onClose={jest.fn()} />);
      });
      return tree.root.findAll(node => node.props.nativeID === GROWS_ID).length > 0;
    };
    forgetOpenSections();
    expect(marks(grown('first'))).toBe(true);
    forgetOpenSections();
    expect(marks(grown('second'))).toBe(false);
  });

  it('marks an open sub-page that grows, and not the section around its row (#715)', () => {
    const withPages = (grows: boolean): SettingsSection[] => [
      {...SECTIONS[0], pages: [{key: 'list', label: 'Sample list', grows, content: <Text style={shared.text}>List body</Text>}]},
    ];
    const marked = (grows: boolean) => {
      forgetOpenSections();
      let tree!: ReactTestRenderer;
      act(() => {
        tree = renderer.create(<SplitSettings title="Sample Tool" sections={withPages(grows)} onClose={jest.fn()} />);
      });
      const before = tree.root.findAll(node => node.props.nativeID === GROWS_ID).length;
      press(tree, 'Sample list');
      expect(texts(tree)).toContain('List body');
      return [before > 0, tree.root.findAll(node => node.props.nativeID === GROWS_ID).length > 0];
    };
    expect(marked(true)).toEqual([false, true]);
    expect(marked(false)).toEqual([false, false]);
  });
});

describe('SplitSettings with a section open first (#710)', () => {
  afterEach(() => jest.restoreAllMocks());

  const mountOpen = (initial: string) => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SplitSettings title="Sample Tool" sections={SECTIONS} onClose={jest.fn()} initial={initial} />);
    });
    return tree;
  };

  it('opens the named section on the Nomad, as its own page, over the list', () => {
    windowOf(NOMAD);
    const tree = mountOpen('third');
    expect(texts(tree)).toContain('Third body');
    expect(texts(tree)).not.toContain('First sample');
  });

  it('opens the named section on the Manta over the one last open', () => {
    windowOf(MANTA);
    const first = mount();
    press(first, 'Second sample');
    const tree = mountOpen('third');
    expect(texts(tree)).toContain('Third body');
    expect(texts(tree)).not.toContain('Second body');
  });
});

describe('SplitSettings with sub-pages (#738)', () => {
  const WITH_PAGES: SettingsSection[] = [
    {
      key: 'first',
      label: 'First sample',
      icon: 'todo',
      content: <Text style={shared.text}>First body</Text>,
      pages: [
        {key: 'inner', label: 'Inner sample', value: 'Inner value', content: <Text style={shared.text}>Inner body</Text>},
        {key: 'other', label: 'Other sample', content: <Text style={shared.text}>Other body</Text>},
      ],
    },
    SECTIONS[1],
  ];
  const mountPages = (onClose = jest.fn()) => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SplitSettings title="Sample Tool" sections={WITH_PAGES} onClose={onClose} />);
    });
    return tree;
  };

  it.each([
    ['two panes', MANTA],
    ['the Nomad', NOMAD],
  ])('opens a sub-page from its row and returns with Back on %s', (_name, size) => {
    windowOf(size);
    const tree = mountPages();
    if (size === NOMAD) {
      press(tree, 'First sample');
    }
    expect(texts(tree)).toEqual(expect.arrayContaining(['First body', 'Inner sample', 'Other sample']));
    press(tree, 'Inner sample, Inner value');
    expect(texts(tree)).toEqual(expect.arrayContaining(['Inner sample', 'Inner body']));
    expect(texts(tree)).not.toContain('First body');
    press(tree, BACK_LABEL);
    expect(texts(tree)).toEqual(expect.arrayContaining(['First body', 'Inner sample']));
    expect(texts(tree)).not.toContain('Inner body');
    expect(screenBreaks(tree.root)).toEqual([]);
  });

  it("draws a sub-page's value at the row's trailing edge, before the ›, not as a subtitle (#779)", () => {
    windowOf(MANTA);
    const tree = mountPages();
    const row = tree.root.findAll(n => n.type === ListRow && n.props.title === 'Inner sample')[0];
    expect(row.props.value).toBe('Inner value');
    expect(row.props.subtitle).toBeUndefined();
    expect(pressable(tree, 'Inner sample, Inner value').props.accessibilityRole).toBe('button');
  });

  it('goes from a sub-page to its section on the Back key, then to the list, then closes', () => {
    windowOf(NOMAD);
    const onClose = jest.fn();
    const tree = mountPages(onClose);
    press(tree, 'First sample');
    press(tree, 'Other sample');
    act(() => {
      backPress?.();
    });
    expect(texts(tree)).toContain('First body');
    act(() => {
      backPress?.();
    });
    expect(texts(tree)).toContain('Second sample');
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      backPress?.();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens a sub-page's own pages, its rows after its content, and goes back one page at a time (#779)", () => {
    windowOf(MANTA);
    const nested: SettingsSection[] = [
      {
        ...WITH_PAGES[0],
        pages: [
          {
            key: 'inner',
            label: 'Inner sample',
            content: <Text style={shared.text}>Inner body</Text>,
            pages: [{key: 'deep', label: 'Deep sample', value: 'Deep value', content: <Text style={shared.text}>Deep body</Text>}],
            after: <Text style={shared.text}>Inner after</Text>,
          },
        ],
      },
    ];
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<SplitSettings title="Sample Tool" sections={nested} onClose={jest.fn()} />);
    });
    press(tree, 'Inner sample');
    expect(texts(tree)).toEqual(expect.arrayContaining(['Inner body', 'Deep sample', 'Inner after']));
    press(tree, 'Deep sample, Deep value');
    expect(texts(tree)).toEqual(expect.arrayContaining(['Deep sample', 'Deep body']));
    expect(texts(tree)).not.toContain('Inner body');
    act(() => {
      backPress?.();
    });
    expect(texts(tree)).toEqual(expect.arrayContaining(['Inner body', 'Deep sample']));
    press(tree, BACK_LABEL);
    expect(texts(tree)).toContain('First body');
  });

  it('closes the sub-page when another section opens on two panes', () => {
    windowOf(MANTA);
    const tree = mountPages();
    press(tree, 'Inner sample, Inner value');
    press(tree, 'Second sample');
    expect(texts(tree)).toContain('Second body');
    press(tree, 'First sample');
    expect(texts(tree)).toContain('First body');
    expect(texts(tree)).not.toContain('Inner body');
  });
});
