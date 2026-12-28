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
│           ├── app.ts / app.html / app.scss / app.config.ts   # shell: header + router-outlet + update prompt
│           ├── app.routes.ts
│           ├── core/
│           │   ├── components/header/    # header-component: shows active route title
│           │   ├── components/update-prompt/ # banner + release-notes modal (PWA updates, gotcha 17)
│           │   ├── guards/               # saved-game-guard, save-on-nav-guard
│           │   └── services/             # sudoku-builder, sudoku-data-provider,
│           │                             # sudoku-utils, sudoku-scanner,
│           │                             # photo-processor, photo-transform, app-update
│           ├── sudoku/
│           │   ├── models/               # sudoku-models.ts, sudoku-constants.ts
│           │   ├── sudoku-board-component/
│           │   │   └── sudoku-cell-component/
│           │   └── sudoku-contols-component/   # NOTE: "contols" typo is in the folder
│           │       └── controls/               # name & selector — don't "fix" it without
│           │           └── icon-control/       # renaming everywhere at once
│           └── views/
│               ├── puzzle-new/           # route: /new  — enter clues / scan a photo
│               │   └── photo-review/     # full-screen review overlay (rotate + scan)
│               └── sudoku-play/          # route: /play — solve puzzle (default)
└── SudokuImageRecognition/   # git submodule, its own repo/README/docs
    ├── package.json          # sudoku-image-recognition; `prepare` builds dist/
    ├── src/                  # pure-JS recognition (jpeg-js only, no Node built-ins)
    └── test/                 # vitest suite + .mjs/.cjs calibration tools
