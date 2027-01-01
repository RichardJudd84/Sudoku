/**
 * Global test setup (wired through the `test` target's `setupFiles` in
 * `angular.json`): restores the `localStorage` / `sessionStorage` globals and
 * stands in for the three browser APIs jsdom lacks (or only logs about) that
 * the app touches.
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

/**
 * jsdom has no `matchMedia` (the fireworks component checks
 * `prefers-reduced-motion` through it) and no media engine (the celebration's
 * fanfare plays through an `<audio>` element, whose `play()`/`pause()` jsdom
 * only logs "Not implemented" for). Both stand in quietly: `matchMedia`
 * always reports "no preference", and `play()`/`pause()` do nothing —
 * `play()` returning `undefined`, exactly like jsdom's own unimplemented
 * stub (the component guards the result, so the guard path stays exercised).
 * Specs that need to witness playback spy on `HTMLMediaElement.prototype`.
 */
const matchMediaStub = (query: string): MediaQueryList =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }) as MediaQueryList;

const win = jsdomWindow();
if (win && typeof win.matchMedia !== 'function') {
  win.matchMedia = matchMediaStub;
}
// The global constructor is the jsdom one in the test environment (Node does
// not define it, so the environment's copy is not shadowed); the Window
// interface does not type its constructor members, hence the direct route.
HTMLMediaElement.prototype.play = (() => undefined) as unknown as HTMLMediaElement['play'];
HTMLMediaElement.prototype.pause = () => undefined;

// jsdom has no canvas implementation either: `getContext` logs "Not
// implemented" per call and returns null. The fireworks component guards a
// null context (no 2d context — nothing to draw), so a quiet null keeps
// jsdom honest without the console noise.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

Object.defineProperty(globalThis, 'matchMedia', {
  get: () => jsdomWindow()?.matchMedia ?? matchMediaStub,
  configurable: true,
});
