# Puzzles — agent guidance

What only `plugins/puzzles/` needs, beside the root [`AGENTS.md`](../../AGENTS.md); `CLAUDE.md`
here is a symlink to this file.

## Status

**The shell and its first games, built, not yet on the device** ([#453](https://github.com/martonpaulo/ink-tools/issues/453),
[#386](https://github.com/martonpaulo/ink-tools/issues/386), [#397](https://github.com/martonpaulo/ink-tools/issues/397),
[#402](https://github.com/martonpaulo/ink-tools/issues/402), [#390](https://github.com/martonpaulo/ink-tools/issues/390),
[#383](https://github.com/martonpaulo/ink-tools/issues/383), [#387](https://github.com/martonpaulo/ink-tools/issues/387), [#388](https://github.com/martonpaulo/ink-tools/issues/388), [#389](https://github.com/martonpaulo/ink-tools/issues/389), [#391](https://github.com/martonpaulo/ink-tools/issues/391), [#396](https://github.com/martonpaulo/ink-tools/issues/396), [#384](https://github.com/martonpaulo/ink-tools/issues/384), [#392](https://github.com/martonpaulo/ink-tools/issues/392), [#393](https://github.com/martonpaulo/ink-tools/issues/393), [#394](https://github.com/martonpaulo/ink-tools/issues/394), [#395](https://github.com/martonpaulo/ink-tools/issues/395), [#385](https://github.com/martonpaulo/ink-tools/issues/385), [#398](https://github.com/martonpaulo/ink-tools/issues/398): the plugin, its toolbar button, its full view,
the maze, the jigsaw sudoku, the sudoku, the killer sudoku, calcudoku, futoshiki, kakuro, slitherlink, bridges, the nonogram, Star Battle, binairo, hitori, Light Up, the word search, the fill-in and the pass-and-play boards.
Each game is a sub-issue of
[#376](https://github.com/martonpaulo/ink-tools/issues/376). On the tablet the plugin is called
**Puzzles**; `puzzles` is its folder, gate, workflow and tag prefix, and `Puzzles` its `pluginKey`
(also `package.json` and `app.json` `name`). Its `pluginID` (`kfrnz9x0vwj8h9z2`) names its private
data folder. Log lines start `Puzzles:`.

## The view

- `index.js` registers one note toolbar button, «Puzzles», whose press shows the full view.
- `src/PuzzlesView.tsx` shows the game list, with the space Puzzles' files use in one line at its
  foot (`src/play/space.ts`, [#541](https://github.com/martonpaulo/ink-tools/issues/541)). The list
  shows one tab at a time, Logic, Words, Mazes or Two players (`CATEGORIES` in `src/play/puzzle.ts`),
  as ui-kit's `Tabs`; it opens on the last tab chosen, kept in `choices.json` under `@list`
  ([#665](https://github.com/martonpaulo/ink-tools/issues/665)). Opening a game first checks what it needs
  (`src/requirements.ts`): ui-kit's Loading while that runs, Needs with «Allow» for a permission not
  granted, then the steps in Settings once the host refused it, and Error with Retry when the host
  cannot answer. Nothing is asked before a game is opened, so the empty list asks for nothing.
  `src/requirements.ts` is Puzzles' declaration of its needs: it has no `needs.ts` and no Settings status line, as it has no
  module with a switch and the Needs screen already names a missing permission (owner D208 A, [#866](https://github.com/martonpaulo/ink-tools/issues/866)).
- Each press of the button first reads the page on screen, as «Check» reads it: a page whose
  background names a puzzle of the list (any page layout «Check» knows) opens that game's view at
  once, which starts from that read: «Puzzle on This Page» with «Check» and «Show Solution» first, then an
  «Other Games» row to the game list, then the new page's choices, with «Add Page» outlined, not
  filled. ‹, «Other Games» and the Back key all go to the game list. Any other page, or one that
  cannot be read, opens on the list. The read shows the title bar alone, no Loading mark, as it is
  short ([#601](https://github.com/martonpaulo/ink-tools/issues/601)).
- Every control comes from `@ink-tools/ui-kit`, with its Close on every screen; Back goes through
  the native module `PuzzlesBack` (`native/com/puzzles/view/PuzzlesPackage.java`, built by
  `scripts/native-build.cjs`), so it never reaches the note behind the view.

## A game's view

`src/play/GameView.tsx` is every game's view ([#386](https://github.com/martonpaulo/ink-tools/issues/386)): the
game's choices and «Add Page»; on a page a puzzle made, «Check» and «Show Solution», whose pictures
show only in the view, so the note never gets the answer. A pass-and-play board has no `open`, so
its view is the choices and «Add Page» alone ([#402](https://github.com/martonpaulo/ink-tools/issues/402)). `src/play/pages.ts` reads and writes the
pages: a new puzzle is `<code>.png` in the plugin's hidden folder (`.data/plugin/inktools-puzzles/pages/`,
never `MyStyle/`, which Supernote Cloud syncs), written by the native module `PuzzlesPages`
(`native/com/puzzles/view/PageFileModule.java`, as sn-plugin-lib writes no bytes), and inserted as
the background of a new page after the current one once the note saved. The choices sit under the caption «New Puzzle», titled «New Puzzle Size» and «New Puzzle Difficulty» whatever Place is, and with «This Page» picked the button reads «Add Puzzle» ([#697](https://github.com/martonpaulo/ink-tools/issues/697)). A «Place» choice offers «This Page» only on an empty page (no element, no keyword, no puzzle background): the new page goes in after it, then the empty page, read again once saved, is removed; a page no longer empty at «Add Puzzle» is read again instead ([#662](https://github.com/martonpaulo/ink-tools/issues/662)).
The tablet's own «Insert Page After» gives the new page the background of the page on screen, and no plugin hears it, so a page added after a puzzle page carries the puzzle. A page of this game with the same background as the page before it, and no element and no keyword, shows «Empty Copy of Page N» first, with «Make Blank»: read again once saved, a page of the note's own template goes in after it (the nearest earlier page with no puzzle, as a system template name; a user or PDF template becomes `style_white`), then the copy is removed ([#663](https://github.com/martonpaulo/ink-tools/issues/663)). A successful insert reloads
the note and ends the plugin's JavaScript, so the view closes before it; the picture is deleted
right after the insert when the JavaScript still runs, else by the next game view, which deletes
the page files an earlier one left ([#541](https://github.com/martonpaulo/ink-tools/issues/541)); each press of the button starts again from the page on
screen ([#386](https://github.com/martonpaulo/ink-tools/issues/386), [#601](https://github.com/martonpaulo/ink-tools/issues/601)). The page's background then reads
`user_<code>`, so the view finds the puzzle of the current page from it and stores no puzzle.
Each game's view opens on the choices of its last «Add Page», kept across a plugin restart in
`.data/plugin/inktools-puzzles/choices.json` by game id through `PuzzlesPages` (`src/play/kept.ts`);
a game never used, a value the game no longer offers or a file that cannot be read opens on the
game's defaults, and a file that cannot be read is never written over
([#569](https://github.com/martonpaulo/ink-tools/issues/569)).
The view outlives a close and the page can turn before the next press, so «Add Page», «Check» and
«Show Solution» each read the page on screen again, never the read the view opened with; a page
that holds another puzzle of the game is checked or solved as that one, and a page with none shows
instead ([#542](https://github.com/martonpaulo/ink-tools/issues/542)).
The view reads only the page's code when it opens, so «Check» and «Show Solution» show at once;
the first of them makes the puzzle from its code under «Preparing the puzzle…» and the view keeps
it. A code no seed bank holds is made again live, 15 s for a 7 x 7 hard Futoshiki on the tablet,
and the view held on «Loading…» by that work showed no control to press
([#595](https://github.com/martonpaulo/ink-tools/issues/595)).

«Hint» shows beside «Check» for a game whose `PuzzleGame` sets `hints`, whose `Puzzle` then has
`hint` ([#661](https://github.com/martonpaulo/ink-tools/issues/661)): it reads the ink as «Check» does, shows the mistakes to fix first, else circles
one cell with a line naming the technique, the unit and, for a technique that rules a value out, a square frame on each cell it uses, or says the page is solved or needs a guess. It reads
only, so the note never changes. Sudoku has it, from puzzle-core's `hintSudoku` over
`nextSudokuStep`; the other games' solvers rate a puzzle whole and give no single named step yet.

## Adding a game

1. The game's logic, page, check and view pictures live in `packages/puzzle-core`, never here
   ([`docs/architecture.md` › Layer rules](../../docs/architecture.md#layer-rules)): its generator, a
   `…FromCode` that makes the same puzzle from its code, and its check and answer drawn on a copy of
   the page (`packages/puzzle-core/src/page/view.ts`; a game of cells uses its `drawCellCheck` and
   `drawCellAnswers`, [#397](https://github.com/martonpaulo/ink-tools/issues/397)). A size and band
   whose generator takes over 0.1 s of CPU under `node --jitless` comes from a bank, as the sudokus,
   the nonograms and the seed banks of `packages/puzzle-core/scripts/seed-bank.cjs` do: the tablet
   runs 5 to 15 times slower ([#552](https://github.com/martonpaulo/ink-tools/issues/552)).
2. A game is one `PuzzleGame` in `src/games/<game>.ts` (`src/play/puzzle.ts`): its choices (an
   option's choices may follow the earlier ones, as futoshiki's bands follow its size,
   [#390](https://github.com/martonpaulo/ink-tools/issues/390)) and `create`, and for a puzzle `open`, whose `Puzzle` has its `check` and `answer`, each a call into
   puzzle-core; a pass-and-play board has no `open` ([#402](https://github.com/martonpaulo/ink-tools/issues/402)). A game
   with a size choice gives its `Puzzle` the `size` label its list shows, which «This Page» names
   ([#545](https://github.com/martonpaulo/ink-tools/issues/545)). Its
   strings are its own, the shared ones in `src/play/copy.ts`. Its `category` names its tab: a word
   game, Crossword, Arrowword and Codeword too, is `words`
   ([#665](https://github.com/martonpaulo/ink-tools/issues/665)). Add it to `GAMES` in `src/games.ts`,
   with in `requires` what it needs beyond the plugin's permissions, which the view checks before
   the game opens. A game whose play the shared view cannot hold gives its own view, which takes
   `onBack` and `onClose` and shows ui-kit's `TitleBar` with Close. Its Jest test drives the view
   through `testing/gameView.tsx`'s fake pages.
3. A word game offers puzzle-core's `wordLanguageOffers` over the bundled lists, through
   `src/play/languages.ts`'s `languageOption`, never a list written in the plugin. It opens on its
   kept language, else the first of My Languages it can play, in `resolveLanguages()`'s order
   (`preferLanguages`, read as the game opens, [#726](https://github.com/martonpaulo/ink-tools/issues/726)). A language with no list, or with letters
   the page font lacks, is a grayed-out choice with its reason (ui-kit's `Choice.unavailable`),
   which the view never picks ([#484](https://github.com/martonpaulo/ink-tools/issues/484),
   [#398](https://github.com/martonpaulo/ink-tools/issues/398)); a language with no list also
   names the download step, `language.noPack` ([#506](https://github.com/martonpaulo/ink-tools/issues/506)). The lists come from
   `@ink-tools/puzzle-core/word-lists`, which the main entry leaves out for its size; an installed
   pack is read by puzzle-core's `src/pack.ts` over `@ink-tools/pack-store`, not yet bound here.
   A page made from a pack carries the pack's version in its code (`FI-PT-M-7K2Q9X-P20270101`);
   a code with none was made from the bundled lists. The size token names the language by the
   pack's two or three letters (`FI-IT-E-…`), so a code names any pack language, not only the
   bundled five; a language with no list installed is an error naming it. The game's `older`
   reads the code against the words `open` reads now, and a page of another version shows
   `here.olderPack`, «Made with an older word pack», with no «Check» and no «Show Solution»
   ([#1053](https://github.com/martonpaulo/ink-tools/issues/1053)).
4. Its screens join `packages/ui-kit/renders/screens.tsx`.

## Permissions

`PluginConfig.json` declares `FILE:READ`, `FILE:WRITE` and `FILE:DELETE`, the one list: every game
writes its page background and inserts the page after the current one (`docs/supernote.md`), and
the page picture is deleted once the page is in the note ([#541](https://github.com/martonpaulo/ink-tools/issues/541)). The view reads
the list from there; `scripts/plugin-config.test.cjs` pins all three.

## Build

```bash
npm ci
npm run validate
npm run build
```

`npm run build` makes `build/outputs/Puzzles.snplg` with the light native build
([`packages/native-build`](../../packages/native-build/native-build.cjs)).
