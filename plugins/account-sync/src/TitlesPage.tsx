/**
 * «Task Titles ›», a page of To-Do (#779): which Todoist fields the tablet's To-Do titles show, and
 * with which characters. One row per mark, its value at the trailing edge; each row opens the
 * mark's own page (owner D190 A), where a mark with several levels, Priority, shows every level with
 * its own symbol choice. A symbol is a tap on a grid of the mark's own grid in sync-core's `TITLE_MARK_GRIDS`, never
 * typed: a plugin field cannot paste and the handwriting keyboard writes no emoji (#681). Every
 * choice saves at once and the next pass rewrites the titles; a choice that `titleMarksProblems`
 * would refuse is disabled with the reason, so no refused set ever exists.
 */
import React, {useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {
  ActionRow,
  Chevron,
  ChoiceList,
  ConfirmedRow,
  ListRow,
  metrics,
  PopupGrid,
  PreviewFrame,
  RowGroup,
  shared,
  SwitchRow,
  TaskPreview,
  ToolPopup,
  useAnchor,
  type PopupChoice,
  type SettingsSubPage,
} from '@ink-tools/ui-kit';
import {confirm} from '@ink-tools/sn-adapter/official';
import {DEFAULT_TITLE_MARKS, PARENT_LENGTH_CHOICES, PRIORITY_LEVELS, tabletTitle, TITLE_MARK_GRIDS, titleMarksProblems} from '@ink-tools/sync-core';
import type {GridField, TitleField, TitleMarks, TitleMarksProblem, TitleParts} from '@ink-tools/sync-core';
import {copy, format, type CopyKey} from './copy';
import type {Ask} from './SettingsShell';

type Trailing = 'repeat' | 'comments' | 'attachments' | 'labels';
type Priority = keyof TitleMarks['priority'];

const PRIORITIES: readonly Priority[] = ['p1', 'p2', 'p3'];
const TRAILING: readonly Trailing[] = ['repeat', 'comments', 'attachments', 'labels'];
const TIME_FORMATS: readonly TitleMarks['time']['format'][] = ['24h', '12h'];

/** Characters the tablet's keyboard types, so a mark made of them can be typed by accident. */
const TYPED = /^[\x21-\x7e]+$/;

/** The sample tasks of the preview, one per mark and one with every mark, by their copy keys. */
export function previewParts(): {key: CopyKey; parts: TitleParts}[] {
  const name = (key: CopyKey) => copy[key];
  return [
    {key: 'titles.sample.plain', parts: {name: name('titles.sample.plain'), priority: 1}},
    {key: 'titles.sample.p1', parts: {name: name('titles.sample.p1'), priority: PRIORITY_LEVELS.p1}},
    {key: 'titles.sample.p2', parts: {name: name('titles.sample.p2'), priority: PRIORITY_LEVELS.p2}},
    {key: 'titles.sample.p3', parts: {name: name('titles.sample.p3'), priority: PRIORITY_LEVELS.p3}},
    {key: 'titles.sample.repeat', parts: {name: name('titles.sample.repeat'), priority: 1, recurring: true}},
    {key: 'titles.sample.comments', parts: {name: name('titles.sample.comments'), priority: 1, comments: 2}},
    {key: 'titles.sample.attachments', parts: {name: name('titles.sample.attachments'), priority: 1, attachments: 1}},
    {key: 'titles.sample.subtask', parts: {name: name('titles.sample.subtask'), priority: 1, parent: name('titles.sample.p1')}},
    {key: 'titles.sample.longParent', parts: {name: name('titles.sample.subtask'), priority: 1, parent: name('titles.sample.longParent')}},
    {
      key: 'titles.sample.all',
      parts: {
        name: name('titles.sample.all'),
        priority: PRIORITY_LEVELS.p1,
        parent: name('titles.sample.p1'),
        recurring: true,
        comments: 2,
        attachments: 2,
        time: '09:30',
        labels: [name('titles.sample.label')],
      },
    },
  ];
}

const fieldName = (field: TitleField) => copy[`titles.field.${field}`];

/** A refusal in one sentence, naming its field or its two fields. */
export function problemText(problem: TitleMarksProblem): string {
  const [first, second] = problem.fields.map(fieldName);
  if (problem.problem === 'reserved') {
    // The other level's typed `!` group and that level's own name (#779).
    const level = problem.fields[1] as Priority;
    return format('titles.problem.reserved', {first, symbol: DEFAULT_TITLE_MARKS.priority[level].text, level: copy[`titles.show.${level}`]});
  }
  return format(`titles.problem.${problem.problem}`, {first, second: second ?? ''});
}

/**
 * Why `next` cannot be saved: the first problem it has that the saved marks do not, so a choice is
 * refused only for what it would break, never for an older file's own problem.
 */
export function refusalOf(saved: TitleMarks, next: TitleMarks): string | undefined {
  const before = new Set(titleMarksProblems(saved).map(problem => JSON.stringify(problem)));
  const fresh = titleMarksProblems(next).find(problem => !before.has(JSON.stringify(problem)));
  return fresh && problemText(fresh);
}

/** The symbols a mark's grid offers: its own grid in sync-core, and the saved one when it is not in it, never dropped. */
export function symbolsFor(field: GridField, saved: string): readonly string[] {
  const grid = TITLE_MARK_GRIDS[field];
  return saved && !grid.includes(saved) ? [...grid, saved] : grid;
}

/** A separator between two names, so a `›` never reads as the row's chevron (#779). */
const separatorSample = (separator: string) => format('titles.parent.sample', {separator});

const lengthLabel = ({min, max}: {min: number; max: number}) => format('titles.parent.lengthChoice', {min: String(min), max: String(max)});

/** Each mark's row value: its characters, or «Off» (#779). */
export function markValues(marks: TitleMarks): Record<'priority' | Trailing | 'time' | 'parent', string> {
  const off = copy['titles.off'];
  const shown = PRIORITIES.filter(key => marks.priority[key].show).map(key => marks.priority[key].text);
  return {
    priority: shown.length ? shown.join(' ') : off,
    repeat: marks.repeat.show ? marks.repeat.text : off,
    comments: marks.comments.show ? marks.comments.text : off,
    attachments: marks.attachments.show ? marks.attachments.text : off,
    labels: marks.labels.show ? marks.labels.text : off,
    time: marks.time.show ? copy[`titles.time.value.${marks.time.format}`] : off,
    parent: marks.parent.show ? separatorSample(marks.parent.separator) : off,
  };
}

export function titlesPage(
  /** The saved marks. */
  marks: TitleMarks,
  /** Saves a set that reads back without doubt. */
  onChange: (next: TitleMarks) => void,
  ask: Ask = confirm,
  /** A save that failed: the slot says it, never «Saved» (#774). */
  saveProblem?: string,
): SettingsSubPage {
  const values = markValues(marks);
  const everything = previewParts().find(sample => sample.key === 'titles.sample.all')!;
  const ownProblem = titleMarksProblems(marks)[0];
  const stateLine = (
    <Text accessibilityRole={ownProblem || saveProblem ? 'alert' : undefined} style={shared.subtitle} numberOfLines={2}>
      {saveProblem ?? (ownProblem ? problemText(ownProblem) : copy['titles.saved'])}
    </Text>
  );
  // Above every mark's page: the sample with every mark, then the state, so a choice shows at once.
  const slot = (
    <View style={styles.slot}>
      <PreviewFrame>
        <TaskPreview title={tabletTitle(everything.parts, marks)} />
      </PreviewFrame>
      {stateLine}
    </View>
  );
  // The Task Titles page itself: the state alone, as each row already shows its mark and every
  // mark's page shows the preview, so its seven rows fit one screen on the Nomad (#779, D195 A).
  const stateSlot = <View style={styles.slot}>{stateLine}</View>;
  const save = (next: TitleMarks) => {
    if (!refusalOf(marks, next)) {
      onChange(next);
    }
  };
  /** The grid of one mark's symbols: each choice that would be refused, disabled with its reason; `wrap` on a page, else in a popup. */
  const grid = (field: GridField, value: string, on: boolean, offReason: string, apply: (symbol: string) => TitleMarks, wrap = true) => {
    const choices: PopupChoice[] = symbolsFor(field, value).map(symbol => ({
      key: symbol,
      label: symbol,
      accessibilityLabel: format('titles.choose.symbol', {symbol, field: fieldName(field)}),
      disabled: !on ? offReason : symbol === value ? undefined : refusalOf(marks, apply(symbol)),
    }));
    return <PopupGrid key={`${field}-grid`} choices={choices} value={value} onChoose={symbol => save(apply(symbol))} wrap={wrap} />;
  };
  /** A switch whose turning on would be refused stays off, its reason under the group. */
  const showSwitch = (key: string, title: string, value: boolean, next: (show: boolean) => TitleMarks) => {
    const refused = value ? undefined : refusalOf(marks, next(true));
    return {
      row: <SwitchRow key={key} title={title} value={value} disabled={refused !== undefined} onChange={show => save(next(show))} />,
      note: refused,
    };
  };
  /** The mark's default and a «Restore» for it: refused, or already the default, it does not act. */
  const restoreRow = (value: string, next: TitleMarks, isDefault: boolean, note?: string) => {
    const refused = isDefault ? undefined : refusalOf(marks, next);
    return (
      <RowGroup note={note}>
        <ActionRow
          title={copy['titles.default']}
          value={value}
          subtitle={refused}
          action={{
            label: copy['titles.restoreOne'],
            accessibilityLabel: format('titles.restoreOne.label', {value}),
            disabled: isDefault || refused !== undefined,
            onPress: () => save(next),
          }}
        />
      </RowGroup>
    );
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const typedNote = (text: string, on: boolean, note: CopyKey = 'titles.typed') => (on && TYPED.test(text) ? copy[note] : undefined);

  const priorityPage: SettingsSubPage = {
    key: 'priority',
    label: copy['titles.priority'],
    value: values.priority,
    // Its rows show each level's mark; with no preview above them, the Low row's popup fits below it
    // on the Manta turned, the shortest window (#779, D195 A).
    fixed: stateSlot,
    content: (
      <>
        {/* One row per level, its mark as its value; a tap opens its switch and grid in a popup (owner D195 A). */}
        <PriorityLevels
          levels={PRIORITIES.map(key => {
            const mark = marks.priority[key];
            const field = fieldName(key);
            const level = (next: {show: boolean; text: string}): TitleMarks => ({...marks, priority: {...marks.priority, [key]: next}});
            // «Off» is the grid's first cell, in place of a switch, so the popup fits by its row on every screen.
            const choices: PopupChoice[] = [
              {key: OFF_CELL, label: copy['titles.off'], accessibilityLabel: format('titles.choose.symbol', {symbol: copy['titles.off'], field})},
              ...symbolsFor(key, mark.text).map(symbol => ({
                key: symbol,
                label: symbol,
                accessibilityLabel: format('titles.choose.symbol', {symbol, field}),
                disabled: mark.show && symbol === mark.text ? undefined : refusalOf(marks, level({show: true, text: symbol})),
              })),
            ];
            return {
              key,
              title: field,
              value: mark.show ? mark.text : copy['titles.off'],
              popup: (
                <PopupGrid
                  choices={choices}
                  value={mark.show ? mark.text : OFF_CELL}
                  onChoose={symbol => save(symbol === OFF_CELL ? level({...mark, show: false}) : level({show: true, text: symbol}))}
                />
              ),
            };
          })}
        />
        {restoreRow(
          markValues(DEFAULT_TITLE_MARKS).priority,
          {...marks, priority: DEFAULT_TITLE_MARKS.priority},
          same(marks.priority, DEFAULT_TITLE_MARKS.priority),
          // The typed `!` groups hold for all three levels; under the Default, so a level's popup
          // pointer never crosses it (#779).
          copy['titles.priority.note'],
        )}
      </>
    ),
  };

  const trailingPages = TRAILING.map((key): SettingsSubPage => {
    const mark = marks[key];
    const toggle = showSwitch(key, copy[`titles.show.${key}`], mark.show, show => ({...marks, [key]: {...mark, show}}));
    const notes = [toggle.note, typedNote(mark.text, mark.show)].filter((note): note is string => note !== undefined);
    return {
      key,
      label: copy[`titles.${key}`],
      value: values[key],
      fixed: slot,
      content: (
        <>
          <RowGroup note={notes}>
            {toggle.row}
            {grid(key, mark.text, mark.show, format('titles.offReason', {mark: copy[`titles.show.${key}`]}), text => ({...marks, [key]: {...mark, text}}))}
            {(key === 'comments' || key === 'attachments') && (
              <SwitchRow
                key="count"
                title={copy[`titles.count.${key}`]}
                value={marks[key].count}
                disabled={!mark.show}
                onChange={count => save({...marks, [key]: {...marks[key], count}})}
              />
            )}
          </RowGroup>
          {restoreRow(markValues(DEFAULT_TITLE_MARKS)[key], {...marks, [key]: DEFAULT_TITLE_MARKS[key]}, same(mark, DEFAULT_TITLE_MARKS[key]))}
        </>
      ),
    };
  });

  const timePage: SettingsSubPage = {
    key: 'time',
    label: copy['titles.time'],
    value: values.time,
    fixed: slot,
    content: (
      <>
        <RowGroup>
          <SwitchRow title={copy['titles.show.time']} value={marks.time.show} onChange={show => save({...marks, time: {...marks.time, show}})} />
        </RowGroup>
        <ChoiceList
          title={copy['titles.timeFormat']}
          choices={TIME_FORMATS.map(value => ({value, label: copy[`titles.time.${value}`]}))}
          value={marks.time.format}
          disabled={!marks.time.show}
          onChange={formatted => save({...marks, time: {...marks.time, format: formatted}})}
        />
      </>
    ),
  };

  // Subtasks has three parts, so each opens a page of its own under the mark's page (#779): their
  // grids together would not fit one screen on the Nomad.
  const parent = marks.parent;
  const parentOff = format('titles.offReason', {mark: copy['titles.show.parent']});
  const parentToggle = showSwitch('parent', copy['titles.show.parent'], parent.show, show => ({...marks, parent: {...parent, show}}));
  const lengths = PARENT_LENGTH_CHOICES.some(pair => pair.min === parent.min && pair.max === parent.max)
    ? PARENT_LENGTH_CHOICES
    : [...PARENT_LENGTH_CHOICES, {min: parent.min, max: parent.max}];
  const parentPage: SettingsSubPage = {
    key: 'parent',
    label: copy['titles.parent'],
    value: values.parent,
    fixed: slot,
    content: (
      <RowGroup note={[parentToggle.note, copy['titles.parent.note']].filter((note): note is string => note !== undefined)}>
        {parentToggle.row}
      </RowGroup>
    ),
    pages: [
      {
        key: 'separator',
        label: copy['titles.field.separator'],
        value: separatorSample(parent.separator),
        fixed: slot,
        content: (
          <RowGroup note={typedNote(parent.separator, parent.show, 'titles.typed.separator')}>
            {grid('separator', parent.separator, parent.show, parentOff, separator => ({...marks, parent: {...parent, separator}}))}
          </RowGroup>
        ),
      },
      {
        key: 'cut',
        label: copy['titles.field.cut'],
        value: parent.cut,
        fixed: slot,
        content: <RowGroup>{grid('cut', parent.cut, parent.show, parentOff, cut => ({...marks, parent: {...parent, cut}}))}</RowGroup>,
      },
      {
        key: 'length',
        label: copy['titles.field.parentLength'],
        value: lengthLabel(parent),
        fixed: slot,
        content: (
          <ChoiceList
            title={copy['titles.field.parentLength']}
            captioned={false}
            choices={lengths.map(pair => ({value: `${pair.min}-${pair.max}`, label: lengthLabel(pair)}))}
            value={`${parent.min}-${parent.max}`}
            disabled={!parent.show}
            onChange={pair => {
              const [min, max] = pair.split('-').map(Number);
              save({...marks, parent: {...parent, min, max}});
            }}
          />
        ),
      },
    ],
    // The default of all three parts, as Restore Default sets all three.
    after: restoreRow(
      [separatorSample(DEFAULT_TITLE_MARKS.parent.separator), DEFAULT_TITLE_MARKS.parent.cut, lengthLabel(DEFAULT_TITLE_MARKS.parent)].join(', '),
      {...marks, parent: DEFAULT_TITLE_MARKS.parent},
      same(parent, DEFAULT_TITLE_MARKS.parent),
    ),
  };

  return {
    key: 'titles',
    label: copy['titles.title'],
    fixed: stateSlot,
    content: null,
    pages: [priorityPage, ...trailingPages, timePage, parentPage],
    // Restore Defaults acts on every mark, so it ends the page.
    after: (
      <RowGroup>
        <ConfirmedRow
          title={copy['titles.restore']}
          subtitle={copy['titles.restore.about']}
          label={copy['titles.restore.button']}
          question={copy['titles.restore.confirm']}
          yes={copy['titles.restore.button']}
          ask={ask}
          onConfirm={() => onChange(DEFAULT_TITLE_MARKS)}
          onAskFailed={detail => console.log(`[Bridge] titles: the Restore Defaults dialog did not show: ${detail}`)}
        />
      </RowGroup>
    ),
  };
}

type PriorityLevel = {key: string; title: string; value: string; popup: React.ReactNode};

/** The key of a level's «Off» cell; no symbol is empty. */
const OFF_CELL = '';

/** Priority's levels, one row each that opens its switch and grid in a popup by the row, one at a time (#779, D195 A). */
function PriorityLevels({levels}: {levels: PriorityLevel[]}): React.JSX.Element {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <RowGroup>
      {levels.map(level => (
        <LevelRow key={level.key} level={level} open={open === level.key} onOpen={() => setOpen(level.key)} onClose={() => setOpen(null)} />
      ))}
    </RowGroup>
  );
}

function LevelRow({level, open, onOpen, onClose}: {level: PriorityLevel; open: boolean; onOpen: () => void; onClose: () => void}): React.JSX.Element {
  const anchor = useAnchor();
  return (
    <View ref={anchor.ref} onLayout={anchor.onLayout} collapsable={false}>
      <ListRow title={level.title} value={level.value} trailing={<Chevron />} onPress={onOpen} />
      {open && (
        <ToolPopup title={level.title} anchor={anchor} onClose={onClose}>
          {level.popup}
        </ToolPopup>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {paddingVertical: metrics.controlGap, gap: metrics.controlGap / 2},
});
