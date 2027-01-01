import { Injectable, signal } from '@angular/core';

/**
 * Every user-facing setting the app persists, in one shape.
 *
 * Currently empty — the notes/auto-removal settings that once lived here were
 * removed (notes are always on; candidates are the player's own pencil work).
 * The service stays as the settings foundation: adding a setting is three
 * edits — a field here, a default in {@link AppSettings.DEFAULTS}, and a row
 * in the settings menu. The load path validates every known key, so a save
 * from an older (or newer) version fills in whatever is missing with its
 * default, and a save carrying keys this version no longer knows is dropped.
 */
export interface AppSettingsModel {
  // (no settings yet — the model is the extension point)
}

/**
 * The app's persisted settings, persisted under a single localStorage key as
 * one JSON object (the same idiom as `SudokuDataProvider`'s saved-game
 * envelope). Signal-backed: consumers read the same signal, so zoneless change
 * detection picks up a write without any manual marking.
 */
@Injectable({
  providedIn: 'root',
})
export class AppSettings {
  private static readonly KEY = 'app_settings';

  private static readonly DEFAULTS: AppSettingsModel = {};

  readonly settings = signal<AppSettingsModel>(AppSettings.load());

  /** Applies a patch and persists the result. Unknown keys in a stored save
   *  are ignored on load, so a patch only ever writes known settings. */
  update(patch: Partial<AppSettingsModel>): void {
    const next = { ...this.settings(), ...patch };
    this.settings.set(next);
    localStorage.setItem(AppSettings.KEY, JSON.stringify(next));
  }

  /** Reads the stored settings, filling every key with its default when it
   *  is missing or the save cannot be parsed at all — a corrupt or stale
   *  save must never keep the app from booting. Only the keys the current
   *  model knows are copied over, so a save from a newer version carrying
   *  unknown keys drops them. */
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
      const into = loaded as Record<string, unknown>;
      for (const key of Object.keys(AppSettings.DEFAULTS)) {
        const value = stored[key];
        // the first typed setting adds its own type check here — a
        // wrong-typed value falls back to its default, like a missing one
        if (value !== undefined && value !== null) {
          into[key] = value;
        }
      }
    } catch {
      // an unparseable save falls back to the defaults above
    }
    return loaded;
  }
}