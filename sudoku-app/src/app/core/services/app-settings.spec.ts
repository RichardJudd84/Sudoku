import { TestBed } from '@angular/core/testing';
import { AppSettings } from './app-settings';

/**
 * The persisted settings: one localStorage key, one JSON object, defaults
 * merged in per key — a missing, mistyped, or corrupt save must never keep the
 * app from booting, and a save from a newer version (extra keys) must load
 * unchanged minus the unknowns.
 */
describe('AppSettings', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function service(): AppSettings {
    return TestBed.inject(AppSettings);
  }

  it('starts from the defaults with nothing stored', () => {
    const settings = service();
    expect(settings.notesActive).toBe(false);
    // auto-removal is off by default — the paper-like experience, where the
    // player maintains their own notes
    expect(settings.autoEliminate).toBe(false);
  });

  it('loads a stored save over the defaults', () => {
    localStorage.setItem(
      'app_settings',
      JSON.stringify({ notesActive: true, autoEliminate: false }),
    );
    const settings = service();
    expect(settings.notesActive).toBe(true);
    expect(settings.autoEliminate).toBe(false);
  });

  it('fills missing keys with their defaults', () => {
    // a save from an older version that knew only one of the two settings
    localStorage.setItem('app_settings', JSON.stringify({ notesActive: true }));
    const settings = service();
    expect(settings.notesActive).toBe(true);
    expect(settings.autoEliminate).toBe(false);
  });

  it('ignores keys of the wrong type', () => {
    localStorage.setItem('app_settings', JSON.stringify({ notesActive: 'yes', autoEliminate: 1 }));
    const settings = service();
    expect(settings.notesActive).toBe(false);
    expect(settings.autoEliminate).toBe(false);
  });

  it('drops unknown keys from a newer version, keeping the known ones', () => {
    localStorage.setItem(
      'app_settings',
      JSON.stringify({ notesActive: true, someFutureSetting: 'x' }),
    );
    const settings = service();
    expect(settings.notesActive).toBe(true);
    expect(settings.autoEliminate).toBe(false);
  });

  it('falls back to the defaults on a corrupt or non-object save', () => {
    localStorage.setItem('app_settings', '{not json');
    expect(service().notesActive).toBe(false);

    localStorage.setItem('app_settings', JSON.stringify('a string'));
    expect(service().notesActive).toBe(false);

    localStorage.setItem('app_settings', JSON.stringify(null));
    expect(service().notesActive).toBe(false);
  });

  it('persists an update under the settings key', () => {
    const settings = service();
    settings.update({ notesActive: true });

    expect(settings.notesActive).toBe(true);
    expect(settings.autoEliminate).toBe(false); // untouched — the default
    expect(JSON.parse(localStorage.getItem('app_settings')!)).toEqual({
      notesActive: true,
      autoEliminate: false,
    });

    // the update survives a reload: a fresh service (fresh injector) reads
    // the stored save back over the defaults
    TestBed.resetTestingModule();
    const reloaded = TestBed.inject(AppSettings);
    expect(reloaded.notesActive).toBe(true);
    expect(reloaded.autoEliminate).toBe(false);
  });

  it('exposes the written settings through its signal', () => {
    // the settings menu's toggles and the board's behaviour both read the
    // signal — the write must be visible through it (template tracking is
    // Angular's job; this pins the service side of the contract)
    const settings = service();
    expect(settings.settings().notesActive).toBe(false);

    settings.update({ notesActive: true });

    expect(settings.settings().notesActive).toBe(true);
    expect(settings.notesActive).toBe(true);
  });
});
