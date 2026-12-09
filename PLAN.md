# PLAN.md — Puzzle upload from an image

Adds a **Scan** control to the `/new` view: the user photographs a printed Sudoku,
`sudoku-image-recognition` parses the JPEG into a 9×9 grid, and the grid replaces
the whole board as the puzzle's given clues.

Work spans two repos: `SudokuImageRecognition/` (a git submodule, its own GitHub
repo) and `sudoku-app/` (the Angular 21 app). Progress by checking off tasks; add
a note next to any task that changes shape.

## Decisions (agreed)

- **Package consumption**: npm **workspaces** at the repo root — no publish to npm.
- **Git layout**: `SudokuImageRecognition` becomes a **git submodule** of the app
  repo; the GitHub Actions workflow already checks out submodules.
- **Runtime**: **pure JS, OpenCV removed entirely.** No WASM, no remote calls,
  fully offline. Bundle cost drops from ~8 MB to ~100 KB.
- **Threading**: main thread + dynamic `import()` in its own chunk. No Web Worker
  — the pure-JS parse is ~150-200 ms, covered by a busy indicator.
- **Scan semantics**: a scan **replaces the entire board** (a fresh
  `builder.getNewPuzzle()` + the recognized givens), i.e. loading a new puzzle.
- **Icon**: `faCamera` (mobile-first, image taken with the device camera).

## Current state (read before starting)

- `git status` in the app repo shows `?? SudokuImageRecognition/` — the package is
  **untracked**, so CI never sees it. It has its own `.git`.
- The package's committed `src` is **Node-only**: `src/cv.ts` uses
  `createRequire(import.meta.url)`, `src/index.ts` uses `readFileSync` from
  `node:fs`. Angular's esbuild bundler cannot resolve Node built-ins, so importing
  the package as committed fails the app build.
- `package.json` has **no** `exports["./browser"]` and no `browser` field.
- `dist/` is gitignored. It contains `browser.js`, `parse.js`, `cv.browser.js`
  built from `src/browser.ts` / `src/parse.ts` / `src/cv.browser.ts`, which **do
  not exist in `src/`** — the browser entry point is orphaned. OpenCV removal makes
  all of them obsolete.
- `node_modules/opencv-bindings/index.js` is **8.32 MB** (8.09 MB base64 →
  6.07 MB WASM; gzip 2.71 MB / 1.85 MB), `dist/templates.js` is 204 KB.
- `angular.json` production budget: `initial` 500 kB warning / **1 MB error**.
  `ngsw-config.json` precaches every `/*.js` in the `app` group.
- The app has no image/upload code. The Vitest suite currently fails before any
  test runs (*Vitest failed to find the runner*), and `app.spec.ts`'s `h1` title
  assertion can never pass. Verify the runner before trusting red/green.

---

## Phase 1 — package: pure JS, OpenCV removed

Work in `SudokuImageRecognition/` on a branch. Acceptance gate is
`npm test` green with the **same 65 assertions**.

- [x] **1.1** Branch in the package repo; `npm install`; `npm run build`;
  `npm test` — capture the baseline (all 65 green, timings from
  `test/recognize.dev.mjs`). ✅ branch `pure-js-recognition` @ `2d65eb2`, 65/65.
- [x] **1.2** New `src/img.ts` — pure-JS primitives over `Uint8Array`:
  `grayFromRgb` (BT.601), `gaussianBlur` (separable), `adaptiveThreshold`
  (gaussian-windowed mean, `THRESH_BINARY_INV`), `dilate` (square kernel),
  `resizeArea` (box averaging), `warpPerspective` (INTER_LINEAR projective
  sampling), `connectedComponents` (BFS/union-find + bbox + area),
  `distanceTransformL2` (two-pass exact Euclidean), `nccNormed` (zero-mean
  normalized correlation on aligned same-size frames).
  ✅ done, with one deliberate deviation: `grayLuma` (manual BT.601 rounding)
  replaces `grayFromRgb`; **`adaptiveThreshold` uses the plain window mean from a
  summed-area table, not OpenCV's gaussian-weighted mean** — the exact OpenCV
  51×51 taps were recovered by probes, but pixel parity against them is not
  reachable (136k pixels differ on sample 1), so the parameters are calibrated
  end-to-end against this implementation instead (see 1.12). `connectedComponents`
  supports 4- and 8-connectivity; blur border is `reflect`, warp border
  `constant0`; `MinRect` angle in [0, 90). Parity vs OpenCV is proven for dilate
  (exact), 4-connectivity components (117 = 117), convex hull + `minAreaRect`,
  rect corners, blur interior (0 diffs, k3/k5), gray on sample 3, `warpPerspective` (interior 0 diffs on gray/ink/dilated;
   the rebinarized squareInk/linesWarped planes are identical),
   `distanceTransformL2` (the signed distance field **bytes** are identical —
   clipped values agree to 0.0236 float noise, mapped bytes differ 0), and
   `nccNormed` (36 template scores agree to 4.6e-7, same best digit and font on
   the real r7c5 crop). `resizeArea` is the one **measured deviation**: 827/1600
   pixels of the r7c5 crop differ (819 by >=5), OpenCV keeps sharper blocks
   (ink px 340 vs 397) while the total byte mass is the same (94870 vs 94857);
   our normalization averages over the full destination cell, OpenCV's over the
   in-source part. The grids stay exact end-to-end, so this is recorded as a
   difference, not chased.
