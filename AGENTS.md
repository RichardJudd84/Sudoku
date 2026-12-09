# AGENTS.md — Sudoku

Guidance for AI agents (and humans) working in this repository.

## What this project is

A single-player **Sudoku web app** built with **Angular 21** (standalone components, no NgModules) and **SCSS**, packaged as a **PWA** (service worker) and deployed to **Azure Static Web Apps** via GitHub Actions.

Game model:
- The user **enters the puzzle's given clues** by hand, **or scans a photo of a printed puzzle** (see "Scanning"). There is **no puzzle generator and no solver** — see "Known issues".
- The player then solves the puzzle, optionally toggling **pencil marks** (possible values) per cell.
- Progress is **auto-saved to `localStorage`** (a single saved game) and restored on return.

## Repository layout

```
Sudoku/                       # repo root: git + the npm workspace root
├── package.json              # workspace root: sudoku-app + SudokuImageRecognition
├── package-lock.json         # the workspace lockfile
├── .gitmodules               # SudokuImageRecognition → RCollings/SudokuImageRecognition
├── .github/workflows/        # Azure Static Web Apps CI/CD (push/PR to main)
├── sudoku-app/               # the Angular app
│   ├── angular.json          # build output: dist/angular-basic/browser
│   ├── ngsw-config.json      # service worker (PWA) config
│   ├── staticwebapp.config.json  # SPA navigation fallback for Azure
│   ├── .vscode/              # editor config (extensions, launch, mcp, tasks)
│   ├── public/               # favicon.ico, icon-192.png, manifest.webmanifest, sudoku.png
│   └── src/
│       ├── index.html        # <app-root>, PWA meta tags
│       ├── main.ts           # bootstrapApplication(App, appConfig)
│       ├── styles.scss
│       └── app/
│           ├── app.ts / app.html / app.scss / app.config.ts   # shell: header + router-outlet
│           ├── app.routes.ts
│           ├── core/
│           │   ├── components/header/    # header-component: shows active route title
│           │   ├── guards/               # saved-game-guard, save-on-nav-guard
│           │   └── services/             # sudoku-builder, sudoku-data-provider,
│           │                             # sudoku-utils, sudoku-scanner
│           ├── sudoku/
│           │   ├── models/               # sudoku-models.ts, sudoku-constants.ts
│           │   ├── sudoku-board-component/
│           │   │   └── sudoku-cell-component/
│           │   └── sudoku-contols-component/   # NOTE: "contols" typo is in the folder
│           │       └── controls/               # name & selector — don't "fix" it without
│           │           └── icon-control/       # renaming everywhere at once
│           └── views/
│               ├── puzzle-new/           # route: /new  — enter clues / scan a photo
│               └── sudoku-play/          # route: /play — solve puzzle (default)
└── SudokuImageRecognition/   # git submodule, its own repo/README/docs
    ├── package.json          # sudoku-image-recognition; `prepare` builds dist/
    ├── src/                  # pure-JS recognition (jpeg-js only, no Node built-ins)
    └── test/                 # vitest suite + .mjs/.cjs calibration tools
```

The package is consumed **by name** (`"sudoku-image-recognition": "^0.2.0"`), which resolves to the **workspace** checkout — nothing is published to npm, and `node_modules/sudoku-image-recognition` is a link to `SudokuImageRecognition/`.

## Commands

**From the repo root** (the workspace):

| Command | Purpose |
|---|---|
| `npm install` | installs both workspaces; runs the package's `prepare` (its `tsc` → `dist/`) |
| `npm run build` | builds the package, then the app → `sudoku-app/dist/angular-basic/browser` |
| `npm test` | runs the package's vitest suite, then the app's `ng test` |
| `npm start` | `ng serve` in the app → http://localhost:4200 |

**Inside `sudoku-app/`** (app-only commands): `npm run build`, `npm run watch`, `npm test` (`ng test`), `npm start` (`ng serve`, add `--host 0.0.0.0` for network access).

**Inside `SudokuImageRecognition/`**: `npm run build` (tsc → `dist/`), `npm run typecheck`, `npm test` (vitest), plus the `.mjs`/`.cjs` calibration tools documented in its README.

Serve the built PWA locally over HTTPS (the service worker needs it), per `sudoku-app/README.md`: `npm run build`, then serve `dist/angular-basic/browser` (README suggests `python server.py --dir <dist> --port 8080 --ssl`).

