/**
 * Every Image Editing name follows the Words rule of packages/ui-kit/README.md (#529, owner D99 A):
 * the title, the buttons, the edits, the styles and the Settings rows. The editor's notes, the
 * toasts and the reasons are sentences, so they are left out.
 */
import {namesBreakingRule, namesByKey} from '@ink-tools/ui-kit/wordsTest';
import {copy} from '../../src/image-editing/copy';

const NAMES =
  /^(title|button|settings\.[a-zA-Z]+|storage\.[a-z]+|editor\.(failed|page|cancel|done|discardAction|keepEditing)|tab\.[a-z]+|card\.[a-z_]+|edit\.(?!cropNoBox|eraseNoMarks)[a-z_]+|style\.[a-z_]+|styles\.(transparent|thick|failed)|page\.failedTitle)$/;

test('names take title case and no closing mark', () => {
  const names = namesByKey(copy, NAMES);
  expect(Object.keys(names).length).toBeGreaterThan(40);
  expect(namesBreakingRule(names)).toEqual([]);
});
