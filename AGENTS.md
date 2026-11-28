# AGENTS.md — Sudoku

Guidance for AI agents (and humans) working in this repository.

## What this project is

A single-player **Sudoku web app** built with **Angular 21** (standalone components, no NgModules) and **SCSS**, packaged as a **PWA** (service worker) and deployed to **Azure Static Web Apps** via GitHub Actions.

Game model:
- The **user manually enters the puzzle's given clues** (there is **no puzzle generator and no solver** — see "Known issues").
- The player then solves the puzzle, optionally toggling **pencil marks** (possible values) per cell.
- Progress is **auto-saved to `localStorage`** (a single saved game) and restored on return.

## Repository layout

```
Sudoku/                       # repo root (git). No npm project at root —
                              # root package-lock.json is an empty placeholder.
├── .github/workflows/        # Azure Static Web Apps CI/CD (push/PR to main)
└── sudoku-app/               # the actual npm project (all code lives here)
    ├── angular.json          # build output: dist/angular-basic/browser
    ├── ngsw-config.json      # service worker (PWA) config
    ├── staticwebapp.config.json  # SPA navigation fallback for Azure
    ├── .vscode/              # editor config (extensions, launch, mcp, tasks)
    ├── public/               # favicon.ico, icon-192.png, manifest.webmanifest, sudoku.png
    └── src/
        ├── index.html        # <app-root>, PWA meta tags
        ├── main.ts           # bootstrapApplication(App, appConfig)
        ├── styles.scss
        └── app/
            ├── app.ts / app.html / app.scss / app.config.ts   # shell: header + router-outlet
            ├── app.routes.ts
            ├── core/
            │   ├── components/header/    # header-component: shows active route title
            │   ├── guards/               # saved-game-guard, save-on-nav-guard
            │   └── services/             # sudoku-builder, sudoku-data-provider, sudoku-utils
            ├── sudoku/
            │   ├── models/               # sudoku-models.ts, sudoku-constants.ts
            │   ├── sudoku-board-component/
            │   │   └── sudoku-cell-component/
            │   └── sudoku-contols-component/   # NOTE: "contols" typo is in the folder
            │       └── controls/               # name & selector — don't "fix" it without
            │           └── icon-control/       # renaming everywhere at once
            └── views/
                ├── puzzle-new/           # route: /new  — enter puzzle clues
                └── sudoku-play/          # route: /play — solve puzzle (default)
```

## Commands

All commands run **inside `sudoku-app/`** (that is where `package.json` lives).

| Command | Purpose |
|---|---|
| `npm install` | install dependencies |
| `npm start` (`ng serve`) | dev server → http://localhost:4200 (hot reload). `ng serve --host 0.0.0.0` for network access. |
| `npm run build` | **production** build → `dist/angular-basic/browser` (default build config is `production`) |
| `npm run watch` | dev build, watch mode |
| `npm test` (`ng test`) | unit tests via `@angular/build:unit-test` (Vitest runner, jsdom environment) |

Other useful commands:
- `ng generate component <name>` — scaffolding (component schematic uses `scss` styles by default, see `angular.json`).
- Serve the built PWA locally (the service worker needs HTTPS), per `sudoku-app/README.md`:
  `ng build --configuration production`, then serve `dist/angular-basic/browser` over HTTPS
  (README suggests `python server.py --dir <dist> --port 8080 --ssl`).

Tooling: TypeScript **strict** mode (`strict`, `noImplicitOverride`, `strictTemplates`, `strictInjectionParameters`); Prettier is configured in `package.json` (single quotes, printWidth 100, `angular` parser for `*.html`).

## Architecture

### Routes (`src/app/app.routes.ts`)

| Path | Component | Guards | Notes |
|---|---|---|---|
| `''` | redirect → `play` | — | default route |
| `play` | `SudokuPlayComponent` | canActivate: `savedGameGuard`, canDeactivate: `saveOnNavGuard` | redirects to `new` if no saved puzzle exists; saves the game on navigation away |
| `new` | `PuzzleNewComponent` | — | manual puzzle entry |
| `**` | redirect → `''` | — | catch-all (falls back to `play`) |

Route `title` fields are displayed by `header-component` (it walks to the deepest activated route on `NavigationEnd`).

### Views

- **`views/sudoku-play/sudoku-play.ts`** (`SudokuPlayComponent`): loads the saved puzzle from `SudokuDataProvider` in the constructor; saves on `window:beforeunload` (`@HostListener`); controls: **Reset** (`SudokuUtils.resetGame`) and **New** (navigate to `new`).
- **`views/puzzle-new/puzzle-new.ts`** (`PuzzleNewComponent`): creates a blank grid via `SudokuBuilder.getNewPuzzle()`; the board is rendered in `inputMode="PUZZLE"`; controls: **Reset** (`clearPuzzle()`) and **Play** (save to `localStorage` → navigate to `play`).

### Core services (`src/app/core/services/`)

