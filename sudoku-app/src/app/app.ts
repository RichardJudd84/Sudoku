import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './core/components/header/header-component';
import { UpdatePromptComponent } from './core/components/update-prompt/update-prompt-component';
import { StrategyGuideComponent } from './views/strategy-guide/strategy-guide';
import { StrategiesOverlay } from './core/services/strategies-overlay';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, HeaderComponent, UpdatePromptComponent, StrategyGuideComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = signal('sudoku-app');

  /** Drives the strategies overlay in the template — opening it never
   *  navigates, so the view underneath keeps its state. */
  protected readonly strategies = inject(StrategiesOverlay);
}
