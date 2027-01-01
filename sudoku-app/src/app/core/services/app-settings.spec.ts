import { TestBed } from '@angular/core/testing';
import { AppSettings } from './app-settings';

/**
 * The persisted settings: one localStorage key, one JSON object, read through
 * a load path that never lets a corrupt or stale save keep the app from
 * booting. The model is currently EMPTY — the notes/auto-removal settings
 * that once lived here were removed (notes are always on, candidates are the
 * player's own pencil work) — but the foundation stays: these tests pin it so
 * the next setting plugs into a verified load/save path.
 */
describe('AppSettings', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function service(): AppSettings {
    return TestBed.inject(AppSettings);
  }

  it('starts from the defaults with nothing stored', () => {
    // the model has no fields yet — the defaults are the empty object
    expect(service().settings()).toEqual({});
  });

  it('drops keys the current version does not know', () => {
    // a save from a version that still carried the notes/auto-removal
    // settings: every key it stored is unknown to the current (empty) model,
    // so the load drops them all and boots clean
    localStorage.setItem(
      'app_settings',
      JSON.stringify({ notesActive: true, autoEliminate: false }),
    );
    expect(service().settings()).toEqual({});
  });

  it('falls back to the defaults on a corrupt or non-object save', () => {
    localStorage.setItem('app_settings', '{not json');
    expect(service().settings()).toEqual({});

    localStorage.setItem('app_settings', JSON.stringify('a string'));
    expect(service().settings()).toEqual({});

    localStorage.setItem('app_settings', JSON.stringify(null));
    expect(service().settings()).toEqual({});
  });

  it('persists an update under the settings key', () => {
    const settings = service();
    settings.update({});

    // the write lands under the key and survives a reload: a fresh service
    // (fresh injector) reads the stored save back over the defaults
    expect(JSON.parse(localStorage.getItem('app_settings')!)).toEqual({});
    TestBed.resetTestingModule();
    expect(TestBed.inject(AppSettings).settings()).toEqual({});
  });

  it('exposes the written settings through its signal', () => {
    // the settings menu reads the signal — the write must be visible through
    // it (template tracking is Angular's job; this pins the service side of
    // the contract)
    const settings = service();
    expect(settings.settings()).toEqual({});

    settings.update({});

    expect(settings.settings()).toEqual({});
  });
});