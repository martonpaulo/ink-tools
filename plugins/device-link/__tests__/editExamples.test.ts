/**
 * The helper runs every example of registry/edit-requests.json, the one file of an edit's limits that
 * Ink Pages, inkctl and the native reader run too (#894): it refuses the examples over one of its
 * limits, with that limit in the sentence, and takes every other one.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import {LIMITS, parseRequest} from '../src/editor/operations';

type Example = {name: string; refusedFor: string | null; request: Record<string, unknown>};
type Contract = {
  limits: Record<string, {most: number}>;
  sides: Record<string, {checks: string[]}>;
  examples: Example[];
};

const contract: Contract = JSON.parse(readFileSync(join(__dirname, '../../../registry/edit-requests.json'), 'utf8'));
const checks = contract.sides['device-link'].checks;

test('the helper checks the limits the file names for it, at the file\'s values', () => {
  expect(Object.keys(LIMITS).sort()).toEqual([...checks].sort());
  for (const name of checks) {
    expect(LIMITS[name as keyof typeof LIMITS]).toBe(contract.limits[name].most);
  }
});

describe.each(contract.examples.map(example => [example.name, example] as const))('%s', (_, example) => {
  if (example.refusedFor && checks.includes(example.refusedFor)) {
    test(`is refused for ${example.refusedFor}`, () => {
      expect(() => parseRequest(example.request)).toThrow(String(contract.limits[example.refusedFor!].most));
    });
  } else {
    test('is taken', () => {
      expect(() => parseRequest(example.request)).not.toThrow();
    });
  }
});