- [x] **1.3** `minAreaRect` replacement: convex hull (Andrew monotone chain) +
  rotating calipers over the boundary points of the largest ink component. Drop
  `findContours` entirely — the grid's 10 lines are one connected component, so
  its convex hull is the outer square. ✅ parity: hull + rect + corners identical
  to OpenCV on all three samples.
- [x] **1.4** `src/exif.ts` — read the JPEG `APP1`/Exif `Orientation` tag and
  rotate/flip the luma plane before grid detection. `jpeg-js` ignores EXIF, so a
  portrait phone photo arrives rotated and no template matches. ✅
`src/exif.ts` exports `exifOrientation(bytes)` (JPEG marker walk: `APP1` +
`Exif\0\0`, `II`/`MM`, tag `0x0112` as SHORT with count 1 — the count field is 4
bytes, reading it as u16 rejects a big-endian tag) and
`applyOrientation(plane, 1..8)` (width/height swap for 5..8); wired into
`preprocessImage` before the planes reach the grid stage. All three samples and
`test/fixtures/blank.jpg` are orientation 1.
- [x] **1.5** `src/preprocess.ts` → plain arrays `{ width, height, gray, ink }`;
  remove every `cv.Mat` and `.delete()`. ✅ `blur(gray, 3, 0, 'reflect')` +
  `adaptiveThreshold(blur, 51, 10)`; params are being re-calibrated (1.12).
- [x] **1.6** `src/grid.ts` — largest component → convex hull → `minAreaRect` →
  corners → warp. Keep `affineFromCorners`, the lattice fit (spacing `s/13..s/8`,
  offset, coverage thresholds, ±6 px refinement) and box geometry structurally
  intact. ✅ ported; `GridResult` gains `outputSize`.
- [x] **1.7** `src/cells.ts` — pure-JS dilate; lattice + box clipping unchanged.
  ✅ ported line-for-line.
- [x] **1.8** `src/recognize.ts` — component filters (60 px area floor, 85 %
  span, edge-touch + 28 % fill density), crop normalization, signed distance
  field (±6 clip → 0..255), `nccNormed` against every template, `minScore` /
  `minMargin`. ✅ ported, all params carried over.
- [x] **1.9** `src/parse.ts` — browser-safe core (`parseSudokuImage`,
  `validateGrid`, `SudokuPuzzle`), **no Node built-ins**. `src/index.ts` re-exports
  it and keeps `parseSudokuFile` (`node:fs`) for Node. ✅ written; the built
  `dist/parse.js` import scan is task 1.15. **Measured timings** (fresh Node
  process, `test/recognize.dev.mjs`): 481x640 → 256 ms pre+grid+cells + 42 ms
  match; 1500x2000 → 875 + 41 ms; 1448x2573 → 1196 + 66 ms. Digit matching is
  3-5 % of the cost, so the parse scales with decoded pixels — a phone parse is
  a second or two, which is why the app shows a busy indicator.
