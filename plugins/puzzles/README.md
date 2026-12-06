# Puzzles

On the tablet this plugin is called **Puzzles**; `puzzles` is its folder
([#453](https://github.com/martonpaulo/ink-tools/issues/453)).

A Supernote plugin for paper puzzles and pen games: pick a game, and it arrives as a new page after
the current one, its grid drawn as the page's background, solved with the pen
([#376](https://github.com/martonpaulo/ink-tools/issues/376)).

**Status: in progress.** The plugin and its view are built; the games arrive one by one.

## What it does

- **Puzzles** on the note toolbar opens the Puzzles view: the list of games, with Close.
- Opening a game first checks that Puzzles may read and write files, which every game needs, and
  shows «Allow» when it may not.
- **Maze**, **Jigsaw Sudoku**, **Sudoku**, **Killer Sudoku**, **Calcudoku**, **Futoshiki**, **Kakuro**, **Slitherlink**, **Bridges**, **Nonogram**, **Star Battle**, **Binairo**, **Hitori**, **Light Up**, **Word Search** and **Fill-in** (in English, Portuguese, Spanish, German or French): pick the choices, and «Add Page» puts a new puzzle after the current
  page. On a puzzle's page, «Check» circles the mistakes in your ink and «Show Solution» shows the
  answer, both only in the Puzzles view, so your note never gets the answer.
- On a **Sudoku** page, «Hint» circles one cell and names the reasoning for it, such as «Hidden
  single: 7 can only go here in this row.»; a mistake in your ink is shown first. It too shows only
  in the Puzzles view.
- **Dots and Boxes**, **Gomoku**, **Ultimate Tic-Tac-Toe**: «Add Page» puts an empty board with a
  score area after the current page, for two players who take turns with the pen.
- A word game, **Fill-in**, offers each language Puzzles has a word list for; a language it cannot
  play shows greyed out, with the reason. A game opens on the first of My Languages it can play.

Versions follow SemVer with a numbered beta: `0.1.0-beta.1` reads `0.1.0 beta 1` on the tablet
([#155](https://github.com/martonpaulo/ink-tools/issues/155)).

## Build

```bash
npm ci
npm run validate
npm run build
```
