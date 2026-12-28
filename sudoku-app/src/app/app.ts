import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './core/components/header/header-component';
import { UpdatePromptComponent } from './core/components/update-prompt/update-prompt-component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, HeaderComponent, UpdatePromptComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly title = signal('sudoku-app');
}
