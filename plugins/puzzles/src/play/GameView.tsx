/**
 * One game's view (#386), the same for every game: its choices and «Add Page», which puts a new
 * puzzle on a page after the current one; and, on a page the game made, «Check», which marks the
 * mistakes in the ink, and «Show Solution», both shown here only, so the note never gets the answer.
 * A pass-and-play board (#402) has no `open`: its view is the choices and «Add Page» alone.
 * Every control comes from ui-kit (#273); a failure stays on screen as its Error with Retry (#245).
 * Each of those presses reads the page on screen again, never the read the view kept: the view
 * outlives a close, and the page can turn before the next press (device round, #542).
 * The view opens on the game's last choices, kept by each «Add Page» (#569). It makes a page's
 * puzzle again from its code only when «Check» or «Show Solution» needs it, under «Preparing the
 * puzzle…», and keeps it: a code no seed bank holds takes seconds on the tablet, and a view held by
 * that work showed no control to press (#595).
 * A game whose solver gives one named step adds «Hint» beside «Check» (#661): it reads the ink as
 * «Check» does and circles one cell with a line naming the reasoning, or shows the mistakes to fix
 * first; like «Show Solution», it shows here only and never changes the note.
 * A page the tablet gave an earlier puzzle page's background when it was added, still empty, shows
 * «Empty Copy of Page N» with «Make Blank», which puts a page of the note's own template in its
 * place (#663, D166 A): no plugin call stops the copy, and a page with ink is never offered.
 */
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {
  ActionRow,
  Button,
  Chevron,
  ChoiceList,
  ErrorView,
  ListRow,
  LoadingView,
  TopMediaFrame,
  metrics,
  PagedColumn,
  RowGroup,
  shared,
  SolvedView,
  TitleBar,
  useBackKey,
  type Problem,
} from '@ink-tools/ui-kit';
import {cropRaster, encodePng, knownPageLayout, pageCodeParts, parsePuzzleCode, placedPageCode, seedFromNumber, toBase64, withPageLayout, type Raster} from '@ink-tools/puzzle-core';
import type {Game, GameViewProps} from '../games';
import {playCopy} from './copy';
import {devicePages, type Here, type PagePorts} from './pages';
import {myLanguagesStore} from '@ink-tools/ink-core/languages';
import {deviceKept, deviceTextFiles, type KeptChoices} from './kept';
import {LANGUAGE_OPTION, preferLanguages} from './languages';
import {placeOf, placeOption, type PageFill} from './place';
import {clock, offered, stepTimes, recalled, settle, type Choices, type GamePage, type Hint, type PageShape, type Puzzle, type PuzzleGame, type PuzzleOption, type Verdict} from './puzzle';

/** A fresh seed for each new puzzle: 40 bits, eight characters of the code's alphabet. */
const SEED_RANGE = 2 ** 40;
const freshSeed = () => seedFromNumber(Math.floor(Math.random() * SEED_RANGE));

/** shortcut: every page is laid out for the right hand; add the choice when a player asks for it. */
const HAND = 'right' as const;

export type GameViewDeps = {
  pages?: PagePorts;
  seed?: () => string;
  kept?: KeptChoices;
  /** Reads My Languages (#726); tests pass a fake. */
  myLanguages?: () => Promise<{ok: true; value: string[] | null} | {ok: false; message: string}>;
};

/** My Languages as the tablet holds it. */
const deviceMyLanguages = () => myLanguagesStore(deviceTextFiles()).read();

/**
 * The puzzle a page holds, by its background's name: `made` once a press made it from its code,
 * which `make` does once and keeps (#595).
 */
type PageBoard = {code: string; made: () => Puzzle | null; make: () => Puzzle};

type Screen =
  /** `quiet` while the view starts from the page the Puzzles view read: a wait that short shows no mark (#601). */
  | {kind: 'reading'; quiet?: boolean}
  /** `copyOf`, from 0: the page whose puzzle this empty page copies (#663). */
  /** `older`: a word page made from another word pack than the one installed, offered no «Check» (#1053). */
  | {kind: 'ready'; board: PageBoard | null; newer?: boolean; older?: boolean; copyOf?: number}
  | {kind: 'working'; text?: string}
  | {kind: 'verdict'; board: PageBoard; verdict: Verdict}
  | {kind: 'answer'; board: PageBoard; picture: Raster}
  | {kind: 'hint'; board: PageBoard; picture: Raster; note: string; solved?: boolean}
  | {kind: 'error'; problem: Problem; retry: () => void};

