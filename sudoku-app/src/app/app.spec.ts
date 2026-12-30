import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { fakeSwUpdate } from './testing/sw-update';
import { settle } from './testing/settle';

describe('App', () => {
  beforeEach(() => {
    localStorage.clear(); // hermetic: the settings service reads the save at construction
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

  it('toggles the notes setting from the menu and persists it', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('header-component button.settings-link')
      ?.click();
    await settle(fixture);

    const toggle = fixture.nativeElement.querySelector(
      '.settings-menu__toggle',
    ) as HTMLButtonElement;
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    // the nested auto-eliminate row is hidden while notes are off
    expect(fixture.nativeElement.querySelector('.settings-menu__row--nested')).toBeNull();

    toggle.click();
    await settle(fixture);

    expect(fixture.nativeElement.querySelector('.settings-menu__toggle')?.getAttribute('aria-checked')).toBe('true');
    // notes on: the auto-eliminate setting surfaces — off by default, the
    // paper-like experience the player opts out of by switching it on
    const nested = fixture.nativeElement.querySelector(
      '.settings-menu__row--nested .settings-menu__toggle',
    ) as HTMLButtonElement;
    expect(nested).toBeTruthy();
    expect(nested.getAttribute('aria-checked')).toBe('false');
    // and the write landed in localStorage under the settings key
    expect(JSON.parse(localStorage.getItem('app_settings')!)).toEqual({
      notesActive: true,
      autoEliminate: false,
    });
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