- [x] **1.10** `package.json`: add `exports["./browser"]` → `dist/parse.js` +
  `dist/parse.d.ts`; drop `opencv-bindings` from `dependencies`; add
  `"prepare": "npm run build"`; keep `files: ["dist", "assets/fonts/LICENSE"]`.
  No `browser` field stub is needed. ✅ done. `opencv-bindings` went to
  **devDependencies** instead of being removed: the oracle harnesses
  (`test/parity.dev.mjs`, `test/preprocess.dev.mjs`, `test/grid.dev.mjs`,
  `test/cells.dev.mjs`, `test/adaptprobe.dev.mjs`, `test/adaptmodel.dev.mjs`)
  need it to keep the OpenCV-era build running as the reference.
  `description`/README now state pure JS, no WASM, no network.
- [x] **1.11** Delete `src/cv.ts` and `src/opencv-bindings.d.ts`; remove the
  OpenCV notices from `README.md`, document `sudoku-image-recognition/browser`
  usage, refresh the timing numbers. ✅ `git rm` both files, deleted the
  orphaned `dist/cv.*` outputs, and repointed the four oracle harnesses at
  `oracle/dist/cv.js` (the HEAD-era build produced by `test/oracle.dev.cjs`), so
  the reference stays runnable. README: OpenCV intro/requirements/perf table, the
  `CELL_UNRECOGNIZED` row and its paragraph, the `jpeg-js`-for-OpenCV claim, the
  opencv-bindings license notice, the pipeline stage text, the measured timings,
  the EXIF scope note, and the browser dynamic-import snippet.
- [x] **1.12** Recalibrate `DEFAULT_*_PARAMS` with the dev tools
  (`test/preprocess.dev.mjs`, `grid.dev.mjs`, `cells.dev.mjs`,
  `recognize.dev.mjs`) until the three sample photos read the exact expected
  grids. Expect a calibration pass: the thresholds are tuned to OpenCV's exact
  dilate / adaptive-threshold / INTER_LINEAR behaviour. ✅ **Shipped preprocess
  params: `blurKernel 3, adaptBlockSize 23, adaptC 13`** (written into
  `DEFAULT_PREPROCESS_PARAMS` with the calibration comment — the plain window
  mean needs a smaller block and a bigger `C` than OpenCV's gaussian-weighted
  51/10). Grid, cell and recognize params carried over unchanged
  (`lineSpanFrac 0.85, minFillDensity 0.28, minComponentArea 60, normSize 40,
  sdfClip 6, minScore 0.55, minMargin 0.005`), with `connectivity: 4 | 8` added
  to `RecognizeParams` (default 4; 8 is exposed as a calibration knob).
  `minScore`/`minMargin` are no longer hard floors: a surviving low-confidence
  component is reported as an empty cell (`digit 0`) with its `score`, `margin`
  and `runnerUp` kept, so `CELL_UNRECOGNIZED` left `SudokuParseErrorCode` and
  `SudokuPuzzle` gained `unrecognized`. Measured floors at the shipped params:
  min true score 0.636 / 0.624 / 0.608, min margin 0.043 / 0.063 / 0.038.
- [x] **1.13** `npm run typecheck` + `npm test` green — exact grids for
  `sudokuTest.jpg`, `sudokuTest2.jpeg`, `sudokuTest3.jpeg`, all four error codes,
  template integrity, lattice fit and box geometry, component filter rules,
  synthetic cell cases. ✅ typecheck clean (all test files compile under
  `strict` + `strictTemplates`); **8 test files, 80 tests passing**. The suite
  was rewritten to the plane shape (no `cv.Mat`, no `.delete()`), the anchors
  were re-measured at the shipped params (clue ink 428..654 / 285..521, empty
  ink 126..409 / 83..278, accepted areas 205..410 / 173..310 / 71..152, the `1`
  at r7c5 = 71 px, the `7` at r1c5 = 91 px, r7c8 = `3`, r3c2 = `5` with runner-up
  `6`, empty cells `digit 0 / score 0 / componentArea 0`), and the error-code
  tests now cover the **three** codes that remain plus `unrecognized` counting.
- [x] **1.14** Add a test for EXIF orientation (a rotated sample parses to the
  same grid). ✅ `test/exif.test.ts` (15 tests): a `jpegWithOrientation(value,
  big)` builder for the synthetic `APP1` tag (both byte orders — this test found
  the u16/u32 count bug in the tag walk), all 8 orientation transforms, their
  composition (5∘2 = 6, 6∘6 = 3, 6×4 = identity, 2∘2 = identity), the measured
  orientation of all three samples and `blank.jpg` (all 1), and the pipeline
  case: rotate the decoded planes 90° counter-clockwise (the sensor plane of an
  `Orientation 6` photo), and the **rotated** grid is still detected and yields
  31 clues with a different digit multiset — plausible-looking garbage, which is
  exactly why orientation must be applied before the grid stage — while applying
  orientation 6 recovers the printed 30 clues exactly.
