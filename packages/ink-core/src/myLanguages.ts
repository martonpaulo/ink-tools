/**
 * The My languages file (#502): one ordered list of languages in the shared folder, which every
 * tool reads and any tool edits. Its path is the registry's `storage.shared-folder` (`folder` and
 * `languagesFile`), and its text is `{"languages": ["pt-BR", "en-US"]}`: BCP 47 tags, each with
 * CLDR's likely region, none twice, in the person's order. An empty list is valid.
 *
 * A missing file is no error: `readMyLanguages` answers `null` and the tool uses its own default;
 * `ensureMyLanguages` is how the first tool that needs the file creates it. A file that is not this
 * shape is a failure naming what is wrong, never an empty list. `scripts/languages.py` is the
 * Python twin and sn-adapter's `MyLanguages.java` the Java one (#727); all three run the
 * `myLanguages` rows of `registry/languages/cases.json`.
 */
import {REGISTRY} from '@ink-tools/sn-adapter/registry';
import {LANGUAGE_REGISTRY} from './languages.generated';
import {LANGUAGE_NAMES} from './dictionary';
import {languageTag} from './languages';
import type {LanguageRegistry} from './languageTypes';

/** The file's full path on the tablet. */
export const MY_LANGUAGES_PATH = `${REGISTRY.storageSharedFolder.folder}/${REGISTRY.storageSharedFolder.languagesFile}`;

/** A host call's own result: its value, or the host's message (pack-store's `HostResult` shape). */
export type MyLanguagesHostResult<T> = {ok: true; value: T} | {ok: false; message: string};

/** The file calls the list needs; a plugin binds them to its native file module. */
export type MyLanguagesHost = {
  /** The file's text, or `null` when it does not exist. */
  readText: (path: string) => Promise<MyLanguagesHostResult<string | null>>;
  writeText: (path: string, text: string) => Promise<MyLanguagesHostResult<null>>;
};

export type MyLanguagesResult<T> = {ok: true; value: T} | {ok: false; message: string};

const failed = (message: string): {ok: false; message: string} => ({ok: false, message});

/** The list in its stored form: each tag with its likely region, the first of two equal tags kept. */
export function normalizeMyLanguages(
  languages: readonly string[],
  registry: LanguageRegistry = LANGUAGE_REGISTRY,
): MyLanguagesResult<string[]> {
  const out: string[] = [];
  for (const language of languages) {
    let tag: string;
    try {
      tag = languageTag(language, registry);
    } catch {
      return failed(`${language}: not in the language registry`);
    }
    if (!out.includes(tag)) out.push(tag);
  }
  return {ok: true, value: out};
}

/** The list a file's text holds, or what is wrong with it. */
export function parseMyLanguages(
  text: string,
  registry: LanguageRegistry = LANGUAGE_REGISTRY,
): MyLanguagesResult<string[]> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return failed('not JSON');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return failed('not a JSON object');
  const languages = (data as {languages?: unknown}).languages;
  if (!Array.isArray(languages)) return failed('no `languages` list');
  const notText = languages.find(language => typeof language !== 'string');
  if (notText !== undefined) return failed(`${JSON.stringify(notText)}: not a language tag`);
  return normalizeMyLanguages(languages as string[], registry);
}

/** The file's text for a list, in its stored form; the Python twin writes the same bytes. */
export function serializeMyLanguages(
  languages: readonly string[],
  registry: LanguageRegistry = LANGUAGE_REGISTRY,
): MyLanguagesResult<string> {
  const list = normalizeMyLanguages(languages, registry);
  return list.ok ? {ok: true, value: `${JSON.stringify({languages: list.value}, null, 2)}\n`} : list;
}

/** The list, or `null` when the file does not exist yet. */
export async function readMyLanguages(host: MyLanguagesHost): Promise<MyLanguagesResult<string[] | null>> {
  const text = await host.readText(MY_LANGUAGES_PATH);
  if (!text.ok) return failed(`read ${MY_LANGUAGES_PATH}: ${text.message}`);
  if (text.value === null) return {ok: true, value: null};
  const list = parseMyLanguages(text.value);
  return list.ok ? list : failed(`${MY_LANGUAGES_PATH}: ${list.message}`);
}

/** Writes the list, replacing the file; the stored list. */
export async function writeMyLanguages(
  host: MyLanguagesHost,
  languages: readonly string[],
): Promise<MyLanguagesResult<string[]>> {
  const text = serializeMyLanguages(languages);
  if (!text.ok) return text;
  const written = await host.writeText(MY_LANGUAGES_PATH, text.value);
  if (!written.ok) return failed(`write ${MY_LANGUAGES_PATH}: ${written.message}`);
  return normalizeMyLanguages(languages);
}

/** The list; when the file does not exist, it is created with `initial`, the tool's own default. */
export async function ensureMyLanguages(
  host: MyLanguagesHost,
  initial: readonly string[],
): Promise<MyLanguagesResult<string[]>> {
  const read = await readMyLanguages(host);
  if (!read.ok) return read;
  return read.value === null ? writeMyLanguages(host, initial) : {ok: true, value: read.value};
}

/**
 * The languages the My Languages screen offers (#726), each by its own name, as a row shows it
 * (owner D102 A on #529): the translation languages and the word games' languages.
 * shortcut: the languages a tool offers today, named here; upgrade to CLDR's own names in the
 * language registry once a tool offers a language outside this table.
 */
export const MY_LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  en: 'English',
  ...LANGUAGE_NAMES,
  de: 'Deutsch',
  fr: 'Français',
};

/** A language of the list by its own name; a language outside the table shows its tag. */
export function myLanguageName(language: string): string {
  return MY_LANGUAGE_NAMES[language.split('-')[0]] ?? language;
}

/**
 * What ui-kit's My Languages section reads and writes (`useMyLanguagesSection`), bound to a
 * plugin's file host: the list, its write, the languages one can add and each one's name.
 * `platformNames`, called once with the offered tags, is the platform's {tag: own name}
 * (sn-adapter's `languageNames`, #500) on the tablet: a language it names shows that name; one it
 * does not, and every language when it is not given (Jest, the renders, the Mac), shows
 * `MY_LANGUAGE_NAMES`', which stays the set offered.
 */
export function myLanguagesStore(
  host: MyLanguagesHost,
  platformNames: (tags: readonly string[]) => Readonly<Record<string, string>> = () => ({}),
) {
  const names = platformNames(Object.keys(MY_LANGUAGE_NAMES).map(code => languageTag(code)));
  const nameOf = (language: string): string => {
    try {
      return names[languageTag(language)] ?? myLanguageName(language);
    } catch {
      return myLanguageName(language);
    }
  };
  return {
    read: () => readMyLanguages(host),
    write: (languages: readonly string[]) => writeMyLanguages(host, languages),
    offered: Object.keys(MY_LANGUAGE_NAMES)
      .map(code => ({value: languageTag(code), label: nameOf(code)}))
      .sort((a, b) => a.label.localeCompare(b.label)),
    nameOf,
  };
}
