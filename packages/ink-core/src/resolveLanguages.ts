/**
 * Which language a feature uses (#726): the feature's own choice, else the note's language, else the
 * first of My languages, else the tablet's system language. The answer names its source, and lists
 * every source the firmware probe turned off, so a tool can say why it fell back. With no source it
 * answers no language, never a made-up one; the tool then uses its own default.
 *
 * Pure: the tool reads each source through its adapter and passes the values. `scripts/languages.py`
 * is the Python twin and sn-adapter's `MyLanguages.java` the Java one (#727); all three run the
 * `resolve` rows of `registry/languages/cases.json`.
 */
import {LANGUAGE_REGISTRY} from './languages.generated';
import {languageTag} from './languages';
import type {LanguageRegistry} from './languageTypes';
import type {MyLanguagesResult} from './myLanguages';

/** The sources in the order they win. */
export const LANGUAGE_SOURCES = ['feature', 'note', 'myLanguages', 'system'] as const;
export type LanguageSource = (typeof LANGUAGE_SOURCES)[number];

export type LanguageInputs = {
  /** The feature's own choice, such as a lasso pair's source language. */
  feature?: string | null;
  /** The note's language. */
  note?: string | null;
  /** The My languages list; `null` when the file does not exist. */
  myLanguages?: readonly string[] | null;
  /** The tablet's system language, in BCP 47 (`pt-BR`) or the tablet's form (`pt_BR`). */
  system?: string | null;
  /** The sources the firmware probe turned off: their values are not used. */
  off?: readonly LanguageSource[];
};

export type ResolvedLanguages = {
  /** The language the feature uses, as a BCP 47 tag with its likely region, or `null`. */
  language: string | null;
  source: LanguageSource | null;
  /** `language` first, then the rest of My languages in the person's order. */
  languages: string[];
  /** The sources the firmware probe turned off, in the order they win. */
  off: LanguageSource[];
};

/** A tag in its stored form, or `null` when its language is not in the registry. */
function known(value: string, registry: LanguageRegistry): string | null {
  const tag = value.replace('_', '-');
  if (!Object.prototype.hasOwnProperty.call(registry.languages, tag.split('-')[0])) return null;
  return languageTag(tag, registry);
}

export function resolveLanguages(
  inputs: LanguageInputs,
  registry: LanguageRegistry = LANGUAGE_REGISTRY,
): MyLanguagesResult<ResolvedLanguages> {
  const off = LANGUAGE_SOURCES.filter(source => inputs.off?.includes(source));
  const candidates: Record<LanguageSource, string[]> = {
    feature: inputs.feature ? [inputs.feature] : [],
    note: inputs.note ? [inputs.note] : [],
    myLanguages: [...(inputs.myLanguages ?? [])],
    system: inputs.system ? [inputs.system] : [],
  };
  const tags: Partial<Record<LanguageSource, string[]>> = {};
  for (const source of LANGUAGE_SOURCES) {
    if (off.includes(source)) continue;
    const list: string[] = [];
    for (const value of candidates[source]) {
      const tag = known(value, registry);
      if (tag === null) return {ok: false, message: `${source} ${value}: not in the language registry`};
      list.push(tag);
    }
    tags[source] = list;
  }
  const source = LANGUAGE_SOURCES.find(name => (tags[name] ?? []).length > 0) ?? null;
  const language = source === null ? null : (tags[source] ?? [])[0];
  const languages = language === null ? [] : [language];
  for (const tag of tags.myLanguages ?? []) if (!languages.includes(tag)) languages.push(tag);
  return {ok: true, value: {language, source, languages, off}};
}
