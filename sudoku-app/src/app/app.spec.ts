import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { AppSettings } from './core/services/app-settings';
import { fakeSwUpdate } from './testing/sw-update';
import { settle } from './testing/settle';

describe('App', () => {
  beforeEach(() => {
    // the settings menu persists under `app_settings` — start every test from
    // a clean slate so the toggle's default is the real default
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      // the shell renders the update prompt, which injects SwUpdate
      providers: [provideRouter(routes), fakeSwUpdate().provider],
    });
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('shows the active route title in the header', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges(); // the header subscribes to NavigationEnd in ngOnInit
    await TestBed.inject(Router).navigate(['/new']);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    // pinned exactly: the title is the route's alone (no app-name prefix — it
    // wrapped the header on narrow screens)
    expect(compiled.querySelector('header-component h1')?.textContent).toBe('Enter puzzle');
  });

  it('opens and closes the strategies overlay from the header button', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'header-component button.strategies-link',
    );
    expect(button?.getAttribute('aria-label')).toBe('Solving strategies');

    button?.click();
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('app-strategy-guide')).toBeTruthy();
    expect(button?.className).toContain('strategies-link--active');

    button?.click();
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('app-strategy-guide')).toBeNull();
  });

  it('opens the settings menu from the header gear and closes it again', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const gear = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      'header-component button.settings-link',
    );
    expect(gear?.getAttribute('aria-label')).toBe('Settings');
    expect(fixture.nativeElement.querySelector('.settings-menu')).toBeNull();

    gear?.click();
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('.settings-menu')).toBeTruthy();
    expect(gear?.className).toContain('header-action--active');

    // Escape closes it (the document-level listener the header owns)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('.settings-menu')).toBeNull();
  });

  it('opens the settings menu with the mark-wrong-entries toggle', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    // the model's first setting: a row, a label and a checkbox
    const menu = fixture.nativeElement.querySelector('.settings-menu');
    expect(menu).toBeTruthy();
    expect(menu.textContent).toContain('Mark wrong entries');
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[0] as HTMLInputElement;
    expect(toggle).toBeTruthy();
    // off by default: the solve view stays paper-like until asked
    expect(toggle.checked).toBe(false);
  });

  it('opens the settings menu with the celebrate-completion toggle, on by default', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    // the model's second setting: its own row, checked by default — a solved
    // board celebrates unless the player turns it off
    const menu = fixture.nativeElement.querySelector('.settings-menu');
    expect(menu.textContent).toContain('Celebrate completion');
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[1] as HTMLInputElement;
    expect(toggle).toBeTruthy();
    expect(toggle.checked).toBe(true);
  });

  it('opens the settings menu with the sound-effects toggle, on by default', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    // the model's third setting: its own row, checked by default — the
    // celebration's fanfare rides along unless the player turns the sound off
    const menu = fixture.nativeElement.querySelector('.settings-menu');
    expect(menu.textContent).toContain('Sound effects');
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[2] as HTMLInputElement;
    expect(toggle).toBeTruthy();
    expect(toggle.checked).toBe(true);
  });

  it('opens the settings menu with the highlight-numbers toggle, on by default', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    // the model's fourth setting: its own row, checked by default — the board
    // echoes the selected value's every cell unless the player turns it off
    const menu = fixture.nativeElement.querySelector('.settings-menu');
    expect(menu).toBeTruthy();
    expect(menu.textContent).toContain('Highlight numbers');
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[3] as HTMLInputElement;
    expect(toggle).toBeTruthy();
    expect(toggle.checked).toBe(true);
  });

  it('toggles mark wrong entries from the settings menu', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    const settings = TestBed.inject(AppSettings);
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[0] as HTMLInputElement;

    // a real checkbox change event: the handler writes the signal and the
    // persisted settings (the zoneless app re-renders the box from the signal)
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().markWrongEntries).toBe(true);
    expect(JSON.parse(localStorage.getItem('app_settings')!).markWrongEntries).toBe(true);

    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().markWrongEntries).toBe(false);
  });

  it('toggles celebrate completion from the settings menu', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    const settings = TestBed.inject(AppSettings);
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[1] as HTMLInputElement;

    // on by default — the die-hard opt-out is a real write, not a default
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().celebrateCompletion).toBe(false);
    expect(JSON.parse(localStorage.getItem('app_settings')!).celebrateCompletion).toBe(false);

    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().celebrateCompletion).toBe(true);
  });

  it('toggles sound effects from the settings menu', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    const settings = TestBed.inject(AppSettings);
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[2] as HTMLInputElement;

    // on by default — the silent opt-out is a real write, not a default
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().soundEffects).toBe(false);
    expect(JSON.parse(localStorage.getItem('app_settings')!).soundEffects).toBe(false);

    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().soundEffects).toBe(true);
  });

  it('toggles highlight numbers from the settings menu', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    const settings = TestBed.inject(AppSettings);
    const toggle = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__toggle',
    )[3] as HTMLInputElement;

    // on by default — the quiet board is a real write, not a default
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().highlightNumbers).toBe(false);
    expect(JSON.parse(localStorage.getItem('app_settings')!).highlightNumbers).toBe(false);

    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().highlightNumbers).toBe(true);
  });

  it('opens the settings menu with the default input mode radios, cell by default', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    // the model's fifth setting: a radio pair, not a checkbox — cell mode is
    // the default, so a fresh session starts the keypad in cell mode
    const menu = fixture.nativeElement.querySelector('.settings-menu');
    expect(menu.textContent).toContain('Default input mode');
    const radios = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__radio',
    );
    expect(radios.length).toBe(2);
    expect((radios[0] as HTMLInputElement).checked).toBe(true);
    expect((radios[1] as HTMLInputElement).checked).toBe(false);
  });

  it('switches the default input mode from the settings menu', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    const settings = TestBed.inject(AppSettings);
    const radios = (fixture.nativeElement as HTMLElement).querySelectorAll(
      '.settings-menu__radio',
    );

    // cell by default — opting into board mode is a real write, not a default
    (radios[1] as HTMLInputElement).checked = true;
    radios[1].dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().boardMode).toBe(true);
    expect(JSON.parse(localStorage.getItem('app_settings')!).boardMode).toBe(true);

    (radios[0] as HTMLInputElement).checked = true;
    radios[0].dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(settings.settings().boardMode).toBe(false);
  });

  it('closes the settings menu on a tap outside it', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);
    expect(fixture.nativeElement.querySelector('.settings-menu')).toBeTruthy();

    // a tap on the page body — outside the header — closes the menu
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('.settings-menu')).toBeNull();
  });
});
