/**
 * Crossword with clues (#400): a language, a size, then a difficulty, from `@ink-tools/puzzle-core`'s
 * generator, page and check of the written letters. The clues are printed below the grid; letters
 * are read best effort, and a letter not read is never marked wrong. Its strings are its own.
 *
 * The clues come from the bundled clue banks until the language packs carry them (#484, #503).
 */
import {
  checkCrossword,
  CROSSWORD_BANDS,
  CROSSWORD_LIMITS,
  CROSSWORD_PAGE_MAX_SIDE,
  crosswordAnswers,
  crosswordFromCode,
  olderWordPack,
  crosswordNumbered,
  drawCellAnswers,
  drawCellCheck,
  drawCrosswordPage,
  generateCrossword,
  puzzleCode,
  type Crossword,
  type Difficulty,
  type WordLanguage,
  puzzleArea,
} from '@ink-tools/puzzle-core';
import {CLUE_BANKS} from '@ink-tools/puzzle-core/word-lists';
import {playCopy} from '../play/copy';
import {languageOption, LISTS} from '../play/languages';
import {drawn, unreadWhy, type PageShape, type Puzzle, type PuzzleGame} from '../play/puzzle';

export const crosswordCopy = {
  title: 'Crossword',
  rule: 'Read each clue and write its answer in the grid, across or down.',
  across: 'Across',
  down: 'Down',
} as const;

/** The word lists of the languages that have a clue bank, for the language choice. */
const CLUE_LISTS = Object.fromEntries(Object.keys(CLUE_BANKS).flatMap(language => (LISTS[language as WordLanguage] ? [[language, LISTS[language as WordLanguage]]] : [])));

/** Every side from the smallest to the largest whose page fits either orientation. */
const SIDES = Array.from({length: CROSSWORD_PAGE_MAX_SIDE - CROSSWORD_LIMITS.minSide + 1}, (_, i) => CROSSWORD_LIMITS.minSide + i);
/** The side picked first: the largest the game offered before its clues could sit beside the grid (#400). */
const FIRST_SIDE = 9;

function board(puzzle: Crossword, shape: PageShape): Puzzle {
  const text = {game: crosswordCopy.title, difficulty: playCopy.bands[puzzle.id.difficulty], rule: crosswordCopy.rule, across: crosswordCopy.across, down: crosswordCopy.down};
  const {raster: page, layout} = drawCrosswordPage(puzzle, {orientation: shape.orientation, hand: shape.hand}, text);
  const {grid} = layout;
  const numbered = crosswordNumbered(puzzle);
  return {
    code: puzzleCode(puzzle.id),
    page,
    check: async (ink, read) => {
      const found = await checkCrossword(puzzle, grid, ink, read);
      const unread = found.unread.map(cell => cell.index);
      const solved = found.wrong.length === 0 && found.empty.length === 0 && unread.length === 0;
      return {picture: drawCellCheck(page, grid, ink, found.wrong, unread, numbered), wrong: found.wrong.length, unread: unread.length, why: unreadWhy(found.unread, grid.columns), solved};
    },
    area: () => puzzleArea(page, layout),
    answer: () => drawCellAnswers(page, grid, crosswordAnswers(puzzle), numbered),
  };
}

export const CROSSWORD: PuzzleGame = {
  id: 'crossword',
  title: crosswordCopy.title,
  // The page's rule is a sentence; the game list's subtitles carry no full stop.
  subtitle: crosswordCopy.rule.replace(/\.$/, ''),
  category: 'words',
  options: [
    // A language is offered only with its clue bank: the clues, not the word list, make the puzzle.
    languageOption(CLUE_LISTS),
    {
      id: 'size',
      title: playCopy.size,
      choices: SIDES.map(side => ({value: String(side), label: playCopy.sizeLabel(side)})),
      initial: String(FIRST_SIDE),
    },
    {
      id: 'band',
      title: playCopy.difficulty,
      choices: CROSSWORD_BANDS.map(value => ({value, label: playCopy.bands[value]})),
      initial: CROSSWORD_BANDS[0],
    },
  ],
  create: (choices, seed, shape) => drawn(generateCrossword(seed, Number(choices.size), choices.band as Difficulty, CLUE_BANKS[choices.language as WordLanguage]), made => board(made, shape)),
  open: (code, shape) => board(crosswordFromCode(code, CLUE_BANKS), shape),
  older: code => olderWordPack(code, CLUE_BANKS),
};
