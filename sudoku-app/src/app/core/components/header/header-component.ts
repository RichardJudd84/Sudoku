import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faBookOpen, faGear } from '@fortawesome/free-solid-svg-icons';
import { StrategiesOverlay } from '../../services/strategies-overlay';
import { AppSettings } from '../../services/app-settings';

@Component({
  selector: 'header-component',
  imports: [FontAwesomeModule],
  templateUrl: './header-component.html',
  styleUrl: './header-component.scss',
})
export class HeaderComponent implements OnInit, AfterViewInit, OnDestroy {
  faBookOpen = faBookOpen;
  faGear = faGear;

  protected readonly strategies = inject(StrategiesOverlay);
  protected readonly settings = inject(AppSettings);

  protected title = '';

  /** Whether the settings menu is open. Owned here (not the service): the
   *  menu's open state is a view concern, its contents are the settings. */
  protected settingsOpen = false;

  /** The menu's "mark wrong entries" toggle: a template event handler, so
   *  the write's signal update re-renders the checkbox without any manual
   *  marking (the zoneless app's contract — gotcha 9 only bites native
   *  listeners and promise continuations). */
  protected onMarkWrongEntriesChange(event: Event): void {
    this.settings.update({
      markWrongEntries: (event.target as HTMLInputElement).checked,
    });
  }

  /** The menu's "celebrate completion" toggle: the same shape as the
   *  mark-wrong-entries handler — a template event handler, so the write's
   *  signal update re-renders the checkbox without any manual marking. */
  protected onCelebrateCompletionChange(event: Event): void {
    this.settings.update({
      celebrateCompletion: (event.target as HTMLInputElement).checked,
    });
  }

  /** The menu's "sound effects" toggle: the same shape as the others — a
   *  template event handler, so the write's signal update re-renders the
   *  checkbox without any manual marking. */
  protected onSoundEffectsChange(event: Event): void {
    this.settings.update({
      soundEffects: (event.target as HTMLInputElement).checked,
    });
  }

  /** The menu's "highlight numbers" toggle: the same shape as the others — a
   *  template event handler, so the write's signal update re-renders the
   *  checkbox without any manual marking. */
  protected onHighlightNumbersChange(event: Event): void {
    this.settings.update({
      highlightNumbers: (event.target as HTMLInputElement).checked,
    });
  }

  /** The menu's "default input mode" radios — the keypad's persisted default
   *  mode: CELL mode (a tap only selects; the keys act on the selected cell)
   *  vs BOARD mode (a key arms an action and the next cell tap performs it).
   *  A radio's change fires only on the option that BECAME selected, so each
   *  radio names its own mode in the template; the write persists the DEFAULT
   *  the keypad's Board/Cell toggle starts from each session (the in-session
   *  switch never writes back). */
  protected onDefaultInputModeChange(mode: 'cell' | 'board'): void {
    this.settings.update({ boardMode: mode === 'board' });
  }

  private outsideClick?: (event: MouseEvent) => void;
  private readonly host: HTMLElement;

  constructor(
    private readonly activatedRoute: ActivatedRoute,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
    host: ElementRef<HTMLElement>,
  ) {
    this.host = host.nativeElement;
  }

  ngOnInit() {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let route = this.activatedRoute;
      while (route.firstChild) route = route.firstChild;
      this.title = route.snapshot.title ?? '';
    });
  }

  ngAfterViewInit(): void {
    // the gear button carries the menu: bind Escape at the document level
    document.addEventListener('keydown', this.onDocumentKeydown);
  }

  ngOnDestroy(): void {
    this.closeSettings();
    document.removeEventListener('keydown', this.onDocumentKeydown);
  }

  protected onDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.settingsOpen) {
      this.closeSettings();
      // a plain DOM listener is invisible to this zoneless app, so the closed
      // menu would stay on screen until something else triggered change
      // detection — push it by hand (gotcha 9)
      this.cdr.detectChanges();
    }
  };

  protected toggleSettings(): void {
    if (this.settingsOpen) {
      this.closeSettings();
    } else {
      this.openSettings();
    }
  }

  private openSettings(): void {
    this.settingsOpen = true;
    this.outsideClick = (event: MouseEvent) => {
      if (!this.host.contains(event.target as Node)) {
        this.closeSettings();
        // a plain DOM listener is invisible to this zoneless app, so the closed
        // menu would stay on screen until something else triggered change
        // detection — push it by hand (gotcha 9)
        this.cdr.detectChanges();
      }
    };
    document.addEventListener('click', this.outsideClick);
    // render the menu now: the app is zoneless, so nothing else would run
    // change detection here (gotcha 9)
    this.cdr.detectChanges();
  }

  private closeSettings(): void {
    if (!this.settingsOpen) {
      return;
    }
    this.settingsOpen = false;
    if (this.outsideClick) {
      document.removeEventListener('click', this.outsideClick);
      this.outsideClick = undefined;
    }
  }
}
