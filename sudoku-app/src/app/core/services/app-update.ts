import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate } from '@angular/service-worker';
import { filter, fromEvent, interval, merge } from 'rxjs';

/** One release from the deployed `changelog.json` (the file is newest-first). */
export interface ReleaseEntry {
  title?: string;
  date?: string;
  notes: string[];
}

/** How often a running app re-checks the server for a new version. */
export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * PWA update handling. ngsw downloads a newly deployed version in the
 * background and emits `VERSION_READY` on `SwUpdate.versionUpdates`; this
 * service turns that into the `updateAvailable` signal the banner reads,
 * activates the update on request, and fetches the release notes the modal
 * shows.
 *
 * The notes are fetched, not bundled, because the modal is rendered by the
 * OLD bundle: only the deployed `changelog.json` knows what the NEW version
 * changed. `cache: 'no-store'` keeps caches out of the way — ngsw only serves
 * its asset groups (`.json` is in neither), so the request always reaches the
 * network.
 *
 * The worker only re-checks the server on a page load, so an app left open —
 * or resumed from iOS's app-switcher memory, which does not reload — would
 * never notice a deploy. The constructor nudges it whenever the world
 * plausibly moved on: the page became visible again, the connection came
 * back, or half an hour passed. While the app is truly backgrounded nothing
 * can run (iOS freezes the page), so detection lands on resume, not on
 * deploy.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  /** True once a new version is installed and waiting to be activated. */
  readonly updateAvailable = signal(false);

  private readonly swUpdate = inject(SwUpdate);

  constructor() {
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates
        .pipe(
          filter((event) => event.type === 'VERSION_READY'),
          takeUntilDestroyed(),
        )
        .subscribe(() => this.updateAvailable.set(true));

      merge(
        fromEvent(document, 'visibilitychange').pipe(
          filter(() => document.visibilityState === 'visible'),
        ),
        fromEvent(window, 'online'),
        interval(UPDATE_CHECK_INTERVAL_MS),
      )
        .pipe(takeUntilDestroyed())
        .subscribe(() => this.triggerCheck());
    }
  }

  /**
   * One update check, skipped once a version is already waiting (the banner
   * is up — there is nothing left to discover) and silent on failure: a
   * rejected check (offline, worker not registered yet) retries on the next
   * trigger.
   */
  private triggerCheck(): void {
    if (this.updateAvailable()) {
      return;
    }
    this.swUpdate.checkForUpdate().catch(() => undefined);
  }

  /**
   * Activates the downloaded update and reloads the page onto it. The game
   * auto-saves to `localStorage`, so the reload loses nothing.
   */
  async update(): Promise<void> {
    await this.swUpdate.activateUpdate();
    this.reloadPage();
  }

  /**
   * The newest changelog entry, or null when it cannot be fetched or read —
   * the modal then still offers the update, with a fallback message.
   */
  async loadReleaseNotes(): Promise<ReleaseEntry | null> {
    let data: unknown;
    try {
      const response = await fetch('changelog.json', { cache: 'no-store' });
      if (!response.ok) {
        return null;
      }
      data = await response.json();
    } catch {
      return null;
    }
    if (!Array.isArray(data)) {
      return null;
    }
    const [newest] = data as unknown[];
    if (typeof newest !== 'object' || newest === null) {
      return null;
    }
    const { title, date, notes } = newest as Record<string, unknown>;
    return {
      title: typeof title === 'string' ? title : undefined,
      date: typeof date === 'string' ? date : undefined,
      notes: Array.isArray(notes)
        ? notes.filter((note): note is string => typeof note === 'string')
        : [],
    };
  }

  /**
   * Indirection so the spec can verify the reload without jsdom navigating:
   * its `location.reload` is non-configurable and unimplemented.
   */
  protected reloadPage(): void {
    window.location.reload();
  }
}
