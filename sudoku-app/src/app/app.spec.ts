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

  it('navigates to the strategies guide from the header link', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'header-component a[routerLink]',
    );
    expect(link?.getAttribute('aria-label')).toBe('Solving strategies');

    link?.click();
    await settle(fixture);

    expect(TestBed.inject(Router).url).toBe('/strategies');
  });
});