const shapeOf = (here: Here): PageShape => ({orientation: here.orientation, hand: HAND});

/**
 * The puzzle a page's background name holds, laid out as that page was printed: a page made before
 * a layout change keeps its grid where its picture has it, so «Check» reads its ink there (#553).
 */
export function openPage(open: NonNullable<PuzzleGame['open']>, name: string, here: Here): Puzzle {
  const {code, version} = pageCodeParts(name);
  return {...withPageLayout(version, () => open(code, shapeOf(here))), code: name};
}

/** The puzzle the page named `name` holds, made on the first `make` and kept (#595). */
function pageBoard(open: NonNullable<PuzzleGame['open']>, name: string, here: Here): PageBoard {
  let made: Puzzle | null = null;
  return {
    code: name,
    made: () => made,
    make: () => {
      if (made === null) {made = openPage(open, name, here);}
      return made;
    },
  };
}

/**
 * The size «This Page» names (#545), read from the page's code so the row needs no puzzle made:
 * `7 x 7` for a square, `10 x 15` for columns by rows, then the game's own extra (`2 stars`); none for a game with no size choice.
 */
function sizeOf(game: PuzzleGame, name: string): string | undefined {
  if (!game.options.some(option => option.id === 'size')) {return undefined;}
  const token = parsePuzzleCode(pageCodeParts(name).code).size;
  const [, width, height] = /^(\d+)(?:X(\d+))?/.exec(token) ?? [];
  if (width === undefined) {return undefined;}
  const label = height === undefined || height === width ? playCopy.sizeLabel(Number(width)) : playCopy.gridLabel(Number(width), Number(height));
  const extra = game.sizeExtra?.(token);
  return extra === undefined ? label : `${label}, ${extra}`;
}

/** «Check»'s words for a verdict: solved, nothing wrong so far, or the mistakes, then the entries it could not read in `unread`'s words. */
function verdictLine(game: PuzzleGame, verdict: Verdict, unread = game.unread ?? playCopy['verdict.unread']): string {
  const found = verdict.solved
    ? playCopy['verdict.solved']
    : verdict.wrong === 0
      ? playCopy['verdict.open']
      : (game.wrong ?? playCopy['verdict.wrong'])(verdict.wrong);
  return verdict.unread === 0 ? found : `${found} ${unread(verdict.unread)}`;
}

/**
 * The hint screen's picture and line: the mistakes «Check» marks, to fix before pressing «Hint»
 * again, with no word that sends the player to «Check»; or the hint's own note (#661).
 */
function hintShown(game: PuzzleGame, hint: Hint): {picture: Raster; note: string; solved?: boolean} {
  if (hint.kind === 'note') {return {picture: hint.picture, note: hint.note};}
  if (hint.kind === 'solved') {return {picture: hint.picture, note: playCopy['hint.solved'], solved: true};}
  const {verdict} = hint;
  // The marks alone, as «Nothing is wrong so far.» would contradict them when only unread entries are marked.
  const marks = verdict.wrong === 0 ? playCopy['hint.unread'](verdict.unread) : verdictLine(game, verdict, playCopy['hint.unread']);
  return {picture: verdict.picture, note: `${marks} ${playCopy['hint.fixFirst']}`};
}

/** Lets the Loading view draw before a long synchronous step, such as drawing a page. */
const nextFrame = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/**
 * A view's first frame while a short read runs: its title bar alone, with no loading mark, as a
 * wait under 300 ms shows none, and each frame costs an e-ink refresh (#601).
 */
export function Opening({title, onClose}: {title: string; onClose: () => void}): React.JSX.Element {
  useBackKey(onClose);
  return (
    <View style={shared.screen}>
      <TitleBar title={title} onClose={onClose} />
    </View>
  );
}

