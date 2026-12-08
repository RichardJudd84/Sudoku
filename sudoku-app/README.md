# SudokuApp

The Angular app in this repository (Angular 21, standalone components, SCSS, PWA).
It is one workspace of the repo root — see [the repo README](../README.md) and
[AGENTS.md](../AGENTS.md) for the workspace layout, the `SudokuImageRecognition`
submodule, and the root-level commands.

## What the app does

- **`/new` — enter a puzzle.** Type the given clues by pressing a number and clicking a
  cell (each clue becomes a readonly given), **or press the camera button and take a
  photo** of a printed puzzle: the recognizer reads the givens and fills the board
  (readonly), reporting how many clues it read and how many cells it left empty.
  Press **Play** to save the puzzle and start solving.
- **`/play` — solve the puzzle.** Fill cells with the selected number, toggle pencil
  marks (possible values) with the board's mode button, and press **Reset** to clear
  every non-given cell. Progress is auto-saved to `localStorage` (one saved game) and
  restored when you return.

There is **no puzzle generator, no solver, no validation and no win detection** — the
app stores what you enter, and you check your own solution.

## Scanning a photo

- The camera button opens the file picker (`capture="environment"` → the phone camera).
  Supported shots: JPEG, printed digits, **grid lines visible**, straight-on, one
  puzzle per image.
- Recognition runs **in the browser tab** (no server, no Web Worker, no WASM) from a
  **lazy chunk** that is fetched only when you pick a photo, so the initial app load is
  unchanged. A scan of a typical phone photo takes ~1 second on a desktop.
- A scan **replaces the whole board**. A failure (unreadable JPEG, no grid found,
  contradictory grid) shows a message and leaves the board as it was; cells the
  recognizer could not read are left empty and named in the summary, so check them.
- A scanned given can be **corrected** on `/new`: press a different number and click the
  cell. Pressing the cell's own number again clears it.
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
binary is blocked by Smart App Control on this machine); see `overrides` in
`package.json`.

## Running end-to-end tests

`ng e2e` — Angular CLI has no e2e framework by default; pick one that suits.

## Serving the built PWA (service worker needs HTTPS)

```bash
npm run build -- --configuration production
python server.py --dir dist/angular-basic/browser --port 8080 --ssl
```

Then open `localhost:8080` (or the network address, e.g. `192.168.1.24:8080`).