```

The package is consumed **by name** (`"sudoku-image-recognition": "^0.3.0"`), which resolves to the **workspace** checkout — nothing is published to npm, and `node_modules/sudoku-image-recognition` is a link to `SudokuImageRecognition/`.

## Commands

**From the repo root** (the workspace):

| Command         | Purpose                                                                      |
| --------------- | ---------------------------------------------------------------------------- |
| `npm install`   | installs both workspaces; runs the package's `prepare` (its `tsc` → `dist/`) |
| `npm run build` | builds the package, then the app → `sudoku-app/dist/angular-basic/browser`   |
| `npm test`      | runs the package's vitest suite, then the app's `ng test`                    |
| `npm start`     | `ng serve` in the app → http://localhost:4200                                |

**Inside `sudoku-app/`** (app-only commands): `npm run build`, `npm run watch`, `npm test` (`ng test`), `npm start` (`ng serve`, add `--host 0.0.0.0` for network access).

**Inside `SudokuImageRecognition/`**: `npm run build` (tsc → `dist/`), `npm run typecheck`, `npm test` (vitest), plus the `.mjs`/`.cjs` calibration tools documented in its README.

Serve the built PWA locally over HTTPS (the service worker needs it), per `sudoku-app/README.md`: `npm run build`, then serve `dist/angular-basic/browser` (README suggests `python server.py --dir <dist> --port 8080 --ssl`).

Tooling: TypeScript **strict** mode (`strict`, `noImplicitOverride`, `strictTemplates`, `strictInjectionParameters`); Prettier is configured in `package.json` (single quotes, printWidth 100, `angular` parser for `*.html`).

## Architecture

### Routes (`src/app/app.routes.ts`)

| Path   | Component             | Guards                                                         | Notes                                                                           |
| ------ | --------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `''`   | redirect → `play`     | —                                                              | default route                                                                   |
| `play` | `SudokuPlayComponent` | canActivate: `savedGameGuard`, canDeactivate: `saveOnNavGuard` | redirects to `new` if no saved puzzle exists; saves the game on navigation away |
| `new`  | `PuzzleNewComponent`  | —                                                              | manual clue entry + photo scan                                                  |
| `**`   | redirect → `''`       | —                                                              | catch-all (falls back to `play`)                                                |

Route `title` fields are displayed by `header-component` (it walks to the deepest activated route on `NavigationEnd`).

### Views

- **`views/sudoku-play/sudoku-play.ts`** (`SudokuPlayComponent`): loads the saved puzzle from `SudokuDataProvider` in the constructor; saves on `window:beforeunload` (`@HostListener`); controls: **Reset** (`SudokuUtils.resetGame`) and **New** (navigate to `new`).
- **`views/puzzle-new/puzzle-new.ts`** (`PuzzleNewComponent`): creates a blank grid via `SudokuBuilder.getNewPuzzle()`; the board is rendered in `inputMode="PUZZLE"`; controls: **Scan** (hidden `<input type="file" accept="image/*">` — no `capture`, so the gallery is reachable too — → `pickPhoto()` opens the `PhotoReviewComponent` overlay), **Reset** (`clearPuzzle()`) and **Play** (save to `localStorage` → navigate to `play`). Confirming the review emits a promise of the scan bytes and closes the overlay at once — the busy overlay covers both producing those bytes (the original file bytes for an unrotated JPEG, else the whole photo re-rendered with the rotation applied) and reading them — then the board is replaced with a fresh grid whose recognized clues are readonly givens; `scanning` drives a busy overlay over the board and `message` a dismissible toast.

### Core services (`src/app/core/services/`)

| Service                                              | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SudokuBuilder`                                      | creates blank 9×9 grids (`getNewPuzzle()`) and cells (`getNewCell()`); cells are **plain objects** implementing `ISudokuCell`                                                                                                                                                                                                                                                                                                                                                                                           |
| `SudokuDataProvider`                                 | `localStorage` persistence under key **`saved_puzzles`** — exactly **one** saved puzzle (`savePuzzle`, `getPuzzle`, `hasSavedPuzzled`)                                                                                                                                                                                                                                                                                                                                                                                  |
| `SudokuUtils`                                        | `resetGame(puzzle)`: clears `value` + all `possibleValues` on every non-readonly cell (mutates in place)                                                                                                                                                                                                                                                                                                                                                                                                                |
| `SudokuScanner`                                      | `scan(bytes)` → `Promise<ScanResult>`; loads `sudoku-image-recognition/browser` via a **dynamic `import()`** (cached), and turns `SudokuParseError.code` into a `ScanFailure` with a user-facing message. Also owns the app-side confidence thresholds — `UNCERTAIN_SCORE` 0.6 / `UNCERTAIN_MARGIN` 0.05 and the `needsUserCheck` predicate (gotcha 16) — applied to the recognizer's per-cell `recognitions` by the new-puzzle view, plus `checkCandidatesFor()` which builds the check picker's suggestions (guess, then runner-up) stored as `checkCandidates` on flagged cells |
| `PhotoProcessor`                                     | turns the picked file into recognizer bytes: `load(file)` decodes through an `<img>` (the browser applies the **EXIF orientation** tag, so a rotated phone photo arrives upright and any browser-decodable image works), `capture(file, image, turn)` picks the scan source — always the **whole** photo: the file's **original bytes** for an unrotated JPEG, else `render(image, turn)`, which draws the whole photo (rotation applied) to a square JPEG at the photo's **own pixel density** (see gotchas 11 and 15) |
| `photo-transform.ts` (pure functions, not a service) | the geometry of the review stage — `fitScale`, `viewTransform`, `cssTransform` (the `<img>` preview) and `applyWholePhotoTransform` (the whole photo, rotated, on a canvas context). The scan never crops: zoom/pan were removed from the UI because a framed crop broke the scan (gotcha 15)                                                                                                                                                                                                                           |
| `AppUpdate`                                      | PWA update handling (gotcha 17): filters `SwUpdate.versionUpdates` for `VERSION_READY` into the `updateAvailable` signal the shell's banner reads; `update()` activates the downloaded version and reloads onto it (the auto-saved game survives); `loadReleaseNotes()` fetches the deployed `changelog.json` with `cache: 'no-store'` — `.json` is in neither ngsw asset group, so the request always reaches the network, which matters because the modal is rendered by the OLD bundle |