export function GameView({
  game,
  onBack,
  onClose,
  opened,
  pages: given,
  seed = freshSeed,
  kept: givenKept,
  myLanguages = deviceMyLanguages,
}: GameViewProps & GameViewDeps & {game: PuzzleGame}): React.JSX.Element {
  const pages = useMemo(() => given ?? devicePages(), [given]);
  const kept = useMemo(() => givenKept ?? deviceKept(), [givenKept]);
  const [screen, setScreen] = useState<Screen>({kind: 'reading', quiet: opened !== undefined});
  // Whether the page on screen is empty, so «This Page» can take the new puzzle (#662).
  const [fill, setFill] = useState<PageFill>('full');
  const options = useMemo(() => [...game.options, placeOption(fill)], [game.options, fill]);
  // The kept «This Page» is recalled as offered, so an empty page opens on it; what the view shows,
  // adds and keeps is `settled`, which reads «New Page After» on a page with content, so an Add Page
  // there keeps «New Page After».
  const [choices, setChoices] = useState<Choices>(() => recalled([...game.options, placeOption('empty')], null));
  const settled = useMemo(() => settle(options, choices), [options, choices]);

  const failed = useCallback(
    (what: string, retry: () => void, why: string) => {
      pages.log(`${game.id}: ${what}: ${why}`);
      // Only a page that cannot be read points at the note; another failure has no known cause.
      const reason =
        what === playCopy['error.here']
          ? playCopy['error.hereHint']
          : what === playCopy['error.make']
            ? playCopy['error.makeHint']
            : what === playCopy['error.blank']
              ? playCopy['error.blankHint']
              : playCopy['error.hint'];
      setScreen({kind: 'error', problem: {what, reason}, retry});
    },
    [game.id, pages],
  );

  /** Whether the page named `name` is this game's, made from another word pack than the installed one (#1053). */
  const olderPack = useCallback(
    (name: string): boolean => {
      try {
        const {code} = pageCodeParts(name);
        return parsePuzzleCode(code).game === game.id && game.older?.(code) === true;
      } catch {
        return false;
      }
    },
    [game],
  );

  /**
   * The page named `name` as this game's, or null with a log line when another game or none made it,
   * or when its word pack is gone, so the page is never checked against other words (#1053).
   */
  const boardOf = useCallback(
    (name: string, here: Here): PageBoard | null => {
      if (!game.open) {return null;}
      if (olderPack(name)) {
        pages.log(`${game.id}: ${name} was made with an older word pack`);
        return null;
      }
      try {
        if (parsePuzzleCode(pageCodeParts(name).code).game === game.id) {return pageBoard(game.open, name, here);}
      } catch {
        // A background no game made: its name is no puzzle code.
      }
      pages.log(`${game.id}: ${name} is not a ${game.id} page`);
      return null;
    },
    [game, olderPack, pages],
  );

  /**
   * Shows the page whose background is named `name`, and its puzzle when this game made it; a page of
   * this game that is an empty copy of an earlier one offers «Make Blank» (#663).
   */
  const show = useCallback(
    async (here: Here, name: string | null) => {
      // A page drawn by a layout this Puzzles does not know says so, not that it holds no puzzle.
      const newer = name !== null && !knownPageLayout(name);
      // The puzzle itself is made only when a press needs it, so «Check» shows at once (#595).
      const board = name !== null && !newer ? boardOf(name, here) : null;
      const older = name !== null && !newer && olderPack(name);
      // A copy that cannot be read only offers nothing, never fails the view.
      const copy = board ? await pages.copyOf(here) : null;
      if (copy && !copy.ok) {pages.log(`${game.id}: page ${here.page} not read as a copy: ${copy.message}`);}
      const copyOf = copy?.ok && copy.value !== null ? copy.value : undefined;
      if (copyOf !== undefined) {pages.log(`${game.id}: page ${here.page} is an empty copy of page ${copyOf}`);}
      setScreen({kind: 'ready', board, newer, older, copyOf});
    },
    [boardOf, game.id, olderPack, pages],
  );

  /** Reads the current page, and the puzzle on it when this game made it. */
  const read = useCallback(async () => {
    setScreen({kind: 'reading'});
    const retry = () => {
      read();
    };
    const here = await pages.here();
    if (!here.ok) {return failed(playCopy['error.here'], retry, here.message);}
    // The page only: a note's name can be personal, and logs keep no personal data.
    pages.log(`${game.id}: on page ${here.value.page}`);
    const code = await pages.codeOf(here.value);
    if (!code.ok) {return failed(playCopy['error.here'], retry, code.message);}
    // A page that cannot be read as empty only keeps «This Page» back, never fails the view (#662).
    const blank = code.value === null ? await pages.empty(here.value) : null;
    if (blank && !blank.ok) {pages.log(`${game.id}: page ${here.value.page} not read as empty: ${blank.message}`);}
    setFill(blank === null ? 'full' : !blank.ok ? 'unread' : blank.value ? 'empty' : 'full');
    await show(here.value, code.value);
  }, [failed, game, pages, show]);

  useEffect(() => {
    // The page files an earlier Add Page left, as its insert ended this JavaScript before it could.
    pages.clear();
    // The game's last choices first, so the view never shows its defaults and then changes (#569).
    // A word game also reads My Languages, for the language it opens on when none is kept (#726).
    const listed = game.options.some(option => option.id === LANGUAGE_OPTION) ? myLanguages() : Promise.resolve(null);
    Promise.all([kept.recall(game.id), listed]).then(([last, languages]) => {
      if (!last.ok) {
        pages.log(`${game.id}: the last choices were not read, so the defaults show: ${last.message}`);
      }
      if (languages && !languages.ok) {
        pages.log(`${game.id}: My Languages was not read, so the first playable language shows: ${languages.message}`);
      }
      const preferred = preferLanguages([...game.options, placeOption('empty')], languages?.ok ? languages.value : null);
      setChoices(recalled(preferred, last.ok ? last.value : null));
      // The page the Puzzles view read a moment ago, as it opened on it, is not read again (#601).
      if (opened) {
        show(opened.here, opened.name);
      } else {
        read();
      }
    });
  }, [game, kept, myLanguages, opened, pages, read, show]);

  /**
   * The page on screen now and its puzzle of this game: `board` when the page still holds it, else
   * the puzzle the page holds now, so the press acts on the page the person sees. A page with no
   * puzzle of this game shows instead, and this answers null, so a check or a solution never belongs
   * to another page (#542).
   */
  const onScreen = useCallback(
    async (board: PageBoard, retry: () => void): Promise<{here: Here; board: PageBoard} | null> => {
      const here = await pages.here();
      if (!here.ok) {
        failed(playCopy['error.here'], retry, here.message);
        return null;
      }
      const code = await pages.codeOf(here.value);
      if (!code.ok) {
        failed(playCopy['error.here'], retry, code.message);
        return null;
      }
      if (code.value === board.code) {return {here: here.value, board};}
      pages.log(`${game.id}: page ${here.value.page} holds ${code.value ?? 'no puzzle'}, not ${board.code}`);
      const now = code.value !== null && knownPageLayout(code.value) ? boardOf(code.value, here.value) : null;
      if (now) {return {here: here.value, board: now};}
      read();
      return null;
    },
    [boardOf, failed, game.id, pages, read],
  );

  /**
   * The board's puzzle: kept, or made now from its code under «Preparing the puzzle…», which a code
   * no bank holds keeps on screen for seconds on the tablet; the time goes to the log (#595). A code
   * that makes no puzzle of this game says so on the Error view, never as a page holding none.
   */
  const prepared = useCallback(
    async (board: PageBoard): Promise<Puzzle | null> => {
      const ready = board.made();
      if (ready) {return ready;}
      setScreen({kind: 'working', text: playCopy['here.preparing']});
      await nextFrame();
      const started = Date.now();
      try {
        const puzzle = board.make();
        pages.log(`${game.id}: opened ${board.code} in ${Date.now() - started} ms`);
        return puzzle;
      } catch (error) {
        failed(playCopy['error.make'], () => {
          read();
        }, `${board.code} is not a ${game.id} page: ${String(error)}`);
        return null;
      }
    },
    [failed, game.id, pages, read],
  );

  const add = useCallback(
    async () => {
      const retry = () => {
        add();
      };
      setScreen({kind: 'working'});
      // The page on screen now, not the one the view opened on (#542), read while the frame that
      // says so draws: the reads are calls to the tablet, so the wait screen and they overlap (#602).
      const reading = clock();
      const [here] = await Promise.all([pages.here(), nextFrame()]);
      pages.log(`${game.id}: page read ${Math.round(clock() - reading)} ms`);
      if (!here.ok) {return failed(playCopy['error.here'], retry, here.message);}
      // «This Page» was offered for the page the view read; the page may have turned or been written
      // on since. Not empty now, the view reads the page again, so its Place shows what it allows,
      // instead of an Error whose Retry would fail the same way (#662 review).
      const place = placeOf(settled);
      if (place === 'this') {
        const blank = await pages.empty(here.value);
        if (!blank.ok || !blank.value) {
          pages.log(`${game.id}: page ${here.value.page} is no longer empty, so it is read again`);
          return read();
        }
      }
      let board: GamePage;
      let png: Uint8Array;
      const started = clock();
      let made: number;
      try {
        const created = game.create(settled, seed(), shapeOf(here.value));
        // Its background's name says the layout it is drawn by, so the page opens by it later (#553).
        board = {...created, code: placedPageCode(created.code)};
        made = clock();
        png = encodePng(board.page);
      } catch (error) {
        return failed(playCopy['error.add'], retry, String(error));
      }
      // Each step's time apart, so a device round reads drawing and encoding without the generator (#379).
      pages.log(`${game.id}: ${addTimes(board, made - started, clock() - made)}`);
      // The view closes first: the note reload of a successful insert can end this JavaScript, and a
      // view left open then stays frozen on Loading over a dead bridge (device round, #386). The note
      // shows the new page after the current one; only a failure opens the view again, on its Error.
      pages.log(`${game.id}: adding ${board.code} ${place === 'this' ? 'on' : 'after'} page ${here.value.page}`);
      // Kept before the insert, whose note reload can end this JavaScript; a failure only logs (#569).
      const keptNow = await kept.keep(game.id, settled);
      if (!keptNow.ok) {pages.log(`${game.id}: the choices were not kept: ${keptNow.message}`);}
      await pages.hide();
      const inserted = await pages.insert(here.value, board.code, png, place);
      if (!inserted.ok) {
        await pages.show();
        return failed(playCopy['error.add'], retry, inserted.message);
      }
      pages.log(`${game.id}: added ${board.code}`);
      onBack();
    },
    [failed, game, kept, onBack, pages, read, seed, settled],
  );

  /**
   * «Make Blank» (#663): the page on screen now, made blank when it is still an empty copy. The view
   * closes first, as for «Add Page»; only a failure opens it again, on its Error.
   */
  const makeBlank = useCallback(async () => {
    const retry = () => {
      makeBlank();
    };
    setScreen({kind: 'working'});
    const here = await pages.here();
    if (!here.ok) {return failed(playCopy['error.here'], retry, here.message);}
    pages.log(`${game.id}: making page ${here.value.page} blank`);
    await pages.hide();
    const made = await pages.blank(here.value);
    if (!made.ok) {
      await pages.show();
      return failed(playCopy['error.blank'], () => {
        read();
      }, made.message);
    }
    onBack();
  }, [failed, game.id, onBack, pages, read]);

  /**
   * The page on screen, its puzzle and its ink, read for a press of «Check» or «Hint» named `press`,
   * then `use` of them; a failure shows its Error with `retry`.
   */
  const readInk = useCallback(
    async <T,>(
      shown: PageBoard,
      press: string,
      retry: () => void,
      use: (puzzle: Puzzle, ink: Parameters<Puzzle['check']>[0], read: Parameters<Puzzle['check']>[1]) => Promise<T>,
    ): Promise<{board: PageBoard; puzzle: Puzzle; found: T} | null> => {
      // One wait screen per press: «Preparing the puzzle…» at once when its puzzle is still to make.
      setScreen({kind: 'working', text: shown.made() ? undefined : playCopy['here.preparing']});
      pages.log(`${game.id}: ${press} pressed on ${shown.code}`);
      // Each step's time, so a device round reads where the seconds go (#570).
      const times = stepTimes();
      const now = await onScreen(shown, retry);
      if (!now) {return null;}
      times.step('page');
      const {here, board} = now;
      const puzzle = await prepared(board);
      if (!puzzle) {return null;}
      times.step('puzzle');
      const ink = await pages.ink(here);
      if (!ink.ok) {
        failed(playCopy['error.check'], retry, ink.message);
        return null;
      }
      times.step('ink');
      // What the tablet read at each call, in order, so a device round names a misread letter (#398).
      const reads: string[] = [];
      const recognize = async (elements: object[]) => {
        const start = clock();
        const text = await pages.read(here, elements);
        times.read(clock() - start);
        const strokes = `${elements.length} ${elements.length === 1 ? 'stroke' : 'strokes'}`;
        reads.push(text.ok ? `«${text.text ?? ''}» (${strokes})` : `failed: ${text.message} (${strokes})`);
        return text;
      };
      try {
        const found = await use(puzzle, ink.value, recognize);
        times.step(press);
        pages.log(`${game.id}: ${press} ${board.code} timed: ${times.line()}`);
        if (reads.length > 0) {pages.log(`${game.id}: ${press} ${board.code} reads: ${reads.join(', ')}`);}
        return {board, puzzle, found};
      } catch (error) {
        failed(playCopy['error.check'], retry, String(error));
        return null;
      }
    },
    [failed, game.id, onScreen, pages, prepared],
  );

  const check = useCallback(
    async (shown: PageBoard) => {
      const done = await readInk(shown, 'check', () => check(shown), (puzzle, ink, recognize) => puzzle.check(ink, recognize));
      if (!done) {return;}
      const {board, puzzle, found} = done;
      pages.log(`${game.id}: checked ${board.code}: ${found.wrong} wrong, solved ${found.solved}`);
      for (const line of found.why ?? []) {pages.log(`${game.id}: unread ${line}`);}
      // The puzzle area only, so it shows larger than the whole page did (#819).
      const verdict = {...found, picture: cropRaster(found.picture, puzzle.area())};
      setScreen({kind: 'verdict', board, verdict});
    },
    [game.id, pages, readInk],
  );

  const hint = useCallback(
    async (shown: PageBoard) => {
      const done = await readInk(shown, 'hint', () => hint(shown), (puzzle, ink, recognize) => {
        if (!puzzle.hint) {throw new Error(`${game.id} sets hints but its puzzle gives none`);}
        return puzzle.hint(ink, recognize);
      });
      if (!done) {return;}
      const {board, found} = done;
      // The kind only: the note names a value, and the log keeps no answer.
      pages.log(`${game.id}: hint on ${board.code}: ${found.kind === 'mistakes' ? `${found.verdict.wrong} wrong, ${found.verdict.unread} unread` : found.kind}`);
      setScreen({kind: 'hint', board, ...hintShown(game, found)});
    },
    [game, pages, readInk],
  );

  const answer = useCallback(
    async (shown: PageBoard) => {
      const retry = () => {
        answer(shown);
      };
      setScreen({kind: 'working', text: shown.made() ? undefined : playCopy['here.preparing']});
      await nextFrame();
      const times = stepTimes();
      const now = await onScreen(shown, retry);
      if (!now) {return;}
      times.step('page');
      const puzzle = await prepared(now.board);
      if (!puzzle) {return;}
      times.step('puzzle');
      const picture = puzzle.answer();
      times.step('draw');
      pages.log(`${game.id}: answer ${now.board.code} timed: ${times.line()}`);
      setScreen({kind: 'answer', board: now.board, picture});
    },
    [game.id, onScreen, pages, prepared],
  );

  switch (screen.kind) {
    case 'reading':
      return screen.quiet ? <Opening title={game.title} onClose={onClose} /> : <LoadingView title={game.title} onClose={onClose} />;
    case 'working':
      return <LoadingView title={game.title} text={screen.text} onClose={onClose} />;
    case 'error':
      return <ErrorView title={game.title} problem={screen.problem} onRetry={screen.retry} onBack={onBack} onClose={onClose} />;
    case 'verdict': {
      const back = () => setScreen({kind: 'ready', board: screen.board});
      const note = verdictLine(game, screen.verdict);
      // The page's actions stay over the checked page, so «Check» reads it again from here (owner, 2026-12-10, #819).
      const actions = <PuzzleActions game={game} board={screen.board} onCheck={check} onHint={hint} onAnswer={answer} />;
      return screen.verdict.solved ? (
        <Solved note={note} raster={screen.verdict.picture} onBack={back} onClose={onClose} />
      ) : (
        <Picture title={playCopy['verdict.title']} note={note} raster={screen.verdict.picture} actions={actions} onBack={back} onClose={onClose} />
      );
    }
    case 'hint': {
      const back = () => setScreen({kind: 'ready', board: screen.board});
      return screen.solved ? (
        <Solved note={screen.note} raster={screen.picture} onBack={back} onClose={onClose} />
      ) : (
        <Picture title={playCopy['hint.title']} note={screen.note} raster={screen.picture} onBack={back} onClose={onClose} />
      );
    }
    case 'answer': {
      const back = () => setScreen({kind: 'ready', board: screen.board});
      return (
        <Picture title={playCopy['answer.title']} note={playCopy['answer.note']} raster={screen.picture} onBack={back} onClose={onClose} />
      );
    }
    case 'ready':
      return (
        <Ready
          game={game}
          screen={screen}
          options={options}
          choices={settled}
          onChoose={(id, value) => setChoices(current => settle(options, {...current, [id]: value}))}
          onAdd={add}
          onBlank={makeBlank}
          onCheck={check}
          onHint={hint}
          onAnswer={answer}
          onOthers={opened ? onBack : undefined}
          onBack={onBack}
          onClose={onClose}
        />
      );
  }
}

