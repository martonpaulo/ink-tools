/**
 * The one place Lookup's dictionary chains are built (#115, #158): feature code asks `defineFirst`
 * or `translateFirst` over these and never names a source (AGENTS.md › Rules). Definitions
 * and translations come from the installed language pack first, offline (#830, #1050), then from
 * Wiktionary; Apertium is the PT-ES fallback of a translation (D29 B on #46, #127). The pack opener
 * comes in from the caller, so this file loads with no device (the lab reads it).
 */
import {
  apertiumTranslator,
  DictionaryProvider,
  fetchTextWith,
  LanguageCode,
  PACK_PROVIDER_ID,
  PackOpener,
  packProvider,
  summarizeFirst,
  SummaryResult,
  wiktionaryDefiner,
} from '@ink-tools/ink-core';
import {USER_AGENT} from './userAgent';

/** Wiktionary asks every client to name itself and a contact (its User-Agent policy): Lookup's one. */
export {USER_AGENT};

/** The credit a text box ends with, per provider id: Wiktionary's text is CC BY-SA, a pack's glosses too. */
export const SOURCE_NAMES: Record<string, string> = {
  [PACK_PROVIDER_ID]: 'Wiktionary',
  wiktionary: 'Wiktionary',
  apertium: 'Apertium',
};

/** The pack of each language, then Wiktionary; `noPack` hears each language asked with no pack installed. */
export function definers(
  open: PackOpener,
  noPack: (language: LanguageCode) => void,
  fetcher: typeof fetch = globalThis.fetch,
): DictionaryProvider[] {
  return [packProvider(open, noPack), wiktionaryDefiner(fetchTextWith(fetcher, USER_AGENT))];
}

/** The term's Wikipedia summary (#114): its text is CC BY-SA, credited in the box. */
export function summarize(
  term: string,
  languages: readonly LanguageCode[],
  fetcher: typeof fetch = globalThis.fetch,
): Promise<SummaryResult> {
  return summarizeFirst(fetchTextWith(fetcher, USER_AGENT), term, languages);
}

/** The pack of the word's language, then Wiktionary and Apertium; `noPack` hears a language with no pack installed. */
export function translators(
  open: PackOpener,
  noPack: (language: LanguageCode) => void,
  fetcher: typeof fetch = globalThis.fetch,
): DictionaryProvider[] {
  const fetchText = fetchTextWith(fetcher, USER_AGENT);
  return [packProvider(open, noPack), wiktionaryDefiner(fetchText), apertiumTranslator(fetchText)];
}
