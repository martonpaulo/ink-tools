/**
 * Codeword (#399): a language, then a difficulty, from `@ink-tools/puzzle-core`'s generator, page
 * and check of the written letters. Every white cell holds a number, and one number is always one
 * letter; the player writes the letters in, and in the key's boxes as a help. Only the grid is
 * checked; letters are read best effort, and a letter not read is never marked wrong. Its strings
 * are its own.
 */
import {
  checkCodeword,
  CODEWORD_BANDS,
  CODEWORD_FOOTER,
  codewordFromCode,
  olderWordPack,
  codewordNumbered,
  drawCellCheck,
  drawCodewordAnswer,
  drawCodewordPage,
  generateCodeword,
  puzzleCode,
  type Codeword,
  type Difficulty,
  puzzleArea,
} from '@ink-tools/puzzle-core';
import {playCopy} from '../play/copy';
import {languageOption, LISTS, listOf} from '../play/languages';
import {drawn, unreadWhy, type PageShape, type Puzzle, type PuzzleGame} from '../play/puzzle';

export const codewordCopy = {
  title: 'Codeword',
  // The page's rule is a sentence; the game list's subtitles carry no full stop.
  subtitle: CODEWORD_FOOTER.rule.replace(/\.$/, ''),
} as const;

/** The grid's side: the size the generator's bands are tuned on, under 0.1 s of CPU under `--jitless` at every band (#552). */
export const CODEWORD_SIDE = 13;

function board(puzzle: Codeword, shape: PageShape): Puzzle {
  const {raster: page, layout} = drawCodewordPage(puzzle, {orientation: shape.orientation, hand: shape.hand});
  const {grid} = layout;
  const numbered = codewordNumbered(puzzle);
  return {
    code: puzzleCode(puzzle.id),
    page,
    check: async (ink, read) => {
      const found = await checkCodeword(puzzle, grid, ink, read);
      const unread = found.unread.map(cell => cell.index);
      const solved = found.wrong.length === 0 && found.empty.length === 0 && unread.length === 0;
      return {picture: drawCellCheck(page, grid, ink, found.wrong, unread, numbered), wrong: found.wrong.length, unread: unread.length, why: unreadWhy(found.unread, grid.columns), solved};
    },
    area: () => puzzleArea(page, layout),
    answer: () => drawCodewordAnswer(page, layout, puzzle),
  };
}

export const CODEWORD: PuzzleGame = {
  id: 'codeword',
  title: codewordCopy.title,
  subtitle: codewordCopy.subtitle,
  category: 'words',
  options: [
    languageOption(),
    {
      id: 'band',
      title: playCopy.difficulty,
      choices: CODEWORD_BANDS.map(value => ({value, label: playCopy.bands[value]})),
      initial: CODEWORD_BANDS[0],
    },
  ],
  create: (choices, seed, shape) => drawn(generateCodeword(seed, CODEWORD_SIDE, choices.band as Difficulty, listOf(choices.language)), made => board(made, shape)),
  open: (code, shape) => board(codewordFromCode(code, LISTS), shape),
  older: code => olderWordPack(code, LISTS),
};