/** The game list's entry of a puzzle game: its view is this one. */
export function puzzleEntry(game: PuzzleGame, deps: GameViewDeps = {}): Game {
  return {
    id: game.id,
    title: game.title,
    subtitle: game.subtitle,
    category: game.category,
    View: props => <GameView game={game} {...deps} {...props} />,
  };
}

function Ready({
  game,
  options,
  screen,
  choices,
  onChoose,
  onAdd,
  onBlank,
  onCheck,
  onHint,
  onAnswer,
  onOthers,
  onBack,
  onClose,
}: GameViewProps & {
  game: PuzzleGame;
  /** The game's choices, then where the new puzzle goes (#662). */
  options: readonly PuzzleOption[];
  /** The game list, offered as a row under the page's puzzle when Puzzles opened on it (#601). */
  onOthers?: () => void;
  screen: {board: PageBoard | null; newer?: boolean; older?: boolean; copyOf?: number};
  choices: Choices;
  onChoose: (id: string, value: string) => void;
  onAdd: () => void;
  /** Makes the page on screen blank, offered on an empty copy (#663). */
  onBlank: () => void;
  onCheck: (board: PageBoard) => void;
  onHint: (board: PageBoard) => void;
  onAnswer: (board: PageBoard) => void;
}): React.JSX.Element {
  useBackKey(onBack);
  const {board} = screen;
  // A board's page holds nothing the view reads back, so it has no «This Page» (#402).
  const thisPage = !game.open ? null : board ? (
    <RowGroup caption={playCopy['here.caption']}>
      <PuzzleActions game={game} board={board} onCheck={onCheck} onHint={onHint} onAnswer={onAnswer} />
    </RowGroup>
  ) : (
    <RowGroup caption={playCopy['here.caption']} note={screen.newer ? playCopy['here.newer'] : screen.older ? playCopy['here.olderPack'] : playCopy['here.none'](game.title)} />
  );
  // The «New Puzzle» caption heads the choices, so they never read as the open puzzle's (#549).
  const onThis = placeOf(choices) === 'this';
  const note = game.open ? (onThis ? playCopy['new.noteThis'] : playCopy['new.note']) : onThis ? playCopy['new.noteBoardThis'] : playCopy['new.noteBoard'];
  const newPage = <RowGroup caption={playCopy['new.caption']} note={note} />;
  const hasChoices = options.length > 0;
  return (
    <View style={shared.screen}>
      <TitleBar title={game.title} onBack={onBack} onClose={onClose} />
      {/* Nothing scrolls: the parts page with ui-kit's Pager, in the room the fixed button below leaves (#548, #578). */}
      {(game.open || hasChoices) && (
        <PagedColumn>
          {/* First, as it is what the person added the page for (#663). Pages count from 1 on screen. */}
          {board && screen.copyOf !== undefined && (
            <RowGroup>
              <ActionRow
                title={playCopy['copy.title'](screen.copyOf + 1)}
                subtitle={playCopy['copy.subtitle'](screen.copyOf + 1)}
                action={{label: playCopy['copy.blank'], onPress: onBlank}}
              />
            </RowGroup>
          )}
          {board && thisPage}
          {board && onOthers && (
            <RowGroup>
              <ListRow title={playCopy['here.others']} trailing={<Chevron />} onPress={onOthers} />
            </RowGroup>
          )}
          {hasChoices && newPage}
          {options.map(option => (
            <ChoiceList
              key={option.id}
              title={option.title}
              choices={offered(option, choices)}
              value={choices[option.id]}
              note={option.note?.(choices)}
              onChange={value => onChoose(option.id, value)}
            />
          ))}
        </PagedColumn>
      )}
      {!hasChoices && newPage}
      {/* Fixed under the choices, so a long list never pushes the view's main action off screen (#383). */}
      <View style={[shared.buttons, styles.section]}>
        {/* On a page of this game, «Check» is the view's main action, so «Add Page» is not filled (#601). */}
        <Button kind={board ? 'secondary' : 'primary'} label={playCopy[onThis ? 'new.addThis' : 'new.add']} onPress={onAdd} />
      </View>
      {/* With no puzzle on the page, its note comes last, out of the list, so a long list never cuts it. */}
      {!board && thisPage}
    </View>
  );
}

