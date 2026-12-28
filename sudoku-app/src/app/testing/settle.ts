import { ComponentFixture } from '@angular/core/testing';

/**
 * The app is zoneless, so `fixture.whenStable()` resolves without waiting for
 * plain promise microtasks (it only tracks `PendingTasks`). A component whose
 * state arrives through a promise would still show its pre-resolution DOM.
 * Draining the microtask queue with a macrotask and running one change
 * detection pass makes the settled DOM deterministic in tests.
 *
 * Two animation frames are yielded per round as well: the scan flow gates the
 * recognition on a rAF pair before starting (`PuzzleNewComponent.reviewed`),
 * and jsdom runs rAF on a ~16 ms timer (vitest enables `pretendToBeVisual`),
 * so a single macrotask would settle before the scan even starts — and the
 * component's second rAF is registered after this helper's first, letting one
 * round finish "too early". Repeating the drain cycles lets promise
 * continuations that straddle frames complete before the final pass.
 */
export async function settle<T>(fixture: ComponentFixture<T>): Promise<void> {
  for (let round = 0; round < 3; round++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))),
    );
    fixture.detectChanges();
  }
}
