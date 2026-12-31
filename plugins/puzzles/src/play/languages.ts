/**
 * A word game's language choice (#398): every language puzzle-core offers, each greyed out with
 * its reason when it cannot be played, from the word lists the plugin bundles. The languages and
 * their reasons are puzzle-core's (`wordLanguageOffers`), never a list written here.
 */
import {wordLanguageOffers, type WordLanguage, type WordLanguageOffer, type WordList} from '@ink-tools/puzzle-core';
import {WORD_LISTS} from '@ink-tools/puzzle-core/word-lists';
import {resolveLanguages} from '@ink-tools/ink-core/languages';
import {playCopy} from './copy';
import {offered, type PuzzleOption} from './puzzle';

/** The word lists the games read: today the bundled ones, later the installed packs (#503). */
export const LISTS: Partial<Record<WordLanguage, WordList>> = WORD_LISTS;

/** The id of a word game's language option. */
export const LANGUAGE_OPTION = 'language';

/** Why a language cannot be played, with the step that fixes it when a download does (#506). */
function unavailableText(offer: WordLanguageOffer): string | undefined {
  return offer.reason === 'no-list' ? playCopy['language.noPack'] : offer.unavailable;
}

/** The language option of a word game whose lists are `lists`. */
export function languageOption(lists: Partial<Record<WordLanguage, Pick<WordList, 'alphabet'>>> = LISTS): PuzzleOption {
  const offers = wordLanguageOffers(lists);
  const first = offers.find(offer => offer.unavailable === undefined) ?? offers[0];
  return {
    id: LANGUAGE_OPTION,
    title: playCopy.language,
    choices: offers.map(offer => ({value: offer.language, label: offer.name, ...(offer.unavailable === undefined ? {} : {unavailable: unavailableText(offer)})})),
    initial: first.language,
  };
}

/** The word list of the language `choices` names; a language with none cannot be chosen. */
export function listOf(language: string, lists: Partial<Record<WordLanguage, WordList>> = LISTS): WordList {
  const list = lists[language as WordLanguage];
  if (!list) {
    throw new RangeError(`no word list for «${language}»`);
  }
  return list;
}

/**
 * `options` with a word game's language option opening on the first of My Languages (#726) that
 * it can play, in the order `resolveLanguages()` gives; with no list, or none of its languages
 * playable, the option keeps its own first. A kept language still wins, as `recalled` puts it
 * before `initial`: it is the game's own choice, first in that order.
 */
export function preferLanguages(options: readonly PuzzleOption[], listed: readonly string[] | null): PuzzleOption[] {
  const resolved = resolveLanguages({myLanguages: listed});
  if (!resolved.ok || resolved.value.languages.length === 0) {return [...options];}
  const {languages} = resolved.value;
  return options.map(option => {
    if (option.id !== LANGUAGE_OPTION) {return option;}
    const playable = offered(option, {}).filter(choice => choice.unavailable === undefined);
    for (const tag of languages) {
      const found = playable.find(choice => choice.value === tag.split('-')[0]);
      if (found) {return {...option, initial: found.value};}
    }
    return option;
  });
}