Tooling: TypeScript **strict** mode (`strict`, `noImplicitOverride`, `strictTemplates`, `strictInjectionParameters`); Prettier is configured in `package.json` (single quotes, printWidth 100, `angular` parser for `*.html`).

## Architecture

### Routes (`src/app/app.routes.ts`)

| Path | Component | Guards | Notes |
|---|---|---|---|
| `''` | redirect → `play` | — | default route |
| `play` | `SudokuPlayComponent` | canActivate: `savedGameGuard`, canDeactivate: `saveOnNavGuard` | redirects to `new` if no saved puzzle exists; saves the game on navigation away |
| `new` | `PuzzleNewComponent` | — | manual clue entry + photo scan |
| `**` | redirect → `''` | — | catch-all (falls back to `play`) |

Route `title` fields are displayed by `header-component` (it walks to the deepest activated route on `NavigationEnd`).

### Views

- **`views/sudoku-play/sudoku-play.ts`** (`SudokuPlayComponent`): loads the saved puzzle from `SudokuDataProvider` in the constructor; saves on `window:beforeunload` (`@HostListener`); controls: **Reset** (`SudokuUtils.resetGame`) and **New** (navigate to `new`).
- **`views/puzzle-new/puzzle-new.ts`** (`PuzzleNewComponent`): creates a blank grid via `SudokuBuilder.getNewPuzzle()`; the board is rendered in `inputMode="PUZZLE"`; controls: **Scan** (hidden `<input type="file" capture>` → `photoChosen()`), **Reset** (`clearPuzzle()`) and **Play** (save to `localStorage` → navigate to `play`). A scan replaces the board with a fresh grid whose recognized clues are readonly givens; `scanning` drives a full-screen busy overlay and `message` a dismissible toast.

### Core services (`src/app/core/services/`)

| Service | Responsibility |
|---|---|
| `SudokuBuilder` | creates blank 9×9 grids (`getNewPuzzle()`) and cells (`getNewCell()`); cells are **plain objects** implementing `ISudokuCell` |
| `SudokuDataProvider` | `localStorage` persistence under key **`saved_puzzles`** — exactly **one** saved puzzle (`savePuzzle`, `getPuzzle`, `hasSavedPuzzled`) |
| `SudokuUtils` | `resetGame(puzzle)`: clears `value` + all `possibleValues` on every non-readonly cell (mutates in place) |
| `SudokuScanner` | `scan(bytes)` → `Promise<ScanResult>`; loads `sudoku-image-recognition/browser` via a **dynamic `import()`** (cached), and turns `SudokuParseError.code` into a `ScanFailure` with a user-facing message |

### Scanning (the photo feature)

- `SudokuScanner` does `await import('sudoku-image-recognition/browser')` inside `scan()` — esbuild puts the whole recognizer in a **lazy chunk** named `parse` (239 kB raw, ~19 kB transfer), so the initial bundle is unchanged. It is loaded once and cached; nothing is fetched until the user picks a photo.
- The package entry returns `{ grid, clues, unrecognized }` (`grid[row][col]` is `0..9`). Failures are `SudokuParseError` with codes `IMAGE_DECODE_FAILED`, `GRID_NOT_FOUND`, `INVALID_GRID`; the service maps them to messages (an unknown error gets a generic one).
- `PuzzleNewComponent.buildPuzzle()` turns digits > 0 into `builder.getNewCell(digit)` — i.e. **readonly** givens; `summary()` reports "N clues read" plus "M cell(s) left empty - check them" when `unrecognized > 0`.
- A scan replaces the **whole board**; the old board is not kept. Play/Reset/the guards are unchanged.

### Models (`src/app/sudoku/models/sudoku-models.ts`)

- `CellValue` = `'1'`…`'9'` (string union); `cellValues: CellValue[]` lives in `sudoku-constants.ts`
- `InputMode` = `'VALUE' | 'POSSIBLE_VALUES' | 'PUZZLE'`
- `ISudokuCell` = `{ value?: CellValue | null, possibleValues: {1..9: boolean}, readonly: boolean }`
- `SudokuPuzzle` = `ISudokuCell[][]` (9×9)
- `SudokuCell` — a class implementing `ISudokuCell`; **unused** (never instantiated; builder emits plain objects)

### Input modes (the core mechanic — `SudokuCellComponent.setCellValue`)