### Scanning (the photo feature)

- Picking a file (`accept="image/*"`, no `capture` — camera **or gallery**) opens the **`PhotoReviewComponent`** overlay instead of scanning straight away: a full-screen stage with 3×3 guides where the user can **rotate** in quarter turns — the one view state the scan honours, correcting an orientation the browser still gets wrong. There is **no zoom or pan**: the scan always takes the whole photo, so a framed crop would only misrepresent it (gotcha 15). **Scan photo** scans the whole photo — the file's own bytes for an unrotated JPEG (below), otherwise the photo re-rendered with the rotation applied; **Cancel** closes without scanning. The stage measures itself with a `ResizeObserver` on the viewport (see gotcha 12).
- `PhotoProcessor.load()` decodes the file through an `<img>` object URL, so the browser applies the **EXIF orientation** tag (a landscape-shot phone photo arrives upright) and any browser-decodable image works (PNG, WebP, HEIC on Safari) — not just JPEG. Decode failure keeps the overlay open with a message.
- `PhotoProcessor.render()` draws the whole photo — rotated by the quarter turn, centred and fitted — into a square JPEG at the photo's **own pixel density** (`max(naturalWidth, naturalHeight)`, clamped 800–4095 px; see gotcha 11). A scan failure keeps the overlay's error distinct (`renderError`) from a decode failure (`loadError`).
- `PhotoProcessor.capture()` picks the scan source: an **unrotated** view + a real JPEG (SOI marker sniffed — `file.type` can be empty or wrong) + ≤50 MP → the file's **original bytes**, the exact path the acceptance spec verifies (the recognizer decodes JPEG and applies EXIF itself). The canvas path is lossy and was measurably worse: q0.9 re-encoding cost sample-5's r1c0 `4` its last margin points, and Chrome's encoder artifacts pushed a smudge on sample-4 past the gate as a **false `1` at r3c3** — a wrong readonly clue is the worst failure mode, so unrotated photos skip the canvas entirely. A rotated view or a non-JPEG file (the recognizer only decodes JPEG) falls back to `render()`.
- `SudokuScanner` does `await import('sudoku-image-recognition/browser')` inside `scan()` — esbuild puts the whole recognizer in a **lazy chunk** named `parse` (239 kB raw, ~19 kB transfer), so the initial bundle is unchanged. It is loaded once and cached; nothing is fetched until the user confirms a scan.
- The package entry returns `{ grid, clues, unrecognized, recognitions }` (`grid[row][col]` is `0..9`; `recognitions` are the 81 row-major per-cell reads — `digit`, `score`, `margin`, `runnerUp`, `componentArea` — behind the grid, so confidence is inspectable per cell). Failures are `SudokuParseError` with codes `IMAGE_DECODE_FAILED`, `GRID_NOT_FOUND` — the only two since 0.3.0 removed `validateGrid`/`INVALID_GRID` (a repeated digit is a misread signal, not a reason to throw the photo away; gotcha 16); the service maps them to messages (an unknown error gets a generic one). A component that no template matches confidently (below the package's `minScore` 0.40 / `minMargin` 0.005 gates) reads as **empty** and is counted in `unrecognized`. A wrong readonly clue is the worst scan failure; an empty cell the user checks is fine.
- `PuzzleNewComponent.buildPuzzle()` turns digits > 0 into `builder.getNewCell(digit)` — i.e. **readonly** givens — and flags uncertain reads with `needsCheck` via `needsUserCheck`: two tiers, a weak match (score < `UNCERTAIN_SCORE` or margin < `UNCERTAIN_MARGIN` over the runner-up) is **prefilled + flagged**, ink-but-unreadable (`digit` 0 with `componentArea` > 0) is **left empty + flagged**. `summary()` reports "N clues read" plus "M cell(s) need checking". The cell component shows flagged cells with a dashed amber outline (`--checkColor`, `PUZZLE` mode only), and `checkCandidatesFor()` stores the picker's suggestions (`checkCandidates`: the guess first, then the runner-up) behind each flagged cell. Tapping a flagged cell opens the check picker (never an instant edit); an explicit choice — a picker digit, **✕ empty**, or a typed digit — clears the flag.
- A scan replaces the **whole board**; the old board is not kept. Play/Reset/the guards are unchanged.

### Models (`src/app/sudoku/models/sudoku-models.ts`)

- `CellValue` = `'1'`…`'9'` (string union); `cellValues: CellValue[]` lives in `sudoku-constants.ts`
- `InputMode` = `'VALUE' | 'POSSIBLE_VALUES' | 'PUZZLE'`
- `ISudokuCell` = `{ value?: CellValue | null, possibleValues: {1..9: boolean}, readonly: boolean, needsCheck?: boolean, checkCandidates?: CellValue[] }` — `needsCheck` and `checkCandidates` (the picker's suggestions: the guess, then the runner-up) are optional so saved games from before the field existed load unchanged (gotcha 16)
- `SudokuPuzzle` = `ISudokuCell[][]` (9×9)

### Input modes (the core mechanic — `SudokuCellComponent.setCellValue`)

| Mode              | Where                                    | Behavior on click of an editable cell                                                                                                               |
| ----------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VALUE`           | play view (default)                      | set/clear the cell's value (toggles if same value)                                                                                                  |
| `POSSIBLE_VALUES` | play view (toggled by board button)      | toggle a pencil mark (candidate)                                                                                                                    |
| `PUZZLE`          | new view (fixed; toggle button disabled) | enter given clues: sets value **and** marks the cell `readonly` (a scanned given can be corrected this way; pressing its own digit again clears it). On a **flagged** cell a click is non-destructive — it opens the check picker instead; only an explicit choice (picker digit / **✕ empty** / typed digit) edits the cell and clears `needsCheck` + `checkCandidates` |

Readonly cells ignore `VALUE` and `POSSIBLE_VALUES` input.

### Components

- `sudoku-board-component` (`SudokuBoardComponent`): renders the 9×9 grid, the 1–9 number selector, and the mode toggle button (pencil ↔ square-pen icons; disabled in `PUZZLE` mode). The selected number is shared with cells via two-way `[(selectedValue)]`. The board's side is set from a `ResizeObserver` on the host (`--boardSide` write, guarded — see gotcha 12). The host ends with an `<ng-content />` **projection point** (the host is `position: relative` and shares its padding as `--boardPadding`): the puzzle-new view projects its busy overlay into it so the overlay inherits `--boardSide` by DOM inheritance and can sit exactly over the board square (the square is top-left aligned inside the host, so a sibling overlay over the whole container would be off-centre) with a spinner sized at 30% of the board side — the whole busy state scales live with the board.
- `sudoku-cell-component` (`SudokuCellComponent`): one cell; shows pencil marks (small numbers in the cell's 3×3 grid) when the cell has no value and mode ≠ `PUZZLE`; click → `cellClicked()`; keyboard `1`–`9` on a focused cell also sets the value and emits `selectedValueChange`. A `needsCheck` cell shows a dashed amber outline (`needs-check` class, `PUZZLE` mode only — gotcha 16), and clicking it opens the **check picker**: a `position: fixed` mini number pad (safe from the board host's `overflow: hidden` because no cell ancestor has a transform — gotcha 12) with every digit offered, the scan's guess highlighted `.current`, the runner-up marked `.suggested`, and a **✕ empty** button; a document click listener closes it on an outside tap (with `detectChanges()` — zoneless, gotcha 9), Escape closes it, and only an explicit choice edits the cell and spends the flag.
- `sudoku-contols-component` (`SudokuControlsComponent`): dumb wrapper with `<ng-content/>`. Control buttons: `new-control`, `play-control`, `reset-control`, `scan-control`, all built on the reusable `icon-control`.
- `photo-review/photo-review.ts` (`PhotoReviewComponent`): the full-screen review overlay (inputs: `file`; outputs: `confirmed(promise-of-bytes)`, `cancelled`). Owns the rotation (`QuarterTurn`) state and the stage sizing; `confirm()` emits the capture promise and closes at once, with `busy` a one-shot latch that also keeps the object URL alive until the capture settles (`ngOnDestroy` must not revoke it mid-render). The controls bar renders in **all** states so Cancel is always available.
- `header-component`: root header showing the current route title.
- `App` shell (`app.ts`): `HeaderComponent` + `RouterOutlet` + `UpdatePromptComponent`.
- `update-prompt/update-prompt-component.ts` (`UpdatePromptComponent`): the shell's PWA update surface (gotcha 17) — a pill banner while `AppUpdate.updateAvailable()`; tapping it opens a modal with the newest `changelog.json` entry (loaded lazily on first open, then cached). **Update now** is latched while activating, and a failed activation shows a retryable error instead of a dead button; **Later** / Escape / backdrop tap close the modal (the banner stays until the update is applied or the page is next loaded on a current version).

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

- Runner: Vitest via the `@angular/build:unit-test` architect target (`ng test`), jsdom environment (`jsdom` devDependency). `tsconfig.spec.json` adds `"node"` to `types` (the sample-photo spec uses `node:fs`). **The app is zoneless** (Angular 21 default, no zone.js): promise continuations and native listeners are invisible to change detection, and `ComponentFixture.whenStable()` does not wait for raw microtasks — specs that drive async flows use the shared `settle()` helper (`src/app/testing/settle.ts`), which drains the microtask queue via a macrotask and then runs `detectChanges()`.
- App specs (79 tests, 11 files): `app.spec.ts`, `core/services/app-update.spec.ts` (VERSION_READY → signal, the disabled-worker path, changelog fetch/fallbacks, activation + the reload seam), `core/services/sudoku-scanner.spec.ts` (mocked browser entry + the `checkCandidatesFor` unit tests), `core/services/sudoku-scanner-samples.spec.ts` (the six acceptance photos + `blank.jpg`, all in the submodule's `test/fixtures/`, read straight from the submodule checkout via `process.cwd()`; asserts the exact grid, clue count, unrecognized count **and the exact `needsCheck`-flagged cell set** per photo — gotcha 16), `core/services/photo-transform.spec.ts` (the stage geometry + the whole-photo scan chain), `core/services/photo-processor.spec.ts` (the `capture` decision: pass-through vs render fallback), `controls/scan-control.spec.ts`, `views/puzzle-new/puzzle-new.spec.ts` (stubbed scanner + processor; the flagging tiers and the `checkCandidates` stored on flagged cells; the busy overlay is on screen **before** `scan` is called — gotcha 9), `views/puzzle-new/photo-review/photo-review.spec.ts` (stubbed processor; jsdom has no canvas/image decoding), `sudoku-cell-component.spec.ts` (readonly / puzzle-mode correction, needs-check marker, and the check picker: tap opens without touching the clue, digit/✕/typed edits spend the flag, outside tap closes unchanged), `core/components/update-prompt/update-prompt-component.spec.ts` (banner/modal flow against a stubbed `AppUpdate`: notes caching, Later/Escape/backdrop close, the update latch, the retryable activation error).
- Package specs (9 files, 81 tests) — see `SudokuImageRecognition/README.md`. One of them, `test/portability.test.ts`, walks the `dist/parse.js` module graph and fails if any module in it uses `node:` imports, `require`, `__dirname`, `process`, or `Buffer`.
- ⚠️ **Windows**: the app's Vitest runner needs the native rollup binary, which Smart App Control blocks. `package.json` overrides `rollup` with `npm:@rollup/wasm-node@^4.30.0`; the package's own vitest does not need the override.

## Known issues & gotchas (read before touching related code)

1. **No puzzle validation / win detection** — users can enter contradictory or unsolvable clues; there is no solved-puzzle check, no timer, no difficulty levels. The recognition package doesn't validate either (0.3.0 removed `validateGrid`/`INVALID_GRID` — sudoku validity is not the recognizer's concern, gotcha 16). Don't assume any of this exists when planning features.
2. **Single saved game** — `SudokuDataProvider` stores one puzzle under `saved_puzzles`; saving overwrites the previous game.
3. **Naming quirks** — folder `sudoku-contols-component` (typo "contols") and selector `app-sudoku-contols` are as-shipped; component files use a `-component` suffix but view components (`puzzle-new.ts`, `sudoku-play.ts`) do not.
4. **Control buttons are DOM-click wrappers, not `@Output` chains** — `app-*-control` renders `icon-control` and has **no** `@Output`; the consumer binds `(click)="…"` on the control's host, and the button click inside `icon-control` bubbles to it. Chaining an `@Output` through the wrapper fires the consumer's handler **twice** (once from the `@Output`, once from the bubbled DOM click — measured in `puzzle-new.spec.ts`), which opens the photo picker twice per press. Keep the pattern.
5. **jsdom has no `File.arrayBuffer()`** — the puzzle-new spec feeds the view a file double that supplies `arrayBuffer()`; production code uses the real API.
6. **The recognition package is printed digits, visible grid lines** — the review pipeline now handles the rest: `PhotoProcessor.load()` decodes through an `<img>`, so the browser applies the EXIF orientation tag (the old 90°-rotated-sensor-plane garbage parse is fixed) and any decodable image format works; the overlay's rotate control fixes photos whose orientation the browser still gets wrong (a mis-tagged or over-rotated file). `accept="image/*"` with no `capture` keeps the gallery reachable.
7. **Build warning** `Module 'jpeg-js' used by '../SudokuImageRecognition/dist/jpeg.js' is not ESM` — expected: `jpeg-js` is CommonJS; it is bundled fine.
8. **No Node globals in the browser entry** — the recognizer runs in a browser tab. `Buffer`, `node:fs` or `process` in the `dist/parse.js` graph fail at runtime while _every_ jsdom test passes (jsdom defines `Buffer`), and the app shows the generic "The photo could not be read." message. `test/portability.test.ts` is the guard; `base64` decoding uses `atob`, not `Buffer.from`.
9. **The app is zoneless — promise continuations need `markForCheck()`** — the lazy `import()` of the recognizer is not tracked, so the scan continuation is invisible to change detection: `PuzzleNewComponent.reviewed()`, `PhotoReviewComponent.rotate()` and the ResizeObserver-driven measure all end with `cdr.markForCheck()` (the stage's `measure()` uses `detectChanges()` — a plain `markForCheck` there can be absorbed by the pass already finishing, leaving the stage at its old zero size). Without these the busy overlay, the toast, or the stage size never render. **And DOM-updated is not DOM-painted**: a fast scan used to finish between two paints — the busy overlay entered the DOM but the renderer never got an idle gap, so the spinner was never seen (measured: zero painted frames while `scanning` was true). `reviewed()` therefore paints the overlay first (`detectChanges()` + a `nextPaint()` rAF pair) before starting the capture/recognition; the spinner animates `transform` only, so the compositor keeps it spinning while the recognizer blocks the main thread. When adding another "show busy state, then do heavy work" flow, gate on the same paint — and note `settle()` runs three drain rounds (macrotask + rAF pair + `detectChanges`) because jsdom's rAF fires on a ~16 ms timer and a single round settles before a frame-gated scan even starts.
10. **The dev server pre-bundles the workspace package** — `ng serve` caches an optimized copy of `sudoku-image-recognition/browser` under `.angular/cache/<version>/sudoku-app/vite/deps`. Editing `SudokuImageRecognition/dist` does **not** invalidate it: after a package change, delete that cache folder and restart `ng serve`, otherwise the browser runs the old code.
11. **The scan JPEG is rendered at the photo's own pixel density, with high-quality smoothing** — a fixed 1200 px output broke the acceptance samples: downscaling the 1500×2000 and 1448×2573 photos to 1200 made the recogniser misread them (INVALID_GRID / 37 instead of 36 clues) even at quality 1.0, and the default bilinear smoothing blurred sample 1 enough to fail when it was _upscaled_ to the output. `PhotoProcessor.render()` therefore outputs `max(naturalWidth, naturalHeight)` px (clamped 800–4095; 4095² stays just under Safari's 16.7M-pixel canvas limit) with `imageSmoothingQuality = 'high'` and JPEG quality **0.95** (0.9 cost sample-5's r1c0 `4` — template score 0.456, near the 0.40 gate — its last margin points). The clamp is load-bearing in _both_ directions: the old 4000 cap forced a 4032→4000 downscale on 12 MP phone photos, which destroyed the lattice fit outright (the sample-4 crop simulated to 6/24 clues; the live site rejected it with INVALID_GRID). All four browser fixtures (3 samples + the EXIF one) then scan to their exact ground-truth grids.
12. **ResizeObserver + layout can feed back into itself** — the board's host write (`--board-side`) once made `main` grow scrollbars, which shrank the observed host by 15 px, re-firing the observer in a loop (`ResizeObserver loop completed with undelivered notifications`). Fixes: `overflow: hidden` on the board host so a stale oversized board can never overflow `main`, a `lastBoardSide` no-op-write guard in `updateBoardSide()`, and the review stage measuring the viewport's _parent_ with a `side !== stageSize` guard. When adding an RO-driven style write, check both directions.
13. **The service worker serves stale bundles when verifying a new build** — the production app registers ngsw (`registerWhenStable:30000`), and ngsw keeps serving the previously precached `index.html` + hashed bundles after a rebuild, even against a `no-store` static server (error stacks keep pointing at the old `main-*.js` hash). Before testing any new build: unregister all service workers (`navigator.serviceWorker.getRegistrations()` → `unregister()`) and delete every `caches` key, then reload — and remember each prod page load re-registers ngsw ~30 s later, so clean again before the next check.
14. **The three phone-photo fixtures (`sample-4/5/6.jpg`) define the recognizer's acceptance edge** — skewed, glare-lit phone photos (patterned-cover print; curved page whose row spacing drifts 43→52 px; curved shadowed book page with thin typewriter `1`s). They forced four recognizer changes, all in the submodule: a dilation-**kernel fallback** in `grid.ts` (5 → 3 → 1, only when the default finds no candidate) so a grid fused with cover decoration is still found; a **DP chain fit** in `cells.ts` replacing the uniform-lattice fit (non-uniform gaps, straightness = longest ink run in the band, `gapTol` 5 on consecutive-gap differences) so curved spacing and caption/digit-stack decoys both fall out; **`connectivity: 8`** plus the now-**enforced** `minScore` 0.40 / `minMargin` 0.005 gates in `recognize.ts` (the gates were documented and test-asserted but never implemented — a latent bug); and a **`minStrokeWidth: 6`** filter in `pickDigit` (reject a component whose narrowest bbox dimension is < 6 px) paired with lowering `minComponentArea` 60 → 50 — sample-6's printed `1`s measure 57–59 ink px (just under the old floor) while solid grid-line fragments measure ≤5 px thick (the worst is a 5×23 bar), so an area-only floor reduction let those bars through as spurious `1`s in empty cells; the thickness floor has 1 px margin on each side (glyphs ≥7 px, line noise ≤5 px). sample-4 r4c6 — a `6` fused with a glare slash, unmatchable by any template — reads **empty + unrecognized on purpose**: do not lower the gates to "fix" it, a wrong readonly clue is the worst scan failure. Ground truths for all six acceptance photos live in `test/recognize.dev.mjs` and the app's `sudoku-scanner-samples.spec.ts`; both must agree.
15. **The review stage has no zoom or pan — by design** — scanning the _framed crop_ failed twice over: a zoomed crop cut the 9×9 grid off the photo (the recognizer's "No sudoku grid was found" at ≥2×, a partial lattice at 3.8×), and re-encoding the crop through Chrome's canvas encoder pushed a smudge on sample-4 past the gate as a false `1` at r3c3 (the jpeg-js sims of the same crop were clean — the artifact lived in the browser's encoder). Zoom/pan could never change what a scan does reliably, so they (and the Reset button) were removed from the review UI: the scan always takes the **whole** photo — original JPEG bytes when unrotated, else the whole photo re-rendered with the rotation applied (`applyWholePhotoTransform`). Rotation is the one honoured view state (a mis-tagged EXIF orientation). Do not re-add crop-based scanning.
16. **Weak scan reads are flagged for the user, not rejected** — package 0.3.0 is confidence-only: it returns the 81 per-cell `recognitions` (`score`/`margin`/`runnerUp`/`componentArea`) and no longer validates the grid (`validateGrid` and the `INVALID_GRID` code are gone — a repeated digit is almost certainly one misread cell, and `recognitions` shows which read is weak). The **thresholds live in the app** (`sudoku-scanner.ts`: `UNCERTAIN_SCORE` 0.6, `UNCERTAIN_MARGIN` 0.05, applied by `needsUserCheck`), measured against the acceptance set's score/margin distributions — they sit above the package's gates (0.40/0.005, **never lower those to "fix" a weak read**; flag it instead). Flagged cells get `needsCheck` + `checkCandidates` (both optional fields — old saved games load fine): weak matches are prefilled with the guess, ink-but-unreadable cells stay empty; the cell component draws a dashed amber outline in `PUZZLE` mode only. **A bare tap on a flagged cell must never edit it** — it opens the check picker (all nine digits, the guess highlighted `.current`, the runner-up dashed `.suggested`, a ✕ empty button), and the flag (with its suggestions) is spent only by an explicit choice: a picker digit, ✕, or a typed digit. Tapping straight through would silently overwrite a guess the user hadn't yet looked at with the board pad's selected number. A flag costs the user a glance; a missed flag is a wrong readonly clue, so thresholds err toward flagging. `sudoku-scanner-samples.spec.ts` pins the exact flagged set per photo — changing a threshold or a recognizer gate must keep those sets deliberate.
17. **App updates: Angular 21's `SwUpdate` speaks `versionUpdates`, and the release notes come from the network** — the old `SwUpdate.available`/`activated`/`updated` observables are gone; a newly deployed version arrives as a `VERSION_READY` event on `versionUpdates`. `AppUpdate` filters that stream into the `updateAvailable` signal, and the shell's `UpdatePromptComponent` banner reads it (the service worker never runs under jsdom — specs drive it through `fakeSwUpdate()` in `src/app/testing/sw-update.ts`). Three seams worth knowing: (a) the reload after `activateUpdate()` goes through a `protected reloadPage()` because jsdom's `location.reload` is non-configurable and unimplemented — and `vi.spyOn` **calls through by default**, so the spec must `mockImplementation(() => undefined)` or the real navigation fires; (b) release notes are **fetched, not bundled**: the modal is rendered by the OLD bundle, so only the deployed `changelog.json` (newest-first, in `sudoku-app/public/`) knows what the NEW version changed — `cache: 'no-store'` keeps caches out of the way, and ngsw only serves its asset groups (`.json` is in neither), so the request always reaches the network; (c) updates are **prompt-based, never automatic** — "Update now" is explicit, and the auto-saved game (`SudokuDataProvider`) makes the reload lossless. Shipping a release = prepending an entry to `changelog.json` in the same commit as the change it describes (the `release-notes` project skill — `.opencode/skills/release-notes/` — carries the full format, voice rules, and when-to-skip checklist).

## Local environment notes (this machine)

- Windows + PowerShell: `npm.ps1` is blocked by execution policy — run npm via `cmd /c "… && npm.cmd …"` (npm only as `npm.cmd`).
- `node_modules` is not committed; run `npm install` at the repo root after cloning and after `git submodule update --init`.
- Smart App Control blocks `rollup.win32-x64-msvc.node` (see Testing); keep the `rollup` override.