/**
 * The puzzle on the page and what can be done with it: «Check», «Hint» where the game has it, and «Show Solution».
 * The start screen shows it under «Puzzle on This Page», and the Checked Page over its picture (#601, #819).
 */
function PuzzleActions({
  game,
  board,
  onCheck,
  onHint,
  onAnswer,
}: {
  game: PuzzleGame;
  board: PageBoard;
  onCheck: (board: PageBoard) => void;
  onHint: (board: PageBoard) => void;
  onAnswer: (board: PageBoard) => void;
}): React.JSX.Element {
  const {code} = pageCodeParts(board.code);
  return (
    <ActionRow
      title={playCopy['here.title'](game.title, playCopy.bands[parsePuzzleCode(code).difficulty], sizeOf(game, board.code))}
      subtitle={code}
      action={{label: playCopy['here.check'], onPress: () => onCheck(board)}}
      secondAction={{label: playCopy['here.answer'], onPress: () => onAnswer(board)}}
      nearAction={game.hints ? {label: playCopy['here.hint'], onPress: () => onHint(board)} : undefined}
    />
  );
}

/**
 * The log line of one «Add Page»'s times (#379): making the puzzle, drawing its page and encoding
 * the PNG, each apart, in whole milliseconds. A page whose drawing was not timed says so.
 */