- [x] **1.15** `node -e` smoke check that `dist/parse.js` has no `node:` imports
  (`grep` the built output for `node:fs` / `node:module`). ✅ grep over **all**
  of `dist/*.js` finds no `node:` specifier and no `require(`; the only external
  import is the bare `jpeg-js` specifier, which a bundler resolves.
- [x] **1.16** Commit `d42da0c` ("feat: pure-JS recognition pipeline, OpenCV
  removed"), tag **`v0.2.0`**, pushed to `origin/pure-js-recognition` + the tag. ✅
  (merge to `main` / GitHub PR is the user's call)

## Phase 2 — submodule + npm workspaces

- [x] **2.1** `git submodule add https://github.com/RCollings/SudokuImageRecognition.git
  SudokuImageRecognition` — the working copy became the submodule checkout (branch
  `pure-js-recognition`), `.gitmodules` + the gitlink (tree `160000` → `d42da0c`)
  committed in the app repo as `372ce4a`. ✅
- [x] **2.2** Root `package.json`: `private: true`,
  `workspaces: ["sudoku-app", "SudokuImageRecognition"]`, `scripts.build` =
  `npm run build -w sudoku-image-recognition && npm run build -w sudoku-app`,
  `scripts.test` = the same for tests. The empty placeholder lockfile is replaced by
  the real workspace lockfile. ✅
- [x] **2.3** `sudoku-app/package.json` depends on `"sudoku-image-recognition":
  "^0.2.0"`, which resolves to the workspace checkout, not the registry. ✅
- [x] **2.4** Root `npm install` (via `npm.cmd`) — `node_modules/sudoku-image-recognition`
  is a workspace link to the submodule folder, and `dist/` is built by its `prepare`
  script. ✅
- [x] **2.5** `.github/workflows/azure-static-web-apps-green-smoke-038991810.yml`:
  checkout already had `submodules: true`; the install/build steps now run
  `npm install` and `npm run build` at the repo root; `app_location: "./sudoku-app"`
  and `output_location: "dist/angular-basic/browser"` unchanged. ✅
- [x] **2.6** `sudoku-app/tsconfig.json` now uses `module: "preserve"` +
  `moduleResolution: "bundler"`, so `sudoku-image-recognition/browser` resolves through
  the package's `exports` to `dist/parse.js`; the app's TS 5.9 reads the package's
  TS 6 `.d.ts` (`skipLibCheck: true`). ✅
- [x] **2.7** `npm run build` at root: **initial 355.95 kB** (`main` 354.68 kB,
  `styles` 372 B, one 898 B chunk) — under the 500 kB `initial` budget, no warnings;
  the recognizer is its **own lazy chunk** named `parse`: **239.05 kB raw /
  18.78 kB estimated transfer** (the size is dominated by the 36 baked-in templates;
  the README's "~100 KB" claim is corrected). One warning: `Module 'jpeg-js' ... is
  not ESM` (CommonJS dependency, expected). ✅
- [x] **2.8** `AGENTS.md`: the repo root is the npm workspace, the package is a
  submodule (own repo/README), root-level `npm install` / `npm run build` /
  `npm test` / `npm start`, the scan feature section, the Vitest runner note
  (`rollup` → `@rollup/wasm-node` override, Smart App Control), and new gotchas
  (`(click)="click.emit()"`, jsdom `File.arrayBuffer`, `jpeg-js` warning). The stale
  "untracked / root placeholder" text is retired. ✅

## Phase 3 — app feature (Scan on /new)

- [x] **3.1** `src/app/core/services/sudoku-scanner.ts` (`Injectable providedIn:
  'root'`): `scan(bytes: Uint8Array) → Promise<ScanResult>` (the **view** reads the
  file with `arrayBuffer()`, keeping the service testable without DOM files);
  `load()` does `await import('sudoku-image-recognition/browser')` **once** and caches
  the module; `SudokuParseError` codes map to user-facing messages
  (`IMAGE_DECODE_FAILED` → "The file is not a readable JPEG photo.", `GRID_NOT_FOUND`
  → "No sudoku grid was found in the photo.", `INVALID_GRID` → "The grid in the photo
  is not a valid sudoku."), anything else to "The photo could not be read."; failures
  are thrown as `ScanFailure`. Deviation from the plan: `CELL_UNRECOGNIZED` no longer
  exists (a low-confidence cell is an empty cell reported via `unrecognized`), so no
  cell name is in the message — the summary names the count instead. ✅
- [x] **3.2** `sudoku-contols-component/controls/scan-control.ts` mirroring
  `play-control.ts` with `faCamera` and `@Output() click`. ✅
- [x] **3.3** `puzzle-new.html`: `<app-scan-control (click)="pickPhoto()" />` first in
  `<app-sudoku-contols>`; hidden `<input #photo type="file" accept="image/jpeg"
  capture="environment">` triggered via `@ViewChild('photo')`; `scanning` shows a
  full-screen overlay (`.scan__overlay` with spinner + "Reading the photo…") over the
  board and blocks a second pick; `message` renders a dismissible toast
  (`.scan__message`, click to clear); the summary line reports the clue count. ✅
- [x] **3.4** `puzzle-new.ts`: `pickPhoto()` (guarded by `scanning`) → `photoChosen(input)`
  reads bytes, sets `scanning`, `await scanner.scan(bytes)`, `buildPuzzle(result)`
  replaces the board with a **fresh** `builder.getNewPuzzle()` whose digits > 0 become
  `builder.getNewCell(digit)` — readonly givens; failures show the message and leave
  the board untouched; `input.value = ''` so the same file can be picked again.
  `play()`, `clearPuzzle()`, `savePuzzle`, `savedGameGuard`/`saveOnNavGuard` unchanged. ✅
- [x] **3.5** `puzzle-new.scss`: `.scan__overlay` (absolute, covers the board,
  translucent), `.scan__spinner` (CSS border animation), `.scan__message` (toast),
  `.scan__file` (hidden), `.scan__hint` — inside the existing `controls__container` /
  `board__container` layout. ✅
- [x] **3.6** `.scan__hint` text: "grid lines visible, digits printed, straight-on,
  one puzzle per image". ✅
- [x] **3.7** Specs: `sudoku-scanner.spec.ts` (`vi.mock('sudoku-image-recognition/browser')`
  canned outcome keyed off the first byte: grid, all three codes, generic failure,
  module loaded once), `sudoku-scanner-samples.spec.ts` (the **real** photos read from
  the submodule checkout: `sudokuTest.jpg`, `sudokuTest2.jpeg`, `sudokuTest3.jpeg`
  → exact grids + clue counts, `blank.jpg` → `ScanFailure` message),
  `scan-control.spec.ts` (button emits `click`), `puzzle-new.spec.ts` (stubbed
  scanner: readonly givens, summary, unrecognized note, busy overlay, failure leaves
  the board, picker not opened twice), and `sudoku-cell-component.spec.ts` (a scanned
  given stays readonly in play mode, is correctable in puzzle mode, clears on its own
  digit). 21 tests, all green (the app runner needed the `rollup` override in 2.6/2.8). ✅
- [x] **3.8** `ngsw-config.json`: the `app` asset group already prefetches `/*.js`,
  which matches the lazy `parse` chunk at the browser root — a scan works offline;
  `initial` budgets unchanged. No config change needed. ✅

## Phase 4 — end-to-end verification

- [x] **4.1** Root `npm run build` green: initial total **355.63 kB** (92.05 kB transfer),
  lazy chunk `chunk-E4F4WOFE.js` named `parse` **239.06 kB raw / 18.76 kB transfer**;
  the only warning is the expected `jpeg-js is not ESM`. Root `npm test` = package
  **9 files / 84 tests** + app **6 files / 21 tests**, all green. ✅
- [x] **4.2** `ng serve` + a real browser, scanning each sample through the file
  picker: sample 1 → **exact 30-clue grid** ("30 clues read", 295 ms), sample 2 →
  exact 26, sample 3 → exact 36; givens render as readonly (clicking a scanned 9 in
  `/play` does nothing), Play saves to `localStorage`, a reload restores the same
  grid, and a pencil mark made in `/play` survives the `saveOnNavGuard` navigation to
  `/new` and a reload. ✅
- [x] **4.3** Failure paths in the browser: a PNG → `IMAGE_DECODE_FAILED` →
  "The file is not a readable JPEG photo."; a non-JPEG `.jpg` → same; `blank.jpg` →
  "No sudoku grid was found in the photo." — each clears the overlay, leaves the
  board untouched, and the app stays usable. `INVALID_GRID` ("The grid in the photo
  is not a valid sudoku.") is covered by the scanner spec, and EXIF orientation by
  the package suite (samples 1–3 read orientation 1; a rotated sensor plane with
  `Orientation 6` recovers the printed grid). No photo in the repo triggers
  `INVALID_GRID`, so that path is spec-only. ✅
- [x] **4.4** Network list before any pick: **0** requests for the recognizer; after the
  first pick, exactly **one** request for `sudoku-image-recognition_browser.js`, cached
  for later scans. Initial bundle is 76.92 kB under `ng serve` (unchanged), 355.63 kB
  in the production build. Console: **no errors, no warnings** across 5 scans. ✅
- [x] **4.5** CI (PR #1, run #9) green in **1m 40s**: `actions/checkout@v3` with
  `submodules: true` clones the package at the pinned **`b476961`**, root
  `npm install` links the workspace package (Oryx reports `Detected the following
  frameworks: Angular, Typescript`, Node 22.23.2), `npm run build` runs the package
  `tsc` then `ng build` with **initial total 355.63 kB (92.05 kB transfer)** and
  lazy `parse` **239.06 kB raw / 18.76 kB transfer** — byte-identical to the local
  build; only the expected `jpeg-js is not ESM` warning. Deploy `Status:
  Succeeded`, preview site **`https://green-smoke-038991810-1.centralus.6.azurestaticapps.net`**.
  Verified in a browser against that preview: `/new` served by the SPA fallback,
  sample 1 scans to the **exact 30-clue grid** ("30 clues read", 682 ms including
  the first chunk fetch), givens are readonly in `/play` (clicking the scanned `1`
  changes nothing), Play saves (`saved_puzzles`, 11 380 bytes) and a reload restores
  the same grid, `blank.jpg` → "No sudoku grid was found in the photo."; the
  recognizer chunk is requested **only** after a photo is picked, `ngsw.json`'s
  prefetch `app` group contains `/chunk-E4F4WOFE.js`, and the service worker is
  active. Console: **0 errors**; 1 benign warning (a preload / service-worker
  "cross-world resource mismatch" on the 898-byte runtime chunk
  `chunk-KAT7YFEL.js`). Two prerequisites found: the package repo must be readable
  by the runner (it was private, so `GITHUB_TOKEN` could not clone it → "repository
  … not found"), and the pinned commit must be reachable from the package's default
  branch (it was on `pure-js-recognition` only).
- [x] **4.6** `README` / `AGENTS.md` updated with the Scan feature, the root-level
  workspace commands, and the gotchas found in the browser (see below). ✅
- [x] **4.7** Merged PR #1 (**`15744fe`**); the push run **#11** is green in **1m 41s**
  and deploys the production site **`https://green-smoke-038991810.6.azurestaticapps.net`**
  (the `-1` host is the PR preview). Verified there in a browser: sample 1 → **exact
  30-clue grid** (809 ms, first scan incl. the chunk fetch), sample 2 → **exact 26**
  (513 ms), sample 3 → **exact 36** (512 ms), `blank.jpg` → "No sudoku grid was found
  in the photo."; givens are readonly in `/play`, Play saves (`saved_puzzles`,
  11 380 bytes) and a reload restores the 30-clue grid; the recognizer chunk is
  fetched only after a photo is picked; the active service worker's `app` cache holds
  **7** entries including `/chunk-E4F4WOFE.js`, so a scan works offline; console
  **0 errors**, 1 benign preload / service-worker warning. ✅

## Definition of done

- `npm install` at the repo root and `npm run build` at the repo root both
  succeed, locally and in CI, with the package consumed as a workspace and
  nothing published to npm.
- The package has **no OpenCV dependency** and **no Node built-ins** in the
  browser entry point; `npm test` passes with the original 65 assertions plus an
  EXIF test.
- Scanning a photo on `/new` replaces the board with the recognized givens as
  readonly clues; every failure mode produces a readable message and leaves the
  app usable.
- The recognition code is a lazy chunk, the initial bundle stays within the
  existing budgets, and the app works offline from the service worker cache.
