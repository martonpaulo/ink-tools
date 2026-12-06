/**
 * The My Languages section of a plugin's Settings (#726), the same in every tool that lets the
 * person choose a language (owner, 2026-12-06): the languages in the person's order, each with
 * «Move Up» and «Remove», then an «Add Language» row that opens the languages one can add. No drag,
 * as e-ink redraws each frame. The list is one file in the shared folder, so every tool follows it.
 *
 * What the list needs, such as the shared folder's permissions, is declared by the plugin in data
 * and checked first (#245): a missing piece shows as the Needs problem with its one fix, a read or
 * write that failed as the Error problem with Retry, in the section itself, as Language Packs shows
 * its own (#728), since a full view would hide the Settings around it. A list never written shows the
 * tool's own default, and the first change writes the file. ui-kit imports no adapter: the plugin
 * passes ink-core's `myLanguagesStore` and its own check.
 */
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {REMOVE_LABEL} from './controlsCopy';
import {ListRow} from './ListRow';
import {numberedSteps, RETRY_TEXT, type Problem} from './problem';
import {ActionRow, RowGroup} from './SettingRows';
import type {SettingsSection} from './SplitSettings';
import {WORKING_TEXT} from './working';

type Result<T> = {ok: true; value: T} | {ok: false; message: string};

export type MyLanguagesDeps = {
  /** The list, or `null` when the file does not exist yet. */
  read: () => Promise<Result<string[] | null>>;
  /** Writes the list; the list as stored. */
  write: (languages: readonly string[]) => Promise<Result<string[]>>;
  /** The languages one can add, by their own names, in the order the Add Language page lists them. */
  offered: readonly {value: string; label: string}[];
  /** A listed language's own name. */
  nameOf: (language: string) => string;
  /**
   * What the list needs, checked before it is read: the missing piece as a problem with its fix, or
   * `null` when nothing is missing; a check the host could not answer is a failure.
   */
  check: () => Promise<Result<Problem | null>>;
  /** The list a tool uses while the file does not exist, such as the tablet's language. */
  initial?: readonly string[];
  /** Where a failure's own message goes; the console, which the plugin log keeps, by default. */
  log?: (line: string) => void;
};

export const MY_LANGUAGES_TEXT = 'My Languages';
export const ADD_LANGUAGE_TEXT = 'Add Language';
export const MOVE_UP_TEXT = 'Move Up';
export const MY_LANGUAGES_NOTE = 'Ink Tools follows this list, in this order, wherever a tool asks for a language.';
export const NO_LANGUAGES_NOTE = 'No languages yet. Tools use the language of the tablet.';
export const ALL_ADDED_NOTE = 'Every language Ink Tools offers is in the list.';
export const NOT_READ_TEXT = 'My Languages could not be read.';
export const NOT_SAVED_TEXT = 'The change was not saved.';
/** The reasons a person reads; the host's own message, with the file's path, goes to the log. */
export const NOT_READ_REASON = 'The tablet could not read the list. The details are in the log.';
export const NOT_SAVED_REASON = 'The tablet could not write the list. The details are in the log.';

type State =
  | {kind: 'loading'}
  | {kind: 'needs'; problem: Problem}
  | {kind: 'failed'; problem: Problem}
  | {kind: 'ready'; languages: string[]; problem?: Problem};

/** A problem's sentences, for a group's note: what, why, and the steps of a fix that has no button. */
function problemNote({what, reason, fix}: Problem): string[] {
  const steps = fix !== undefined && 'steps' in fix ? numberedSteps(fix.steps) : [];
  return [what, ...(reason === undefined ? [] : [reason]), ...steps];
}

/** The list with `language` one place higher. */
export function movedUp(languages: readonly string[], language: string): string[] {
  const index = languages.indexOf(language);
  if (index <= 0) {return [...languages];}
  const next = [...languages];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return next;
}

