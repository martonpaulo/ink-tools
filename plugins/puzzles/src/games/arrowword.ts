/**
 * Arrowword (#401): a language, then a difficulty, from `@ink-tools/puzzle-core`'s generator, page and
 * check of the written letters. The clues sit in the grid's clue cells, each with an arrow to its
 * answer; letters are read best effort, and a letter not read is never marked wrong. Its strings are
 * its own.
 *
 * The clues come from the bundled clue banks until the language packs carry them (#484, #506).
 */
import {
  ARROWWORD_DIFFICULTIES,
  arrowwordAnswers,
  arrowwordFromCode,
  checkArrowword,
  drawArrowwordPage,
  drawCellAnswers,
  drawCellCheck,
  newArrowword,
  puzzleCode,
  type Arrowword,
  type Difficulty,
  type WordLanguage,
  puzzleArea,
} from '@ink-tools/puzzle-core';
import {arrowwordClueBanks} from '@ink-tools/puzzle-core/word-lists';
import {playCopy} from '../play/copy';
import {languageOption, LISTS} from '../play/languages';
import {drawn, unreadWhy, type PageShape, type Puzzle, type PuzzleGame} from '../play/puzzle';

export const arrowwordCopy = {
  title: 'Arrowword',
  rule: 'Write each answer from its clue, in the direction of its arrow.',
} as const;

const BANKS = arrowwordClueBanks();

/** The word lists of the languages that have a clue bank, for the language choice. */
const CLUE_LISTS = Object.fromEntries(Object.keys(BANKS).flatMap(language => (LISTS[language as WordLanguage] ? [[language, LISTS[language as WordLanguage]]] : [])));

function board(puzzle: Arrowword, shape: PageShape): Puzzle {
  const text = {game: arrowwordCopy.title, difficulty: playCopy.bands[puzzle.id.difficulty], rule: arrowwordCopy.rule};
  const {raster: page, layout} = drawArrowwordPage(puzzle, {orientation: shape.orientation, hand: shape.hand}, text);
  const {grid} = layout;
  return {
    code: puzzleCode(puzzle.id),
    page,
    check: async (ink, read) => {
      const found = await checkArrowword(puzzle, grid, ink, read);
      const unread = found.unread.map(cell => cell.index);
      const solved = found.wrong.length === 0 && found.empty.length === 0 && unread.length === 0;
      return {picture: drawCellCheck(page, grid, ink, found.wrong, unread), wrong: found.wrong.length, unread: unread.length, why: unreadWhy(found.unread, grid.columns), solved};
    },
    area: () => puzzleArea(page, layout),
    answer: () => drawCellAnswers(page, grid, arrowwordAnswers(puzzle)),
  };
}

export const ARROWWORD: PuzzleGame = {
  id: 'arrowword',
  title: arrowwordCopy.title,
  // The page's rule is a sentence; the game list's subtitles carry no full stop.
  subtitle: arrowwordCopy.rule.replace(/\.$/, ''),
  category: 'words',
  options: [
    // A language is offered only with its clue bank: the clues, not the word list, make the puzzle.
    languageOption(CLUE_LISTS),
    {
      id: 'band',
      title: playCopy.difficulty,
      choices: ARROWWORD_DIFFICULTIES.map(value => ({value, label: playCopy.bands[value]})),
      initial: ARROWWORD_DIFFICULTIES[0],
    },
  ],
  create: (choices, seed, shape) => drawn(newArrowword(seed, choices.band as Difficulty, BANKS[choices.language as WordLanguage]), made => board(made, shape)),
  open: (code, shape) => board(arrowwordFromCode(code, BANKS), shape),
};
