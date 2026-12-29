import { Injectable, signal } from '@angular/core';

/**
 * Toggles the strategies guide, which the app shell renders as a full-screen
 * overlay (not a route): opening it from the header no longer navigates away,
 * so the view underneath — a work-in-progress puzzle on `/new`, whose board
 * lives only in component memory until Play saves it — survives untouched.
 *
 * Same idiom as `AppUpdate.updateAvailable`: a signal the shell's template and
 * the header's toggle button both read, so zoneless change detection picks up
 * the write without any manual marking.
 */
@Injectable({
  providedIn: 'root',
})
export class StrategiesOverlay {
  /** Whether the guide overlay is open. */
  readonly visible = signal(false);

  open(): void {
    this.visible.set(true);
  }

  close(): void {
    this.visible.set(false);
  }

  toggle(): void {
    this.visible.update((visible) => !visible);
  }
}
