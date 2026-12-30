/**
 * Esperanto from what the tablet recognizes in a Latin language (#1043, study #873). The tablet
 * has no Esperanto, so a person writes in `pt_BR`, `es_ES` or `en_US` and this pure function turns
 * the x-system («cx gx hx jx sx ux») into «ĉ ĝ ĥ ĵ ŝ ŭ» by rule, and a word that lost its hat
 * («cu», «gis») into the word the Esperanto pack's list holds («ĉu», «ĝis»).
 *
 * shortcut: it does not split or join words (the tablet drifts spaces, study § 6), and it picks a
 * lost-accent word only when the list holds exactly one word with that spelling; add both when a
 * test set of real ink shows the need.
 */

const X_SYSTEM: Record<string, string> = {c: 'ĉ', g: 'ĝ', h: 'ĥ', j: 'ĵ', s: 'ŝ', u: 'ŭ'};
const HATS: Record<string, string> = {ĉ: 'c', ĝ: 'g', ĥ: 'h', ĵ: 'j', ŝ: 's', ŭ: 'u'};

/** Esperanto has no «x», so one after c g h j s u (either case) is the x-system's mark. */
const X_PAIR = /([cghjsu])x/giu;

function matchCase(source: string, target: string): string {
  if (source.length > 1 && source === source.toUpperCase()) return target.toUpperCase();
  const [first] = source;
  if (first !== first.toLowerCase()) return target.charAt(0).toUpperCase() + target.slice(1);
  return target;
}

/** The x-system by rule, and the breve «ú» the tablet gives «ŭ» (study § 6), in lower or upper case. */
export function xSystemToEsperanto(text: string): string {
  return text
    .replace(X_PAIR, (_, letter: string) => matchCase(letter, X_SYSTEM[letter.toLowerCase()]))
    .replace(/ú/g, 'ŭ')
    .replace(/Ú/g, 'Ŭ');
}

function stripHats(word: string): string {
  return word.replace(/[ĉĝĥĵŝŭ]/g, hat => HATS[hat]);
}

/**
 * Builds the correction over the Esperanto pack's words, lower case. A word the list holds stays.
 * Any other word goes through the x-system rule; if it is still not listed and only one list word
 * has its hat-less spelling, it becomes that word. A word the list does not know stays as it is.
 */
export function esperantoCorrector(words: Iterable<string>): (text: string) => string {
  const known = new Set<string>();
  const byPlain = new Map<string, string[]>();
  for (const word of words) {
    known.add(word);
    const plain = stripHats(word);
    if (plain === word) continue;
    byPlain.set(plain, [...(byPlain.get(plain) ?? []), word]);
  }
  return text =>
    text.replace(/\p{L}+/gu, word => {
      if (known.has(word.toLowerCase())) return word;
      const fixed = xSystemToEsperanto(word);
      if (known.has(fixed.toLowerCase())) return fixed;
      const candidates = byPlain.get(stripHats(fixed.toLowerCase()));
      return candidates?.length === 1 ? matchCase(fixed, candidates[0]) : fixed;
    });
}