/** The My Languages section, for a plugin's `SplitSettings`. */
export function useMyLanguagesSection(deps: MyLanguagesDeps): SettingsSection {
  const [state, setState] = useState<State>({kind: 'loading'});
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const log = (line: string) => (depsRef.current.log ?? console.log)(`My Languages: ${line}`);
  const notRead = (message: string) => {
    log(`not read: ${message}`);
    setState({kind: 'failed', problem: {what: NOT_READ_TEXT, reason: NOT_READ_REASON}});
  };
  const load = useCallback(async () => {
    const {check, read, initial = []} = depsRef.current;
    setState({kind: 'loading'});
    const checked = await check();
    if (!checked.ok) {return notRead(checked.message);}
    if (checked.value !== null) {return setState({kind: 'needs', problem: checked.value});}
    const list = await read();
    if (!list.ok) {return notRead(list.message);}
    setState({kind: 'ready', languages: list.value ?? [...initial]});
    // notRead only reads the ref and sets state, so the callback never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  /**
   * One write at a time: a press while a write runs is ignored, so a late failure never puts back a
   * list older than the one on screen. The buttons do not grey meanwhile: each redraw costs an e-ink
   * refresh, and a write takes a moment.
   */
  const saving = useRef(false);
  const save = async (languages: string[], before: string[]) => {
    if (saving.current) {return;}
    saving.current = true;
    setState({kind: 'ready', languages});
    const written = await depsRef.current.write(languages);
    if (!written.ok) {log(`not saved: ${written.message}`);}
    saving.current = false;
    setState(
      written.ok
        ? {kind: 'ready', languages: written.value}
        : {kind: 'ready', languages: before, problem: {what: NOT_SAVED_TEXT, reason: NOT_SAVED_REASON}},
    );
  };
  const base = {key: 'my-languages', label: MY_LANGUAGES_TEXT};
  if (state.kind === 'loading') {
    return {...base, content: <RowGroup>{[<ListRow key="loading" title={WORKING_TEXT} />]}</RowGroup>};
  }
  if (state.kind !== 'ready') {
    const fix = state.problem.fix;
    const action =
      state.kind === 'needs' && fix !== undefined && 'run' in fix
        ? {label: fix.label, onPress: () => Promise.resolve(fix.run()).then(load)}
        : {label: RETRY_TEXT, onPress: load};
    return {
      ...base,
      content: (
        <RowGroup note={problemNote(state.problem).slice(1)}>
          <ActionRow title={state.problem.what} action={action} />
        </RowGroup>
      ),
    };
  }
  const {languages, problem} = state;
  const {nameOf, offered} = deps;
  const addable = offered.filter(choice => !languages.includes(choice.value));
  const notes = [languages.length > 0 ? MY_LANGUAGES_NOTE : NO_LANGUAGES_NOTE, ...(problem ? problemNote(problem) : [])];
  return {
    ...base,
    content: (
      <RowGroup note={notes}>
        {languages.map((language, index) => {
          const name = nameOf(language);
          return (
            <ActionRow
              key={language}
              title={name}
              secondAction={
                index > 0
                  ? {
                      label: MOVE_UP_TEXT,
                      accessibilityLabel: `${MOVE_UP_TEXT} ${name}`,
                      onPress: () => save(movedUp(languages, language), languages),
                    }
                  : undefined
              }
              action={{
                label: REMOVE_LABEL,
                accessibilityLabel: `${REMOVE_LABEL} ${name}`,
                onPress: () => save(languages.filter(item => item !== language), languages),
              }}
            />
          );
        })}
      </RowGroup>
    ),
    pages: [
      {
        key: 'add-language',
        label: ADD_LANGUAGE_TEXT,
        // A pick adds the language and returns to the list, which shows it at its end.
        content: close => (
          <RowGroup note={addable.length === 0 ? ALL_ADDED_NOTE : undefined}>
            {addable.map(choice => (
              <ListRow
                key={choice.value}
                title={choice.label}
                onPress={() => {
                  if (saving.current) {return;}
                  close();
                  save([...languages, choice.value], languages);
                }}
              />
            ))}
          </RowGroup>
        ),
      },
    ],
  };
}

export const NEEDS_FILES_TEXT = 'My Languages needs access to files.';
export const NEEDS_FILES_REASON = 'The list is one file in the folder every Ink Tools tool shares.';
export const ALLOW_TEXT = 'Allow';

/**
 * The check of `MyLanguagesDeps`, over the shared folder's probe (sn-adapter's `probeSharedFolder`,
 * whose permissions the registry declares): a permission missing is the Needs problem, whose
 * «Allow» asks for each one; a probe that failed is a failure.
 */
export function myLanguagesCheck(
  probe: () => Promise<Result<{status: 'ready'} | {status: 'needs'; missing: string[]}>>,
  request: (permission: string) => Promise<unknown>,
): MyLanguagesDeps['check'] {
  return async () => {
    const found = await probe();
    if (!found.ok) {return {ok: false, message: found.message};}
    if (found.value.status === 'ready') {return {ok: true, value: null};}
    const {missing} = found.value;
    const allow = async () => {
      for (const permission of missing) {await request(permission);}
    };
    return {ok: true, value: {what: NEEDS_FILES_TEXT, reason: NEEDS_FILES_REASON, fix: {label: ALLOW_TEXT, run: allow}}};
  };
}
