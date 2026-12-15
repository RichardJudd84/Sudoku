import { AfterViewInit, Component, ElementRef, Input, OnDestroy } from '@angular/core';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, InputMode, SudokuCell, SudokuPuzzle } from '../models/sudoku-models';
import { cellValues } from '../models/sudoku-constants';
import { faPenToSquare } from '@fortawesome/free-regular-svg-icons';
import { faPencil, faPen } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { SudokuDataProvider } from '../../core/services/sudoku-data-provider';
import { Router } from '@angular/router';

@Component({
  selector: 'app-sudoku-board',
  imports: [SudokuCellComponent, FontAwesomeModule],
  templateUrl: './sudoku-board-component.html',
  styleUrl: './sudoku-board-component.scss',
})
export class SudokuBoardComponent implements AfterViewInit, OnDestroy {
  faPenToSquare = faPenToSquare;
  faPencil = faPencil;
  faPen = faPen;

  protected readonly cellValues = cellValues;
  @Input({ required: true }) cells!: SudokuPuzzle;
  @Input() inputMode: InputMode = 'VALUE';

  protected selectedValue: CellValue = '1';

  private readonly host: HTMLElement;
  private resizeObserver?: ResizeObserver;
  private lastBoardSide = -1;

  constructor(
    private readonly elRef: ElementRef<HTMLElement>,
    private readonly dataProvider: SudokuDataProvider,
    private readonly router: Router,
  ) {
    this.host = elRef.nativeElement;
  }

  ngAfterViewInit(): void {
    // the board's height depends on the view around it (the hint row wraps on a
    // narrow phone), so watch the host rather than only window resizes. jsdom
    // has no ResizeObserver; there the specs never measure.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.updateBoardSide());
      this.resizeObserver.observe(this.host);
    }
    this.updateBoardSide();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  protected selectValue(value: CellValue) {
    this.selectedValue = value;
  }

  protected inputModeControlClicked() {
    switch (this.inputMode) {
      case 'VALUE': {
        this.inputMode = 'POSSIBLE_VALUES';
        break;
      }
      case 'POSSIBLE_VALUES': {
        this.inputMode = 'VALUE';
        break;
      }
    }
  }

  protected savePuzzle() {
    this.dataProvider.savePuzzle(this.cells);
    this.router.navigate(['/sudoku/play']);
  }

  /**
   * Sizes the board from the host's measured size (replaces the former
   * container-query formula min(100cqw, calc((100cqh - 16px) * 0.9)));
   * cqw/cqh were the host's content-box size, i.e. clientWidth/clientHeight minus padding.
   */
  private updateBoardSide(): void {
    const style = getComputedStyle(this.host);
    const padH = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const padV = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const widthLimit = this.host.clientWidth - padH;
    const heightLimit = (this.host.clientHeight - padV - 16) * 0.9;
    const side = Math.max(0, Math.min(widthLimit, heightLimit));
    if (side === this.lastBoardSide) {
      // a height-only change (e.g. the hint wrapping) can leave the side
      // untouched; rewriting the same value would just invalidate layout
      return;
    }
    this.lastBoardSide = side;
    this.host.style.setProperty('--boardSide', `${side}px`);
  }
}