function addTimes(page: GamePage, createMs: number, encodeMs: number): string {
  const ms = (value: number) => `${Math.round(value)} ms`;
  const made =
    page.drawMs === undefined
      ? `generate and draw ${ms(createMs)}`
      : `generate ${ms(createMs - page.drawMs)}, draw ${ms(page.drawMs)}`;
  return `timed ${page.code}: ${made}, encode ${ms(encodeMs)}`;
}

/**
 * A page picture the note never gets: the marks of «Check», or the solution; `actions`, a row over the note, is
 * what can be done from here (#819).
 */
function Picture({
  title,
  note,
  raster,
  actions,
  onBack,
  onClose,
}: GameViewProps & {title: string; note: string; raster: Raster; actions?: React.ReactNode}): React.JSX.Element {
  useBackKey(onBack);
  const uri = useMemo(() => `data:image/png;base64,${toBase64(encodePng(raster))}`, [raster]);
  return (
    <View style={shared.screen}>
      <TitleBar title={title} onBack={onBack} onClose={onClose} />
      <RowGroup note={note}>{actions}</RowGroup>
      {/* At the top of the room, under the line, never centred below a band of paper (#819). */}
      <TopMediaFrame uri={uri} width={raster.width} height={raster.height} accessibilityLabel={note} />
    </View>
  );
}

/**
 * The one solved screen of every game (#753, D184 A): «Check» or «Hint» on a solved page shows
 * «Solved», a large ✓ and the page smaller under it, never the screen of the other results.
 */
function Solved({note, raster, onBack, onClose}: {note: string; raster: Raster; onBack: () => void; onClose: () => void}): React.JSX.Element {
  const uri = useMemo(() => `data:image/png;base64,${toBase64(encodePng(raster))}`, [raster]);
  return <SolvedView title={playCopy['solved.title']} note={note} pictureLabel={playCopy['solved.picture']} uri={uri} width={raster.width} height={raster.height} onBack={onBack} onClose={onClose} />;
}

const styles = StyleSheet.create({
  /** The gap a RowGroup leaves under itself, so the next caption sits as far from the button. */
  section: {marginBottom: metrics.sectionGap},
});
