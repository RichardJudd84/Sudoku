# SudokuApp

The Angular app in this repository (Angular 21, standalone components, SCSS, PWA).
It is one workspace of the repo root — see [AGENTS.md](../AGENTS.md) for the
workspace layout, the `SudokuImageRecognition` submodule, and the root-level
commands.

## What the app does

- **`/new` — enter a puzzle.** Type the given clues by pressing a number and clicking a
  cell (each clue becomes a readonly given), **or press the camera button and take a
  photo** (or pick one from the gallery): a review view lets you rotate the photo,
  then the recognizer reads the givens and fills the board (readonly), reporting how
  many clues it read and how many cells need checking. Every placed-value conflict
  (a digit repeated in a row, column, or box) is marked live in red, and a
  **difficulty tier** (Novice → Expert, the hardest technique the technique-set
  solver needs — or **Beyond Expert** when the technique set can't finish it)
  appears above the board as the clues land. A **wand button** generates a fresh
  puzzle at a tier you pick. Press **Play** to save the
  puzzle and start solving — conflicting clues block the way until they're resolved.
  Saving also stamps the puzzle's unique solution onto its cells — the reference
  wrong-entry checking on `/play` compares against.
- **`/play` — solve the puzzle.** Fill cells with the selected number, toggle pencil
  marks (possible values) with the board's mode button, press **Reset** to clear
  every non-given cell, and press **Hint** (lightbulb) for the shortest chain of
  techniques to the next digit — the hint checks the board first: a solved or
  wrong-entry board gets a message instead of a hint — conflicts are wrong
  entries, the solution being conflict-free, so one check covers both. The puzzle's
  difficulty tier is shown above the board. Progress is auto-saved to `localStorage`
  (one saved game) and restored when you return.
- **Checking your work.** The settings menu (gear icon) carries a **Mark wrong
  entries** toggle — **off by default**, keeping the solve view paper-like. Turn it
  on and any entry that differs from the puzzle's solution is highlighted in red as
  you play; an open hint card highlights wrong entries regardless, and marking
  follows the setting alone once it closes. Entries are compared against the
  solution stamped when the puzzle was saved — saves from before that derive it
  lazily the first time the check is needed.
- **The solving-strategy guide.** Every technique the solver knows, grouped by
  family with difficulty chips and citations, opened from the header's book icon
  as an overlay — it never navigates away from (or destroys) the board underneath.

There is still **no win detection** — the app rates the puzzle's
difficulty, flags conflicts as you enter clues, and can mark wrong entries
against the stored solution when you ask for it, but nothing watches the board
continuously: the hint button is the one place a finished board is checked, and
it reports "solved" on demand.

## Scanning a photo

- The camera button opens the file picker (`accept="image/*"` — camera **or gallery**;
  on a phone the picker offers both). Supported shots: printed digits, **grid lines
  visible**, one puzzle per image.
- After picking, a **review view** opens: rotate the photo in quarter turns (the one
  view state the scan honours — it corrects an orientation the browser still gets
  wrong) and **Scan photo** or **Cancel**. There is **no zoom or pan by design**: the
  scan always takes the **whole photo**, because a framed crop breaks the grid fit.
  The photo is decoded through the browser's image pipeline, so **EXIF orientation is
  applied** — a landscape-shot phone photo arrives upright — and PNG/WebP/HEIC work
  too.
- Recognition runs **in the browser tab** (no server, no Web Worker, no WASM) from a
  **lazy chunk** that is fetched only when you confirm a scan, so the initial app load
  is unchanged. The scan source is the file's own JPEG bytes when unrotated, else the
  whole photo re-rendered at the photo's **own pixel density**; a scan of a typical
  phone photo takes ~1 second on a desktop.
- A scan **replaces the whole board**. A failure (unreadable image, no grid found)
  shows a message and leaves the board as it was. Weak reads are not rejected: cells
  the recognizer is unsure about get a **dashed amber outline** and are collected in
  the summary — tap one to open a check picker (the scan's guess highlighted, its
  runner-up suggested, or ✕ empty), and an explicit choice edits the cell and clears
  the flag.
- A scanned given can be **corrected** on `/new`: make an explicit choice in its check
  picker, or press a different number and click the cell. Pressing the cell's own
  number again clears it.
- The lazy chunk is precached by the service worker, so scanning works offline.

## Development server

To start a local development server, run `npm start` (or `ng serve`) inside this
folder, and open `http://localhost:4200/`. The app reloads when you modify sources.
Use `ng serve --host 0.0.0.0` to test on a phone over the network.

## Code scaffolding

`ng generate component component-name` (see `ng generate --help` for all schematics).

## Building

`npm run build` (from here, or `npm run build` at the repo root, which also builds the
recognition package first). The production build goes to
`dist/angular-basic/browser`.

## Running unit tests

`npm test` (from here, or `npm test` at the repo root, which runs the recognition
package's suite first). Runner: Vitest, jsdom environment.

On Windows the Vitest runner uses the WebAssembly rollup build (the native rollup
binary is blocked by Smart App Control on this machine); `rollup` is aliased to
`npm:@rollup/wasm-node` in this package's `devDependencies`.

## Running end-to-end tests

`ng e2e` — Angular CLI has no e2e framework by default; pick one that suits.

## Serving the built PWA (service worker needs a secure context)

`ng serve` runs in development mode, where the service worker is disabled — to try the
PWA, build first and serve `dist/angular-basic/browser` with any static file server:

```bash
npm run build -- --configuration production
npx http-server dist/angular-basic/browser --port 8080
```

Service workers require a secure context: `http://localhost` counts, so the server on
the machine running the build is enough. To try the app **on a phone**, serve over real
HTTPS (any static server with TLS, e.g. `mkcert` + `http-server --ssl`) and open the
machine's network address.
