import { TestBed } from '@angular/core/testing';
import { AppSettings } from './app-settings';

/**
 * The persisted settings: one localStorage key, one JSON object, read through
 * a load path that never lets a corrupt or stale save keep the app from
 * booting. The model's typed settings are `markWrongEntries` (the solve
 * view's wrong-entry marking, off by default), `celebrateCompletion` (the
 * solve view's automatic celebration, on by default), `soundEffects` (the
 * celebration's fanfare, on by default), `highlightNumbers` (the board's
 * number highlighting, on by default) and `boardMode` (the keypad's default
 * mode — board mode off, cell mode on — off by default); these tests pin the
 * load/save path they — and every setting after them — plugs into.
 */
describe('AppSettings', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function service(): AppSettings {
    return TestBed.inject(AppSettings);
  }

  it('starts from the defaults with nothing stored', () => {
    // wrong-entry marking is off by default: the solve view stays paper-like
    // until the player asks for the check; the celebration is on by default —
    // a solved board celebrates unless the player turns it off — and so is
    // its fanfare, unless the player turns the sound off; number highlighting
    // is on by default — the board echoes the selected value's every cell
    // until the player turns it off; board mode is off by default: a fresh
    // session starts the keypad in cell mode
    expect(service().settings()).toEqual({
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    });
  });

  it('drops keys the current version does not know', () => {
    // a save from a version that still carried the notes/auto-removal
    // settings: every key it stored is unknown to the current model, so the
    // load drops them all and boots clean — the known keys keep their defaults
    localStorage.setItem(
      'app_settings',
      JSON.stringify({ notesActive: true, autoEliminate: false }),
    );
    expect(service().settings()).toEqual({
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    });

    // the legacy keypad surface's `useKeypad` key goes the same way: the
    // setting was repurposed as `boardMode`, and the old key is unknown to
    // the current model — dropped, `boardMode` keeps its default
    localStorage.setItem('app_settings', JSON.stringify({ useKeypad: true }));
    expect(service().settings()).toEqual({
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    });
  });

  it('falls back to the defaults on a corrupt or non-object save', () => {
    const defaults = {
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    };

    localStorage.setItem('app_settings', '{not json');
    expect(service().settings()).toEqual(defaults);

    localStorage.setItem('app_settings', JSON.stringify('a string'));
    expect(service().settings()).toEqual(defaults);

    localStorage.setItem('app_settings', JSON.stringify(null));
    expect(service().settings()).toEqual(defaults);
  });

  it('falls back to the default on a wrong-typed setting', () => {
    // every typed setting brings its own type check: a non-boolean value is
    // not a setting, it is noise — the default stands
    localStorage.setItem(
      'app_settings',
      JSON.stringify({
        markWrongEntries: 'yes',
        celebrateCompletion: 'no',
        soundEffects: 'loud',
        highlightNumbers: 'maybe',
        boardMode: 'maybe',
      }),
    );
    expect(service().settings()).toEqual({
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    });

    localStorage.setItem(
      'app_settings',
      JSON.stringify({
        markWrongEntries: 1,
        celebrateCompletion: 0,
        soundEffects: 2,
        highlightNumbers: 3,
        boardMode: 4,
      }),
    );
    expect(service().settings()).toEqual({
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    });
  });

  it('loads a stored boolean over the default', () => {
    localStorage.setItem(
      'app_settings',
      JSON.stringify({
        markWrongEntries: true,
        celebrateCompletion: false,
        soundEffects: false,
        highlightNumbers: false,
        boardMode: true,
      }),
    );
    expect(service().settings()).toEqual({
      markWrongEntries: true,
      celebrateCompletion: false,
      soundEffects: false,
      highlightNumbers: false,
      boardMode: true,
    });
  });

  it('persists an update under the settings key', () => {
    const settings = service();
    settings.update({ markWrongEntries: true });
    settings.update({ celebrateCompletion: false });
    settings.update({ soundEffects: false });
    settings.update({ highlightNumbers: false });
    settings.update({ boardMode: true });

    // the write lands under the key and survives a reload: a fresh service
    // (fresh injector) reads the stored save back over the defaults
    expect(JSON.parse(localStorage.getItem('app_settings')!)).toEqual({
      markWrongEntries: true,
      celebrateCompletion: false,
      soundEffects: false,
      highlightNumbers: false,
      boardMode: true,
    });
    TestBed.resetTestingModule();
    expect(TestBed.inject(AppSettings).settings()).toEqual({
      markWrongEntries: true,
      celebrateCompletion: false,
      soundEffects: false,
      highlightNumbers: false,
      boardMode: true,
    });
  });

  it('exposes the written settings through its signal', () => {
    // the settings menu reads the signal — the write must be visible through
    // it (template tracking is Angular's job; this pins the service side of
    // the contract)
    const settings = service();
    expect(settings.settings()).toEqual({
      markWrongEntries: false,
      celebrateCompletion: true,
      soundEffects: true,
      highlightNumbers: true,
      boardMode: false,
    });

    settings.update({ markWrongEntries: true });
    settings.update({ celebrateCompletion: false });
    settings.update({ soundEffects: false });
    settings.update({ highlightNumbers: false });
    settings.update({ boardMode: true });

    expect(settings.settings()).toEqual({
      markWrongEntries: true,
      celebrateCompletion: false,
      soundEffects: false,
      highlightNumbers: false,
      boardMode: true,
    });
  });
});
