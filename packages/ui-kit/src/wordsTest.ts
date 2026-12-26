/**
 * Test support for the Words rule of `README.md` (#529, owner D99 A): a name (a title, a caption,
 * a row's title or a button) takes title case and has no closing mark. Kept out of the entry, so
 * out of the bundle, as `backKeyTest` is.
 */
import {endsSentence} from './controlsCopy';

/**
 * Words a name keeps in lower case inside it: articles, conjunctions and short prepositions, and
 * «x», the times sign of a grid size («4 x 4»).
 */
const SMALL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet',
  'as', 'at', 'by', 'in', 'of', 'off', 'on', 'per', 'to', 'up', 'via', 'with', 'x',
]);

function titleCasePart(part: string, first: boolean): boolean {
  const letter = part.match(/\p{L}/u)?.[0];
  if (letter === undefined || letter === letter.toUpperCase()) {
    return true; // «Pen 1», «{mm}» and capitals
  }
  return !first && SMALL_WORDS.has(part.toLowerCase());
}

/** Whether `name` is in title case, each hyphen-joined part too («Two-Finger Tap»). */
export function isTitleCase(name: string): boolean {
  const words = name.trim().split(/\s+/);
  return words.every((word, index) =>
    word.split('-').every((part, partIndex) => titleCasePart(part, index === 0 && partIndex === 0)),
  );
}

/** The names, by key, that break the rule: not in title case, or ending with a closing mark. */
export function namesBreakingRule(names: Record<string, string>): string[] {
  return Object.entries(names)
    .filter(([, name]) => !isTitleCase(name) || /[.!:;]$/.test(name.trim()))
    .map(([key, name]) => `${key}: ${name}`);
}

/** The string entries of a copy module whose key matches `keys`: the names a words test checks. */
export function namesByKey(copy: object, keys: RegExp): Record<string, string> {
  return Object.fromEntries(
    Object.entries(copy).filter((entry): entry is [string, string] => keys.test(entry[0]) && typeof entry[1] === 'string'),
  );
}

/**
 * The sentences, by key, that break the rule's third line: a status line, a toast or a reason ends
 * with a full stop, a question with its question mark, an exclamation with its exclamation mark,
 * a wait with «…» (#529), as `endsSentence` reads them.
 */
export function sentencesBreakingRule(sentences: Record<string, string>): string[] {
  return Object.entries(sentences)
    .filter(([, sentence]) => !endsSentence(sentence))
    .map(([key, sentence]) => `${key}: ${sentence}`);
}