| Service | Responsibility |
|---|---|
| `SudokuBuilder` | creates blank 9×9 grids (`getNewPuzzle()`) and cells (`getNewCell()`); cells are **plain objects** implementing `ISudokuCell` |
| `SudokuDataProvider` | `localStorage` persistence under key **`saved_puzzles`** — exactly **one** saved puzzle (`savePuzzle`, `getPuzzle`, `hasSavedPuzzled`) |
| `SudokuUtils` | `resetGame(puzzle)`: clears `value` + all `possibleValues` on every non-readonly cell (mutates in place) |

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
| `PUZZLE` | new view (fixed; toggle button disabled) | enter given clues: sets value **and** marks the cell `readonly` |

Readonly cells ignore `VALUE` and `POSSIBLE_VALUES` input.

### Components

- `sudoku-board-component` (`SudokuBoardComponent`): renders the 9×9 grid, the 1–9 number selector, and the mode toggle button (pencil ↔ square-pen icons; disabled in `PUZZLE` mode). The selected number is shared with cells via two-way `[(selectedValue)]`.
- `sudoku-cell-component` (`SudokuCellComponent`): one cell; shows pencil marks (small numbers in the cell's 3×3 grid) when the cell has no value and mode ≠ `PUZZLE`; click → `cellClicked()`; keyboard `1`–`9` on a focused cell also sets the value and emits `selectedValueChange`.
- `sudoku-contols-component` (`SudokuControlsComponent`): dumb wrapper with `<ng-content/>`. Control buttons: `new-control`, `play-control`, `reset-control`, `save-control`, all built on the reusable `icon-control`.
- `header-component`: root header showing the current route title.
- `App` shell (`app.ts`): `HeaderComponent` + `RouterOutlet`.

### Guards (`src/app/core/guards/`)

- `savedGameGuard` (`CanActivateFn`): on `play`, redirect to `new` when no saved puzzle exists.
- `saveOnNavGuard` (`CanDeactivateFn<SaveOnNav>`): calls `component.saveGame()`, then allows navigation. The `SaveOnNav { saveGame(): void }` interface is implemented by `SudokuPlayComponent`.

### App config (`src/app/app.config.ts`)

`provideRouter(routes)`, `FontAwesomeModule`, `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' })`, `provideBrowserGlobalErrorListeners()`.

## Deployment

- GitHub Actions (`.github/workflows/azure-static-web-apps-green-smoke-038991810.yml`): on push/PR to `main` → Node **22**, `npm install` + `npm run build` in `./sudoku-app`, upload to Azure Static Web Apps.
- `staticwebapp.config.json`: `navigationFallback` rewrite to `/index.html` (required for the SPA).
- The real build output directory is **`dist/angular-basic/browser`** (matches `angular.json` + CI).

## Testing

- Runner: Vitest via the `@angular/build:unit-test` architect target (`ng test`), jsdom environment (`jsdom` devDependency).
- Existing spec files (both are original CLI scaffolding):
  - `src/app/app.spec.ts`
  - `src/app/sudoku/sudoku-board-component/sudoku-cell-component/sudoku-cell-component.spec.ts`
- ⚠️ **The suite currently fails before any test runs**: both suites error with `Vitest failed to find the runner` (an Angular/Vitest integration issue in the test-bed setup — not a test-logic failure). Verify the runner before trusting red/green results.

## Known issues & gotchas (read before touching related code)

1. **`SudokuBoardComponent.savePuzzle()` is dead code with a stale route** — it navigates to `['/sudoku/play']`, which matches no route (the real route is `/play`), and it is not referenced by any template. `SaveControlComponent` (`app-save-control`) is likewise defined but unused in any template. The real save paths are `PuzzleNewComponent.play()`, `SudokuPlayComponent.saveGame()`, and the deactivation guard.
2. **`app.spec.ts` is stale** — `should render title` expects an `h1` containing `Hello, sudoku-app`; the app template only renders `<header-component/>` + `<router-outlet/>`, so that assertion can never pass.
3. **`SudokuCell` class is unused** — no instantiation anywhere; `SudokuBuilder.getNewCell()` returns plain objects. Don't extend the class thinking it's live.
4. **No puzzle validation / win detection** — users can enter contradictory or unsolvable clues; there is no solved-puzzle check, no timer, no difficulty levels. Don't assume any of this exists when planning features.
5. **Single saved game** — `SudokuDataProvider` stores one puzzle under `saved_puzzles`; saving overwrites the previous game.
6. **Stale README path** — `sudoku-app/README.md` says to serve `dist/sudoku-app/browser`; the actual output is `dist/angular-basic/browser`.
7. **Naming quirks** — folder `sudoku-contols-component` (typo "contols") and selector `app-sudoku-contols` are as-shipped; component files use a `-component` suffix but view components (`puzzle-new.ts`, `sudoku-play.ts`) do not.

## Local environment notes (this machine)

- Windows + PowerShell: `npm.ps1` is blocked by execution policy — run npm via `cmd /c "… && npm …"` or `npm.cmd` instead of bare `npm`.
- All commands need `node_modules` in `sudoku-app/` (not committed; run `npm install` if missing).
