import { ComponentFixture } from '@angular/core/testing';

/**
 * The app is zoneless, so `fixture.whenStable()` resolves without waiting for
 * plain promise microtasks (it only tracks `PendingTasks`). A component whose
 * state arrives through a promise would still show its pre-resolution DOM.
 * Draining the microtask queue with a macrotask and running one change
 * detection pass makes the settled DOM deterministic in tests.
 */
export async function settle<T>(fixture: ComponentFixture<T>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  fixture.detectChanges();
}
