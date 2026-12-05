/** resolveLanguages() (#726): the shared case table, which the Python twin runs too. */
import cases from '../../../registry/languages/cases.json';
import {resolveLanguages, type LanguageSource, type ResolvedLanguages} from '../languages';

type Case = {
  why: string;
  feature: string | null;
  note: string | null;
  myLanguages: string[] | null;
  system: string | null;
  off?: LanguageSource[];
  result: ResolvedLanguages | null;
};

const CASES = cases.resolve as Case[];

test.each(CASES)('$why', ({feature, note, myLanguages, system, off, result}) => {
  const resolved = resolveLanguages({feature, note, myLanguages, system, off});
  expect(resolved.ok ? resolved.value : null).toEqual(result);
});

test('a refused value names its source', () => {
  expect(resolveLanguages({note: 'xx_YY'})).toEqual({ok: false, message: 'note xx_YY: not in the language registry'});
});
