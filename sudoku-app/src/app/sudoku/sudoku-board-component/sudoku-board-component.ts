import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  inject,
  signal,
} from '@angular/core';
import { SudokuCellComponent } from './sudoku-cell-component/sudoku-cell-component';
import { CellValue, ISudokuCell, InputMode, SudokuPuzzle } from '../models/sudoku-models';
import { cellValues } from '../models/sudoku-constants';
import { faPenToSquare } from '@fortawesome/free-regular-svg-icons';
import { faPencil, faPen } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { SudokuValidator } from '../../core/services/sudoku-validator';
import { CellConflicts } from '../domain/validation';

@Component({
  selector: 'app-sudoku-board',
  imports: [SudokuCellComponent, FontAwesomeModule],
  templateUrl: './sudoku-board-component.html',
  styleUrl: './sudoku-board-component.scss',
})
export class SudokuBoardComponent implements AfterViewInit, OnDestroy, OnChanges {
  faPenToSquare = faPenToSquare;
  faPencil = faPencil;
  faPen = faPen;

  protected readonly cellValues = cellValues;
  @Input({ required: true }) cells!: SudokuPuzzle;
  @Input() inputMode: InputMode = 'VALUE';
  /** Validates the board live and marks conflicting cells (a placed digit
   *  repeated in a row, column, or box). Off by default: the solve view stays
   *  paper-like; the new-puzzle view turns it on. */
  @Input() validate = false;

  /** Re-emits the cells' placed-value edits (tap, key, or check-picker choice —
   *  never pencil-mark toggles, which emit nothing) so a consumer can react to
   *  board changes. The new-puzzle view uses this to re-rate the puzzle's
   *  difficulty live. Wholesale replacements (a scan, a reset) change the `cells`
   *  input instead and do not fire this — those consumers drive their own
   *  recompute. */
  @Output() edited = new EventEmitter<void>();

  protected selectedValue: CellValue = '1';

  /** The conflicting cells and the units they violate. Cells mutate in place,
   *  so edits arrive through the cell's `edited` event rather than input
   *  changes; the whole board is recomputed each time (~240 reads — far too
   *  cheap to cache incrementally). */
  protected readonly conflicts = signal<ReadonlyMap<ISudokuCell, CellConflicts>>(new Map());

  private readonly host: HTMLElement;
  private readonly validator = inject(SudokuValidator);
  private resizeObserver?: ResizeObserver;
  private lastBoardSide = -1;

  constructor(private readonly elRef: ElementRef<HTMLElement>) {
    this.host = elRef.nativeElement;
  }

  ngOnChanges(): void {
    // the cells input may be replaced wholesale (a scan, a reset): revalidate
    this.revalidate();
  }

  ngAfterViewInit(): void {
    // the board's height depends on the view around it (the controls row, the
    // viewport), so watch the host rather than only window resizes. jsdom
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

  /** A cell's placed value changed (tap, key, or the check picker): revalidate
   *  the whole board and let consumers know (see `edited`). */
  protected cellEdited(): void {
    this.revalidate();
    this.edited.emit();
  }

  private revalidate(): void {
    if (!this.validate || this.cells.length === 0) {
      this.conflicts.set(new Map());
      return;
    }
    const byCell = new Map<ISudokuCell, CellConflicts>();
    for (const [index, units] of this.validator.findConflicts(this.cells)) {
      byCell.set(this.cells[Math.floor(index / 9)][index % 9], units);
    }
    this.conflicts.set(byCell);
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
      // a height-only change can leave the side untouched; rewriting the
      // same value would just invalidate layout
      return;
    }
    this.lastBoardSide = side;
    this.host.style.setProperty('--boardSide', `${side}px`);
  }
}
