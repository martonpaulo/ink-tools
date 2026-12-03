# Search lab

The search lab judges the picture search and its ranking on a computer, without the Supernote
([#63](https://github.com/martonpaulo/ink2pic/issues/63)). It runs the product's own search code
over a fixed catalogue of queries against the live sources, and keeps evidence that a person and
an agent can compare before and after a change.

The lab is not part of the plugin: the bundle holds only what `index.js` imports, and `jest`
ignores `lab/`. Nothing here runs in `npm run validate`, nor do the tests of the lab's own logic
(`__tests__/lab*.test.ts`): `npm run test:lab` runs them, and a change to `lab/` or to them selects
the on-request `lab-tests` gate ([#302](https://github.com/martonpaulo/ink-tools/issues/302)).

## What it needs

- Node 22.21 or later. Behind a proxy (`HTTPS_PROXY` set, as in a cloud session), add
  `NODE_USE_ENV_PROXY=1` to every command, so Node's `fetch` uses the proxy; the scripts stop
  with this message when it is missing.
- The project's `node_modules` (`npm ci`): the scripts transpile the TypeScript with the
  `typescript` devDependency, through `ts-hook.cjs`.
- Python 3 with Pillow, for the pixel measures of `metrics.mjs`: the first of `python3` and Homebrew's `python3.14`, `3.13` and `3.12` that imports it ([#74](https://github.com/martonpaulo/supernote-tools/issues/74)).
- A JDK (`javac` and `java`), for the device's pixel step (below): `JAVA_HOME`, else the PATH's when it runs (macOS has a stub), else Homebrew's `openjdk` ([#74](https://github.com/martonpaulo/supernote-tools/issues/74)). A missing tool stops the lab with one line naming what to install.
- Playwright with Chromium, installed outside the project and found through `NODE_PATH`, for the
  sheets.

## Where it runs

On GitHub's runner, through the `Search lab` workflow (`.github/workflows/lab.yml`,
[#108](https://github.com/martonpaulo/supernote-tools/issues/108)), never on the owner's Mac. Start it from the Actions tab or with:

```bash
gh workflow run lab.yml --ref <branch> -f run=<name> -f base=<ref> -f cases=affected
```

It runs the base (`base`, empty for the head's parent) over every case, then the head over the
chosen `cases`: `affected`, `all`, or a comma list of case ids and categories. `affected` asks
`affected.mjs`, which picks the cases the changed paths can move: a source adapter, only the
cases whose base pages show that source; a changed case in `cases.json`, that case; any other
file the lab loads (read from Node's module cache after loading the product's modules) or the
pixel step's Java in `packages/picture-search/native/`, every case; anything else, such as a
test, a document or plugin code the lab never loads, none
([#108](https://github.com/martonpaulo/ink-tools/issues/108)). Each run is asked
twice, so a throttled answer is asked again; a still-failed source stays recorded in
`results.json`. The step summary holds the `metrics.mjs` comparison, and the `lab-<name>`
artifact both runs' `results.json` and `metrics.json`. `out/.cache` goes from run to run as
the `lab-cache` artifact, so a first run is slow and the next ones answer from the cache.

Every run searches with Word Lookup's query languages, `PICTURE_LANGUAGES` of
`plugins/lasso-actions/src/pictureLanguages.ts` (Portuguese, Spanish, then English,
[#183](https://github.com/martonpaulo/ink-tools/issues/183)); `results.json` records them as
`languages`. Name the run `lookup-<issue>` for a change to Word Lookup's picture search. The lab
moved here from the retired plugin it was built for
([#288](https://github.com/martonpaulo/ink-tools/issues/288)).

A run named `lookup-photo` or `lookup-photo-…` also searches as Word Lookup's «Insert Image»
does: the `photo` mode of `plugins/lasso-actions/src/modes.ts`, with «Photos too» on, without the
sources that mode skips, and with only the measured photo tiles kept, as `keepMode` keeps them on
the device. Any other run searches as «Drawings» with every source
([#13](https://github.com/martonpaulo/ink-tools/issues/13)). `results.json` records it as `style`.
A base older than that lab mode runs its own lab, so it searches as «Drawings»; start the run
with `-f head_lab=true` to measure the base's product code with the head's lab scripts (its
`cases.json` stays the base's).

## Run it

```bash
node lab/run.mjs baseline       # every case, into lab/out/baseline/results.json
node lab/run.mjs some --cases chair,place   # only these case ids and categories
node lab/sheet.mjs baseline     # contact sheets, into lab/out/baseline/sheets/*.png
node lab/metrics.mjs baseline   # numbers, into lab/out/baseline/metrics.json
```

`run.mjs` (through `runner.mjs`) calls the search core's `searchAll` over `DEFAULT_ADAPTERS`,
with the context the device builds, without the device's search cache, breaker and thumbnail
store, so each query is judged on its own. Then it takes the device's pixel step
([#66](https://github.com/martonpaulo/ink2pic/issues/66), [#81](https://github.com/martonpaulo/ink2pic/issues/81)), in `pixelorder.mjs`: the
thumbnails of pages 1 and 2 are measured by the plugin's own `ThumbMeasures.java`, compiled from
`packages/picture-search/native` ([#125](https://github.com/martonpaulo/supernote-tools/issues/125)) with `LabPixels.java`, which decodes with ImageIO in place of Android; then the search core's
`chooseLook` and `orderMeasured`, the two functions the device calls
([#100](https://github.com/martonpaulo/ink2pic/issues/100)), decide: a picture that needs it is
replaced by its contour drawing from the plugin's `Decolor.java` and `Contour.java`, unless the
drawing is speckled; faint line work is replaced by its darkened copy (`EinkPixels.darken`); the
results are re-sorted, and near-duplicates by the plugin's `PerceptualHash.java` left out. The lab
runs with the device's default style, «Drawings»: `pixelOrder` takes «All contour» and «Photos
too» as `style`. The test `__tests__/labOrder.test.ts` checks that the lab and the device give
the same order on the same measures. Pages 1 and 2 in `results.json` are in the order
the device shows, and each tile's `pixels` holds its kind, its line-art score and the file it
shows. It asks one query at a time, with the app's
User-Agent and a pause after each query that reached the network. A query whose source was
throttled or did not answer is asked again once, 5 seconds later, and is then kept as it failed:
`statuses`, `attempts`, `seconds` and `waited` in `results.json` say what happened. The script ends
with the queries that still have a failed source. Run it again with the same name: every answer
already received comes from the cache, so only the failed requests reach the network. Wikimedia
answers HTTP 429 when many clients share one address, as cloud sessions do; two or three passes
are then normal.

## Inject faults

The search must keep working when a source stops, hangs or throttles. `--fault` replaces one
source's fetch in the lab, never in the product:

```bash
node lab/run.mjs commons-throttled --fault commons=429,wikidata=slow
node lab/faults.mjs baseline    # every single-source fault, into lab/out/baseline/faults.json
```

| Kind | What the source's fetch does |
| :--- | :--- |
| `down` | Rejects at once, as with no connection. |
| `slow` | Never answers, until the source's own timeout aborts it. |
| `throttled` or `429` | Answers HTTP 429. |
| `broken` or `500` | Answers HTTP 500. |
| `malformed` | Answers 200 with an outage page instead of its usual body. |

The sources are `openclipart`, `commons` and `wikidata`. `faults.mjs` runs every case once with
no fault and once per source and kind, the other sources answering from the cache of an earlier
`run.mjs` of the same name. Per fault it counts the queries that still fill page 1, fill it in
part or leave it empty, and which line the search screen shows. `notice` in `runner.mjs` copies
the screen's rule; a change to that rule changes the copy too.

## Time the pixel step

`timing.mjs` replays the device's pixel schedule for pages 1 and 2 over the tiles of an earlier
run ([#101](https://github.com/martonpaulo/ink2pic/issues/101)), on a desktop JVM, with
`LabTiming.java`: every thumbnail is measured, the tiles the run showed converted or darkened are
converted, and the first tile is prepared for the insert at the same moment. It prints the time
until every thumbnail is ready and the time the insert took from its request.

```bash
node lab/timing.mjs <run> before --native <old pixel folder> # one worker, measured twice
node lab/timing.mjs <run> after                              # the pool and the insert lane
```

`before` runs everything on one worker and measures each converted file again; `after` runs the
thumbnails on a pool of three and the insert on its own thread. `--native` times the pixel code
of another commit, such as `git show <commit>:packages/picture-search/native/...` written to a folder
(`plugins/ink2pic/native/src/...` before [#125](https://github.com/martonpaulo/supernote-tools/issues/125), and for the file module before [#142](https://github.com/martonpaulo/supernote-tools/issues/142)). The device is 3
to 8 times slower than a desktop; the device's own `time` lines are the proof there.

## Files

| File | What it holds |
| :--- | :--- |
| `cases.json` | The catalogue: each query's `id`, `category`, `query` and `expect`, what a good page 1 holds. A `line` case holds a written line instead: its words are chosen as Lasso last word chooses them, with the titles check's request counted, then searched; `query` is the words it should choose ([#87](https://github.com/martonpaulo/ink2pic/issues/87)). |
| `out/<run>/results.json` | Not committed, since a picture title can read as private data to the commit scanner. Pages 1 and 2 of each query: id, source, title, MIME type, thumbnail URL, canonical flag and score, with each source's status and the screen's line. |
| `out/baseline/` | The first run, at 82c29a4, before the search core: `judgment.json`, `metrics.json` and `faults.json`. |
| `out/<run>/judgment.json` | A person's verdict per query, written by hand (below). |
| `out/<run>/metrics.json` | The numbers `metrics.mjs` writes. |
| `out/<run>/faults.json` | The numbers `faults.mjs` writes. |
| `out/<run>/timing.txt` | The summaries `timing.mjs` prints for the run, `before` then `after`. |
| `out/<run>/sheets/sheet-NN.png` | Page 1 of eight queries per image, in the app's 2 x 3 grid, in grayscale; not committed, about 8 MB a run. |
| `affected.mjs` | The cases a change can move, for the workflow's `affected` mode. |
| `pixelorder.mjs`, `LabPixels.java` | The device's pixel step: measures, contour drawing and order. |
| `timing.mjs`, `LabTiming.java` | The device's pixel schedule, timed before and after a change. |
| `out/.cache/` | Raw source responses, thumbnails with their contour drawings, the compiled Java and sheet pages; not committed. |

## Judge a run

Look at every sheet, then write `out/<run>/judgment.json`, one entry per case id:

```json
{
  "apple": {
    "ok": false,
    "reason": "two logos before the first fruit",
    "flags": {"logo": [1, 3], "text": [5]}
  }
}
```

`ok` is true only when page 1 holds what `expect` says, in its order where `expect` names one.
`reason` is one line. `flags` lists tiles by their 0-based place on page 1: `text` for a picture
that is only text, the one kind the script cannot see; `signature`, `logo` and `dark` add to what
it reads from the titles and the pixels.

## Compare two runs

1. Change the code under `src/`.
2. `node lab/run.mjs after`, `node lab/sheet.mjs after`.
3. `node lab/metrics.mjs baseline after` prints both runs' numbers, then each query whose page 1,
   verdict or counts changed. A run without its `results.json`, such as the baseline in a fresh
   clone, is read from its committed `metrics.json`.
4. Copy the judgment of each unchanged query from the baseline, and judge the changed ones from the
   sheets.

The raw responses stay in `out/.cache/`, so a ranking change sees the same source answers as the
baseline did. A change to a source's request asks the network only for the new URLs. Delete
`out/.cache/raw/` to ask the sources again.
