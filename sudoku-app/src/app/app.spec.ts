import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { fakeSwUpdate } from './testing/sw-update';
import { settle } from './testing/settle';

describe('App', () => {
  beforeEach(() => {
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
    expect(compiled.querySelector('header-component h1')?.textContent).toContain(
      'Sudoku: Enter puzzle',
    );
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
});
