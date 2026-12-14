import {copy} from '../../src/image-editing/copy';

// A failure title takes the tablet's own form, «Unable to <Verb> <What>», title case, no closing mark (D155 A, #529).
const TITLE = /^Unable to [A-Z][^.]*[^.\s]$/;

test('every failure title reads «Unable to <Verb> <What>»', () => {
  const titles = [copy['editor.failed'], copy['styles.failed'], copy['press.failedTitle'](copy['edit.mirror'])];
  expect(titles.filter(title => !TITLE.test(title))).toEqual([]);
});
