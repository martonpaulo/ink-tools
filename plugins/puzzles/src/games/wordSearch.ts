/**
 * Word search (#385): a language, then a difficulty, from `@ink-tools/puzzle-core`'s game, page and
 * check of straight strikes. The player strikes each listed word with one straight line; «Check»
 * rings each strike over no word of the list, and the answer strikes every word. Its strings are
 * its own.
 *
 * The language choice is the word games' one (`play/languages.ts`, #398): puzzle-core's languages,
 * each greyed out with its reason when it cannot be played.
 */
import {
  checkWordSearch,
  drawWordSearchAnswer,
  drawWordSearchCheck,
  drawWordSearchPage,
  newWordSearch,
  WORD_LANGUAGES,
  WORD_SEARCH_GAME_BANDS,
  wordSearchFromCode,
  olderWordPack,
  type WordLanguage,
  type WordSearchBand,
  type WordSearchGame,
  type WordSearchSource,
  puzzleArea,
} from '@ink-tools/puzzle-core';
import {WORD_AVOID, WORD_LISTS} from '@ink-tools/puzzle-core/word-lists';
import {playCopy} from '../play/copy';
import {languageOption} from '../play/languages';
import {drawn, type PageShape, type Puzzle, type PuzzleGame} from '../play/puzzle';

export const wordSearchCopy = {
  title: 'Word Search',
  subtitle: 'Find each listed word in the grid and strike it with one straight line',
  wrong: (count: number) => (count === 1 ? '1 strike finds no listed word; it is circled.' : `${count} strikes find no listed word; they are circled.`),
} as const;

const SOURCES = Object.fromEntries(
  WORD_LANGUAGES.map(language => [language, {list: WORD_LISTS[language], avoid: WORD_AVOID[language]}]),
) as Record<WordLanguage, WordSearchSource>;

function board(game: WordSearchGame, shape: PageShape): Puzzle {
  const {raster: page, layout} = drawWordSearchPage(game, {orientation: shape.orientation, hand: shape.hand});
  const {grid} = layout;
  return {
    code: game.code,
    page,
    check: async ink => {
      const found = checkWordSearch(game, grid, ink);
      const solved = found.wrong.length === 0 && found.missing.length === 0;
      return {picture: drawWordSearchCheck(page, grid, ink, found.wrong), wrong: found.wrong.length, unread: 0, solved};
    },
    area: () => puzzleArea(page, layout),
    answer: () => drawWordSearchAnswer(game, page, grid),
  };
}

export const WORD_SEARCH: PuzzleGame = {
  id: 'word-search',
  title: wordSearchCopy.title,
  subtitle: wordSearchCopy.subtitle,
  category: 'words',
  wrong: wordSearchCopy.wrong,
  options: [
    languageOption(),
    {
      id: 'band',
      title: playCopy.difficulty,
      choices: WORD_SEARCH_GAME_BANDS.map(value => ({value, label: playCopy.bands[value]})),
      initial: WORD_SEARCH_GAME_BANDS[0],
    },
  ],
  create: (choices, seed, shape) => {
    const language = choices.language as WordLanguage;
    return drawn(newWordSearch(seed, language, choices.band as WordSearchBand, SOURCES[language]), made => board(made, shape));
  },
  open: (code, shape) => board(wordSearchFromCode(code, SOURCES), shape),
  older: code => olderWordPack(code, WORD_LISTS),
};