| Mode | Where | Behavior on click of an editable cell |
|---|---|---|
| `VALUE` | play view (default) | set/clear the cell's value (toggles if same value) |
| `POSSIBLE_VALUES` | play view (toggled by board button) | toggle a pencil mark (candidate) |
| `PUZZLE` | new view (fixed; toggle button disabled) | enter given clues: sets value **and** marks the cell `readonly` (a scanned given can be corrected this way; pressing its own digit again clears it) |

Readonly cells ignore `VALUE` and `POSSIBLE_VALUES` input.

### Components

- `sudoku-board-component` (`SudokuBoardComponent`): renders the 9×9 grid, the 1–9 number selector, and the mode toggle button (pencil ↔ square-pen icons; disabled in `PUZZLE` mode). The selected number is shared with cells via two-way `[(selectedValue)]`.
- `sudoku-cell-component` (`SudokuCellComponent`): one cell; shows pencil marks (small numbers in the cell's 3×3 grid) when the cell has no value and mode ≠ `PUZZLE`; click → `cellClicked()`; keyboard `1`–`9` on a focused cell also sets the value and emits `selectedValueChange`.
- `sudoku-contols-component` (`SudokuControlsComponent`): dumb wrapper with `<ng-content/>`. Control buttons: `new-control`, `play-control`, `reset-control`, `save-control`, `scan-control`, all built on the reusable `icon-control`.
- `header-component`: root header showing the current route title.
- `App` shell (`app.ts`): `HeaderComponent` + `RouterOutlet`.

### Guards (`src/app/core/guards/`)

- `savedGameGuard` (`CanActivateFn`): on `play`, redirect to `new` when no saved puzzle exists.
- `saveOnNavGuard` (`CanDeactivateFn<SaveOnNav>`): calls `component.saveGame()`, then allows navigation. The `SaveOnNav { saveGame(): void }` interface is implemented by `SudokuPlayComponent`.

### App config (`src/app/app.config.ts`)

`provideRouter(routes)`, `FontAwesomeModule`, `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' })`, `provideBrowserGlobalErrorListeners()`.

## Deployment

- GitHub Actions (`.github/workflows/azure-static-web-apps-green-smoke-038991810.yml`): on push/PR to `main` → checkout **with submodules**, Node **22**, `npm install` and `npm run build` at the **repo root**, then `deploy` with `app_location: ./sudoku-app` and `output_location: dist/angular-basic/browser`.
- `staticwebapp.config.json`: `navigationFallback` rewrite to `/index.html` (required for the SPA).
- The real build output directory is **`dist/angular-basic/browser`** (matches `angular.json` + CI).
- `ngsw-config.json`'s `app` asset group prefetches `/*.js`, which includes the lazy `parse` chunk, so a scan also works offline.
- **Submodule in CI**: the runner can only check out the pinned submodule commit if (a) the package repo is readable by `GITHUB_TOKEN` (public, or a `token:` on the checkout step with a PAT that can read it), and (b) the pinned commit is reachable from the package's **default branch**. A private package repo fails with `repository '…' not found`; a commit on a non-default branch fails with `… referenced commit not found`. Pushing the package to `main` satisfies both.
- Deployed preview builds print their URL in the `Build And Deploy` step log (`Visit your site at: …`); the deploy also tries to post a PR comment and logs `Unexectedly failed to add GitHub comment` when `GITHUB_TOKEN` lacks permission — harmless.
- Production site: **`https://green-smoke-038991810.6.azurestaticapps.net`** (pushes to `main`); PR deploys serve the `-1` host (`green-smoke-038991810-1.centralus.6.azurestaticapps.net`). The `centralus` subdomain form 404s.

## Testing

- Runner: Vitest via the `@angular/build:unit-test` architect target (`ng test`), jsdom environment (`jsdom` devDependency). `tsconfig.spec.json` adds `"node"` to `types` (the sample-photo spec uses `node:fs`).
- App specs (21 tests): `app.spec.ts`, `core/services/sudoku-scanner.spec.ts` (mocked browser entry), `core/services/sudoku-scanner-samples.spec.ts` (the three real sample photos + `blank.jpg`, read straight from the submodule checkout via `process.cwd()`), `controls/scan-control.spec.ts`, `views/puzzle-new/puzzle-new.spec.ts` (stubbed scanner), `sudoku-cell-component.spec.ts` (readonly / puzzle-mode correction).
- Package specs (9 files, 84 tests) — see `SudokuImageRecognition/README.md`. One of them, `test/portability.test.ts`, walks the `dist/parse.js` module graph and fails if any module in it uses `node:` imports, `require`, `__dirname`, `process`, or `Buffer`.
- ⚠️ **Windows**: the app's Vitest runner needs the native rollup binary, which Smart App Control blocks. `package.json` overrides `rollup` with `npm:@rollup/wasm-node@^4.30.0`; the package's own vitest does not need the override.

## Known issues & gotchas (read before touching related code)

1. **`SudokuBoardComponent.savePuzzle()` is dead code with a stale route** — it navigates to `['/sudoku/play']`, which matches no route (the real route is `/play`), and it is not referenced by any template. `SaveControlComponent` (`app-save-control`) is likewise defined but unused in any template. The real save paths are `PuzzleNewComponent.play()`, `SudokuPlayComponent.saveGame()`, and the deactivation guard.
2. **`SudokuCell` class is unused** — no instantiation anywhere; `SudokuBuilder.getNewCell()` returns plain objects. Don't extend the class thinking it's live.
3. **No puzzle validation / win detection** — users can enter contradictory or unsolvable clues; there is no solved-puzzle check, no timer, no difficulty levels. Don't assume any of this exists when planning features.
4. **Single saved game** — `SudokuDataProvider` stores one puzzle under `saved_puzzles`; saving overwrites the previous game.
5. **Naming quirks** — folder `sudoku-contols-component` (typo "contols") and selector `app-sudoku-contols` are as-shipped; component files use a `-component` suffix but view components (`puzzle-new.ts`, `sudoku-play.ts`) do not.
6. **Control buttons are DOM-click wrappers, not `@Output` chains** — `app-*-control` renders `icon-control` and has **no** `@Output`; the consumer binds `(click)="…"` on the control's host, and the button click inside `icon-control` bubbles to it. Chaining an `@Output` through the wrapper fires the consumer's handler **twice** (once from the `@Output`, once from the bubbled DOM click — measured in `puzzle-new.spec.ts`), which opens the photo picker twice per press. Keep the pattern.
7. **jsdom has no `File.arrayBuffer()`** — the puzzle-new spec feeds the view a file double that supplies `arrayBuffer()`; production code uses the real API.
8. **The recognition package is JPEG-only, printed digits, visible grid lines**; `accept="image/jpeg"` + `capture="environment"` on the file input encodes that. A 90°-rotated sensor plane without EXIF orientation parses as plausible garbage (31 clues on sample 1) rather than an error.
9. **Build warning** `Module 'jpeg-js' used by '../SudokuImageRecognition/dist/jpeg.js' is not ESM` — expected: `jpeg-js` is CommonJS; it is bundled fine.
10. **No Node globals in the browser entry** — the recognizer runs in a browser tab. `Buffer`, `node:fs` or `process` in the `dist/parse.js` graph fail at runtime while *every* jsdom test passes (jsdom defines `Buffer`), and the app shows the generic "The photo could not be read." message. `test/portability.test.ts` is the guard; `base64` decoding uses `atob`, not `Buffer.from`.
11. **The scan resolves outside the Angular zone** — the lazy `import()` of the recognizer is not zone-patched, so the promise continuation is invisible to change detection. `PuzzleNewComponent.photoChosen` ends with `this.cdr.markForCheck()`; without it the busy overlay and the toast never render (measured in the browser: the scan finished, the DOM stayed "Reading the photo…").
12. **The dev server pre-bundles the workspace package** — `ng serve` caches an optimized copy of `sudoku-image-recognition/browser` under `.angular/cache/<version>/sudoku-app/vite/deps`. Editing `SudokuImageRecognition/dist` does **not** invalidate it: after a package change, delete that cache folder and restart `ng serve`, otherwise the browser runs the old code.

## Local environment notes (this machine)

- Windows + PowerShell: `npm.ps1` is blocked by execution policy — run npm via `cmd /c "… && npm.cmd …"` (npm only as `npm.cmd`).
- `node_modules` is not committed; run `npm install` at the repo root after cloning and after `git submodule update --init`.
- Smart App Control blocks `rollup.win32-x64-msvc.node` (see Testing); keep the `rollup` override.
