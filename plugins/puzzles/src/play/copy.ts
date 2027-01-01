import {SHARED_PACKS_LABEL} from '@ink-tools/ui-kit/controlsCopy';

/** The strings every game view shares (#386); each game keeps its own beside it. English only (#93). */
export const playCopy = {
  /**
   * The choices' titles say they are the new puzzle's, so «Size» and «Difficulty» beside «This Page» never
   * read as describing the puzzle on screen, whose row names its own size and band (#545), and never
   * promise a new page when Place is «This Page»; title case as every row title (D160, D165, #697).
   */
  difficulty: 'New Puzzle Difficulty',
  /** A word game's language choice (#398). */
  language: 'Language',
  /**
   * A language with no word list installed: the reason and the one step that fixes it, as its
   * pack is downloaded in Lasso Actions' Language Packs (#506, #728).
   */
  'language.noPack': `No language pack is installed. Download it in Lasso Actions > Settings > ${SHARED_PACKS_LABEL}.`,
  /** A game of several grid sizes: the choice's title and each size's label. */
  size: 'New Puzzle Size',
  sizeLabel: (size: number) => playCopy.gridLabel(size, size),
  /** A grid's columns and rows, for a puzzle whose page names both. */
  gridLabel: (width: number, height: number) => `${width} x ${height}`,
  bands: {easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert'} as Record<string, string>,
  'new.caption': 'New Puzzle',
  'new.add': 'Add Page',
  /** On «This Page» no page is added, so the button says what it does (D169, #697). */
  'new.addThis': 'Add Puzzle',
  'new.note': 'The puzzle goes on a new page after this one, as its background, so erasing never erases the grid.',
  'new.noteBoard': 'The board goes on a new page after this one, as its background, so erasing never erases the board.',
  /** On «This Page», the same notes for the current empty page (#662). */
  'new.noteThis': 'The puzzle goes on this empty page, as its background, so erasing never erases the grid.',
  'new.noteBoardThis': 'The board goes on this empty page, as its background, so erasing never erases the board.',
  /** Where the new puzzle goes, in the owner's words (#662). */
  'place.title': 'Place',
  'place.after': 'New Page After',
  'place.this': 'This Page',
  /** Why «This Page» cannot be picked on a page that holds ink, an element or a puzzle. */
  'place.notEmpty': 'Only on an empty page',
  /** Why «This Page» cannot be picked when the page could not be read. */
  'place.unread': 'Puzzles could not read this page',
  'here.caption': 'Puzzle on This Page',
  // An empty page the tablet gave an earlier puzzle page's background when it was added (#663).
  'copy.title': (page: number) => `Empty Copy of Page ${page}`,
  'copy.subtitle': (page: number) => `Make Blank gives this page the note's own background. The puzzle stays on page ${page}.`,
  'copy.blank': 'Make Blank',
  'here.check': 'Check',
  /** The row under the page's puzzle when Puzzles opened on it, to the game list for another game (#601). */
  'here.others': 'Other Games',
  'here.answer': 'Show Solution',
  /** The press beside «Check» that circles one cell and names the reasoning for it (#661). */
  'here.hint': 'Hint',
  'hint.title': 'Hint',
  /** Added after «Check»'s words when «Hint» found entries to fix first: a step built on them could be wrong. */
  'hint.fixFirst': 'Fix these first, then press Hint again.',
  /** «Hint»'s words for entries it could not read, which ask for «Hint» again, not «Check». */
  'hint.unread': (count: number) =>
    count === 1 ? 'Puzzles could not read 1 entry, which has a dashed circle.' : `Puzzles could not read ${count} entries, which have dashed circles.`,
  /** Under «Solved» when «Hint» finds the page solved (#753). */
  'hint.solved': 'There is nothing left to find.',
  'hint.stuck': 'No step can be found from here without guessing. Show Solution shows the answer.',
  /** The wait while a press makes the page's puzzle again from its code, seconds for a large one on the tablet (#595). */
  'here.preparing': 'Preparing the puzzle…',
  /** The titles of the two pictures the view shows. */
  'verdict.title': 'Checked Page',
  /** The title of the solved screen, after «Check» or «Hint» (#753, D184 A). */
  'solved.title': 'Solved',
  /** The solved screen's page picture, for a screen reader (#753). */
  'solved.picture': 'The checked page',
  'answer.title': 'Solution',
  'here.newer': 'A newer Puzzles made this page. Update Puzzles to check it or see its solution.',
  /** A word page made from another version of its word pack, whose words are gone (#1053). */
  'here.olderPack': 'Made with an older word pack. Its words are no longer installed, so this page cannot be checked or solved.',
  // «an Arrowword»: the article follows the game name's first letter (#401).
  'here.none': (game: string) => `This page has no ${game}. Open ${/^[AEIOU]/i.test(game) ? 'an' : 'a'} ${game} page to check it or see its solution.`,
  /** The row of the page's puzzle: its game, its size when the game offers sizes (#545), its difficulty; then its code. */
  'here.title': (game: string, band: string, size?: string) => (size === undefined ? `${game}, ${band}` : `${game}, ${size}, ${band}`),
  /** A solved page's note, under «Solved» (#819): success, never the open page's «so far». */
  'verdict.solved': 'Everything is right. Well done.',
  'verdict.open': 'Nothing is wrong so far.',
  'verdict.wrong': (count: number) => (count === 1 ? '1 mistake is circled.' : `${count} mistakes are circled.`),
  /** Added after the verdict when some entries could not be read. */
  'verdict.unread': (count: number) =>
    count === 1
      ? 'Puzzles could not read 1 entry, which has a dashed circle. Write it again, go back, then press Check.'
      : `Puzzles could not read ${count} entries, which have dashed circles. Write them again, go back, then press Check.`,
  /**
   * The unread note of a game answered with a shade, a dot or a cross (#384): it says how to mark, as
   * «Write it again» cannot. All the ink in a cell is read together, so the old mark is erased first.
   */
  'verdict.unreadMark': (count: number) =>
    count === 1
      ? 'Puzzles could not read 1 cell, which has a dashed circle. Erase it, then shade it fully or put a dot or a cross in it. Then go back and press Check.'
      : `Puzzles could not read ${count} cells, which have dashed circles. Erase them, then shade each fully or put a dot or a cross in it. Then go back and press Check.`,
  /** The notes of a game whose «Check» frames a cell instead of circling it, as its own marks are rings (#393). */
  'verdict.wrongFramed': (count: number) => (count === 1 ? '1 mistake has a square around it.' : `${count} mistakes have squares around them.`),
  'verdict.unreadFramed': (count: number) =>
    count === 1
      ? 'Puzzles could not read 1 cell, which has a dashed square. Erase it, then shade it fully or put a dot or a cross in it. Then go back and press Check.'
      : `Puzzles could not read ${count} cells, which have dashed squares. Erase them, then shade each fully or put a dot or a cross in it. Then go back and press Check.`,
  'answer.note': 'Only Puzzles shows the solution. Your note does not change.',
  /** The Error states of a game view. */
  'error.here': 'Puzzles could not read this page.',
  'error.add': 'Puzzles could not add the page.',
  'error.blank': 'Puzzles could not make this page blank.',
  'error.blankHint': 'A page with writing on it stays as it is. Press Retry to read the page again.',
  'error.check': 'Puzzles could not check this page.',
  'error.make': 'Puzzles could not set up the puzzle on this page.',
  'error.makeHint': 'Press Retry. If it fails again, add a new page of this game.',
  'error.hereHint': 'Make sure a note is open, then press Retry.',
  'error.hint': 'Press Retry. If it fails again, close Puzzles and open it again.',
} as const;
