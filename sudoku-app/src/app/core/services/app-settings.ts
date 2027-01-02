import { Injectable, signal } from '@angular/core';

/**
 * Every user-facing setting the app persists, in one shape.
 *
 * The notes/auto-removal settings that once lived here were removed (notes
 * are always on; candidates are the player's own pencil work); the settings
 * that came back are {@link AppSettingsModel.markWrongEntries},
 * {@link AppSettingsModel.celebrateCompletion}, {@link AppSettingsModel.
 * soundEffects}, {@link AppSettingsModel.highlightNumbers}, and
 * {@link AppSettingsModel.boardMode}. The load path validates every known
 * key, so a save from an older (or newer) version fills in whatever is
 * missing with its default, and a save carrying keys this version no longer
 * knows is dropped.
 */
export interface AppSettingsModel {
  /** Marks placed entries that differ from the puzzle's solution in the
   *  solve view, with the same red tint the new-puzzle view uses for
   *  conflicts. Off by default: the solve view stays paper-like unless the
   *  player asks for the check. An open hint card marks wrong entries
   *  regardless — it validates the board before it teaches. */
  markWrongEntries: boolean;
  /** Validates the board the moment the last value lands and shows the
   *  completion pill — the celebration wave and "Solved" message on a valid
   *  finish, the honest "so close" note otherwise. On by default; off, the
   *  die-hard way: the view never watches the board for completion and the
   *  player checks their own solutions. */
  celebrateCompletion: boolean;
  /** The celebration's sound — the fanfare that rides with the completion
   *  message. On by default; off, the celebration is silent (the wave and
   *  the fireworks still play — this gates the sound alone). */
  soundEffects: boolean;
  /** The board's number highlighting — the value-match echo: every cell
   *  holding the selected value wears the bold digit (and the matching
   *  candidate highlights in notes mode), whether the selection is a
   *  tapped/placed cell in cell mode or the armed digit in board mode. On by
   *  default; off, the board never echoes the selection's number. The
   *  keypad's filled look is a separate surface and always mirrors the
   *  selection, whatever this says. */
  highlightNumbers: boolean;
  /** The board's default keypad mode: BOARD mode — a keypad key arms an
   *  action (a digit or the eraser) and the next cell tap performs it —
   *  instead of CELL mode (a tap only selects; the keys act on the selected
   *  cell). Off by default. This is the PERSISTED DEFAULT — the keypad's
   *  Board/Cell toggle starts from it each session and never writes back (a
   *  session's switch is not a preference change). */
  boardMode: boolean;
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

  private static readonly DEFAULTS: AppSettingsModel = {
    markWrongEntries: false,
    celebrateCompletion: true,
    soundEffects: true,
    highlightNumbers: true,
    boardMode: false,
  };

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
        // every setting the model knows is a boolean toggle, so every stored
        // value gets the same check (the first typed setting brought it, and
        // every setting after it follows): a wrong-typed value is not a
        // setting, it is noise — the default stands, exactly like a missing one
        if (typeof value === 'boolean') {
          into[key] = value;
        }
      }
    } catch {
      // an unparseable save falls back to the defaults above
    }
    return loaded;
  }
}
