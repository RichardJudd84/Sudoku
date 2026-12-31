import { Injectable, signal } from '@angular/core';

/**
 * Every user-facing setting the app persists, in one shape.
 *
 * Adding a setting is three edits: a field here, a default in
 * {@link AppSettings.DEFAULTS}, and a row in the settings menu — the load
 * path validates every known key, so a save from an older (or newer) version
 * fills in whatever is missing with its default.
 */
export interface AppSettingsModel {
  /** Notes (pencil marks) are active: the board shows them and the value/
   *  notes mode toggle is reachable. Off (the default), the page is closed:
   *  marks are hidden and never touched, and the mode toggle is locked —
   *  the notes-off hint carries the reasoning as a chain instead. */
  notesActive: boolean;
  /** While notes are active, placing a digit also strikes its written marks
   *  out of the digit's row/column/box candidates automatically (blank slots
   *  are never written into). Off by default — the paper-like experience,
   *  where the player maintains their own notes. Only meaningful while notes
   *  are on — with notes off the page is closed and nothing is ever struck.
   *  Switching it on mid-game also cleans the sets retroactively (the board's
   *  effect re-runs the elimination pass over the digits already placed). */
  autoEliminate: boolean;
}

/**
 * The app's persisted settings, persisted under a single localStorage key as
 * one JSON object (the same idiom as `SudokuDataProvider`'s saved-game
 * envelope). Signal-backed: the settings menu's toggles and the board's
 * notes behaviour both read the same signal, so zoneless change detection
 * picks up a write without any manual marking.
 */
@Injectable({
  providedIn: 'root',
})
export class AppSettings {
  private static readonly KEY = 'app_settings';

  private static readonly DEFAULTS: AppSettingsModel = {
    notesActive: false,
    autoEliminate: false,
  };

  readonly settings = signal<AppSettingsModel>(AppSettings.load());

  /** Convenience reads of the current settings — signal-backed, so templates
   *  that read them track the write. */
  get notesActive(): boolean {
    return this.settings().notesActive;
  }

  get autoEliminate(): boolean {
    return this.settings().autoEliminate;
  }

  /** Applies a patch and persists the result. Unknown keys in a stored save
   *  are ignored on load, so a patch only ever writes known settings. */
  update(patch: Partial<AppSettingsModel>): void {
    const next = { ...this.settings(), ...patch };
    this.settings.set(next);
    localStorage.setItem(AppSettings.KEY, JSON.stringify(next));
  }

  /** Reads the stored settings, filling every key with its default when it
   *  is missing, of the wrong type, or the save cannot be parsed at all — a
   *  corrupt or stale save must never keep the app from booting. */
  private static load(): AppSettingsModel {
    const loaded = { ...AppSettings.DEFAULTS };
    let raw: string | null;
    try {
      raw = localStorage.getItem(AppSettings.KEY);
    } catch {
      return loaded;
    }
    if (!raw) {
      return loaded;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return loaded;
      }
      const stored = parsed as Record<string, unknown>;
      for (const key of Object.keys(loaded) as Array<keyof AppSettingsModel>) {
        if (typeof stored[key] === 'boolean') {
          loaded[key] = stored[key] as boolean;
        }
      }
    } catch {
      // an unparseable save falls back to the defaults above
    }
    return loaded;
  }
}