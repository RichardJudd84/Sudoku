/**
 * Global test setup (wired through the `test` target's `setupFiles` in
 * `angular.json`): restores the `localStorage` / `sessionStorage` globals.
 *
 * Node 22+ defines its own `localStorage` / `sessionStorage` globals that
 * resolve to `undefined` unless the process runs with `--localstorage-file`
 * (Node prints an ExperimentalWarning the first time they are touched).
 * Vitest's jsdom environment copies the jsdom window's keys onto the global
 * object but skips any key that already exists there — so Node's stubs shadow
 * jsdom's real Storage and every `localStorage.setItem(...)` in app code
 * (`SudokuDataProvider`) throws in tests. The jsdom environment exposes its
 * JSDOM instance as `globalThis.jsdom`; re-point the globals at that window's
 * real Storage. They are getters, so the value follows the window if the
 * environment is rebuilt between test files.
 */

const jsdomWindow = (): Window | undefined =>
  (globalThis as { jsdom?: { window?: Window } }).jsdom?.window;

for (const key of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, key, {
    get: () => jsdomWindow()?.[key],
    configurable: true,
  });
}
