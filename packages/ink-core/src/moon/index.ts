import {cloudMatch, makeCloud, type Cloud, type Strokes} from './qcloud';
import {MOON_LETTERS, MOON_TEMPLATES} from './templates';

export type {Point, Strokes} from './qcloud';
export {MOON_LETTERS, MOON_TEMPLATES} from './templates';

export interface MoonReading {
  /** The Latin letter of the Moon letter, upper case. */
  letter: string;
  /** The $Q distance to its template: smaller is nearer. */
  distance: number;
}

let templateClouds: [string, Cloud][] | undefined;

function templates(): [string, Cloud][] {
  templateClouds ??= [...MOON_LETTERS].map(letter => {
    const cloud = makeCloud(MOON_TEMPLATES[letter]);
    if (!cloud) throw new Error(`Moon template ${letter} has no point`);
    return [letter, cloud];
  });
  return templateClouds;
}

/**
 * Reads one Moon letter from one group of strokes (#1041); `undefined` when the group has no
 * point. The caller cuts the groups: a gap between letters ends one.
 */
export function recognizeMoonLetter(strokes: Strokes): MoonReading | undefined {
  const cloud = makeCloud(strokes);
  if (!cloud) return undefined;
  let best: MoonReading | undefined;
  for (const [letter, template] of templates()) {
    const distance = cloudMatch(cloud, template, best?.distance);
    if (!best || distance < best.distance) best = {letter, distance};
  }
  return best;
}
