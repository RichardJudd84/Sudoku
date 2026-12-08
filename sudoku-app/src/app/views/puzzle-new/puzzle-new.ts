import { ChangeDetectorRef, Component, ElementRef, inject, ViewChild } from '@angular/core';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { SudokuScanner, ScanFailure, ScanResult } from '../../core/services/sudoku-scanner';
import { CellValue, SudokuPuzzle } from '../../sudoku/models/sudoku-models';
import { SudokuBoardComponent } from '../../sudoku/sudoku-board-component/sudoku-board-component';
import { SudokuControlsComponent } from '../../sudoku/sudoku-contols-component/sudoku-controls-component';
import { SudokuBuilder } from '../../core/services/sudoku-builder';
import { PlayControlComponent } from '../../sudoku/sudoku-contols-component/controls/play-control';
import { ResetControlComponent } from '../../sudoku/sudoku-contols-component/controls/reset-control';
import { ScanControlComponent } from '../../sudoku/sudoku-contols-component/controls/scan-control';
import { Router } from '@angular/router';

@Component({
  selector: 'app-puzzle-load',
  imports: [
    SudokuBoardComponent,
    SudokuControlsComponent,
    ResetControlComponent,
    PlayControlComponent,
    ScanControlComponent,
  ],
  templateUrl: './puzzle-new.html',
  styleUrl: './puzzle-new.scss',
})
export class PuzzleNewComponent {
  puzzle: SudokuPuzzle;
  scanning = false;
  message: string | null = null;

  // the scan resolves on a promise chain that is not tracked by the zone (the
  // lazy `import()` of the recognizer is not zone-patched), so the busy overlay
  // and the summary are pushed to change detection by hand.
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild('photo') private readonly photoInput!: ElementRef<HTMLInputElement>;

  constructor(
    private readonly dataProvider: SudokuDataProvider,
    private readonly builder: SudokuBuilder,
    private readonly scanner: SudokuScanner,
    private readonly router: Router,
  ) {
    this.puzzle = this.builder.getNewPuzzle();
  }

  protected clearPuzzle() {
    this.puzzle = this.builder.getNewPuzzle();
  }

  protected play() {
    this.dataProvider.savePuzzle(this.puzzle);
    this.router.navigate(['play']);
  }

  /** Opens the photo picker (camera on phones, file chooser elsewhere). */
  protected pickPhoto() {
    if (!this.scanning) {
      this.photoInput.nativeElement.click();
    }
  }

  /**
   * Reads the chosen photo and replaces the board with the recognized givens.
   * The recognition runs on the main thread in a lazy chunk, so `scanning` drives
   * the busy overlay and is cleared when the grid arrives (or the failure message
   * is shown). `markForCheck` is required: the promise continuation runs outside
   * the zone, so nothing else would refresh the DOM.
   */
  protected async photoChosen(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ''; // let the same file be picked again
    if (!file) {
      return;
    }

    this.scanning = true;
    this.message = null;
    try {
      const result = await this.scanner.scan(new Uint8Array(await file.arrayBuffer()));
      this.puzzle = this.buildPuzzle(result);
      this.message = this.summary(result);
    } catch (error) {
      this.message = error instanceof ScanFailure ? error.message : 'The photo could not be read.';
    } finally {
      this.scanning = false;
      this.cdr.markForCheck();
    }
  }

  /** A fresh grid whose recognized clues are readonly givens. */
  private buildPuzzle(result: ScanResult): SudokuPuzzle {
    const puzzle = this.builder.getNewPuzzle();
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const digit = result.grid[row][col];
        if (digit > 0) {
          puzzle[row][col] = this.builder.getNewCell(digit.toString() as CellValue);
        }
      }
    }
    return puzzle;
  }

  private summary(result: ScanResult): string {
    const parts = [`${result.clues} clues read`];
    if (result.unrecognized > 0) {
      parts.push(`${result.unrecognized} cell(s) left empty - check them`);
    }
    return parts.join(', ');
  }
}
