/** The Words rule's checker (#529, owner D99 A). */
import * as controls from '../src/controlsCopy';
import {isTitleCase, namesBreakingRule, sentencesBreakingRule} from '../src/wordsTest';

test('title case keeps small words lower inside a name, never first', () => {
  expect(isTitleCase('Heading Size')).toBe(true);
  expect(isTitleCase('Start with Real-Time Text')).toBe(true);
  expect(isTitleCase('Unable to Read the PDF')).toBe(true);
  expect(isTitleCase('Pen 1')).toBe(true);
  expect(isTitleCase('4 x 4')).toBe(true);
  expect(isTitleCase('Word spacing')).toBe(false);
  expect(isTitleCase('Two-finger Tap')).toBe(false);
  expect(isTitleCase('the Shapes')).toBe(false);
});

test('a name breaks the rule in sentence case or with a closing mark', () => {
  expect(
    namesBreakingRule({ok: 'Full Width', lower: 'Smallest shape', mark: 'Full Width.'}),
  ).toEqual(['lower: Smallest shape', 'mark: Full Width.']);
});

test("ui-kit's shared labels, titles and captions are names", () => {
  const names = Object.fromEntries(
    Object.entries(controls).filter(
      (entry): entry is [string, string] => /_(LABEL|TITLE|CAPTION)$/.test(entry[0]) && typeof entry[1] === 'string',
    ),
  );
  expect(Object.keys(names).length).toBeGreaterThan(4);
  expect(namesBreakingRule(names)).toEqual([]);
});

test("the Developer Tools' names are names and their notes sentences (#766)", () => {
  const {section, show, logs, detailed, export: exportName, exportAction, turnOff, turnOffAction} = controls.DEVELOPER_TEXT;
  expect(namesBreakingRule({section, show, logs, detailed, exportName, exportAction, turnOff, turnOffAction})).toEqual([]);
  const {showNote, notSaved, logsEmpty, detailedNote, exportNote, exportFailed} = controls.DEVELOPER_TEXT;
  expect(sentencesBreakingRule({showNote, notSaved, logsEmpty, detailedNote, exportNote, exportFailed})).toEqual([]);
});

test('a sentence breaks the rule without its closing mark (#529)', () => {
  expect(
    sentencesBreakingRule({stop: 'Nothing arrived.', ask: 'Remove it?', cry: 'Try again!', wait: 'Sending…', bare: 'Receiving stopped'}),
  ).toEqual(['bare: Receiving stopped']);
});
