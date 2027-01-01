import { TestBed } from '@angular/core/testing';
import { AppSettings } from './app-settings';

/**
 * The persisted settings: one localStorage key, one JSON object, read through
 * a load path that never lets a corrupt or stale save keep the app from
 * booting. The model's first typed setting is `markWrongEntries` (the
 * solve view's wrong-entry marking, off by default); these tests pin the
 * load/save path it — and every setting after it — plugs into.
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
    // until the player asks for the check
    expect(service().settings()).toEqual({ markWrongEntries: false });
  });

  it('drops keys the current version does not know', () => {
    // a save from a version that still carried the notes/auto-removal
    // settings: every key it stored is unknown to the current model, so the
    // load drops them all and boots clean — the known key keeps its default
    localStorage.setItem(
      'app_settings',
      JSON.stringify({ notesActive: true, autoEliminate: false }),
    );
    expect(service().settings()).toEqual({ markWrongEntries: false });
  });

  it('falls back to the defaults on a corrupt or non-object save', () => {
    localStorage.setItem('app_settings', '{not json');
    expect(service().settings()).toEqual({ markWrongEntries: false });

    localStorage.setItem('app_settings', JSON.stringify('a string'));
    expect(service().settings()).toEqual({ markWrongEntries: false });

    localStorage.setItem('app_settings', JSON.stringify(null));
    expect(service().settings()).toEqual({ markWrongEntries: false });
  });

  it('falls back to the default on a wrong-typed setting', () => {
    // the first typed setting brings its own type check: a non-boolean value
    // is not a setting, it is noise — the default stands
    localStorage.setItem('app_settings', JSON.stringify({ markWrongEntries: 'yes' }));
    expect(service().settings()).toEqual({ markWrongEntries: false });

    localStorage.setItem('app_settings', JSON.stringify({ markWrongEntries: 1 }));
    expect(service().settings()).toEqual({ markWrongEntries: false });
  });

  it('loads a stored boolean over the default', () => {
    localStorage.setItem('app_settings', JSON.stringify({ markWrongEntries: true }));
    expect(service().settings()).toEqual({ markWrongEntries: true });
  });

  it('persists an update under the settings key', () => {
    const settings = service();
    settings.update({ markWrongEntries: true });

    // the write lands under the key and survives a reload: a fresh service
    // (fresh injector) reads the stored save back over the defaults
    expect(JSON.parse(localStorage.getItem('app_settings')!)).toEqual({
      markWrongEntries: true,
    });
    TestBed.resetTestingModule();
    expect(TestBed.inject(AppSettings).settings()).toEqual({ markWrongEntries: true });
  });

  it('exposes the written settings through its signal', () => {
    // the settings menu reads the signal — the write must be visible through
    // it (template tracking is Angular's job; this pins the service side of
    // the contract)
    const settings = service();
    expect(settings.settings()).toEqual({ markWrongEntries: false });

    settings.update({ markWrongEntries: true });

    expect(settings.settings()).toEqual({ markWrongEntries: true });
  });
});