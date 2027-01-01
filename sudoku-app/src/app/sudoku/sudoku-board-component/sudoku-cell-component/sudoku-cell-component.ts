import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ISudokuCell, CellValue, InputMode } from '../../models/sudoku-models';
import { cellValues } from '../../models/sudoku-constants';
import { KeyValuePipe } from '@angular/common';

@Component({
  selector: 'app-sudoku-cell',
  imports: [FormsModule, KeyValuePipe],
  templateUrl: './sudoku-cell-component.html',
  styleUrl: './sudoku-cell-component.scss',
})
export class SudokuCellComponent implements OnDestroy {
  @Input({ required: true }) cell!: ISudokuCell;
  @Input({ required: true }) selectedValue!: CellValue;
  @Input({ required: true }) inputMode!: InputMode;
  /** True while the cell's digit repeats another cell's in its row, column, or
   *  box (set by the board's validation, new-puzzle entry only). */
  @Input() conflicting = false;
  /** True while the cell's placed digit differs from the stored solution (the
   *  solve view's wrong-entry marking: the settings toggle, or an open hint
   *  card). Renders with the same red tint as `conflicting` — wrong is wrong,
   *  whatever the cause. */
  @Input() wrong = false;
  /** True while the board hides the player's pencil marks (a hint is on
   *  screen). A dumb display flag — the cell never learns why, and the marks
   *  themselves are never touched: they render again the moment it is false. */
  @Input() hideNotes = false;
  @Output() selectedValueChange = new EventEmitter<CellValue>();
  /** Emitted after a placed value changes (tap, key, or the check picker) so
   *  the board can revalidate. Pencil-mark toggles do not emit: candidates
   *  are suggestions, not claims, and are never validated. */
  @Output() edited = new EventEmitter<void>();
  /** Emitted on any tap on the cell — every input mode, whether or not the
   *  tap changes anything: a readonly cell, a pencil-mark toggle, or the
   *  check picker opening all count. The solve view closes its hint card on
   *  the player's first touch of the puzzle; the cell stays dumb about why. */
  @Output() clicked = new EventEmitter<void>();

  protected readonly cellValues = cellValues;
  /** True while the check picker of a flagged cell is open. */
  protected checking = false;

  @ViewChild('cellButton') private readonly cellButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('checkPicker') private readonly checkPicker?: ElementRef<HTMLElement>;

  private readonly host: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly cdr = inject(ChangeDetectorRef);
  /** Closes the picker when the user taps anywhere outside this cell. */
  private outsideClick?: (event: MouseEvent) => void;

  protected cellClicked() {
    // any tap is a touch of the puzzle, even one that changes nothing —
    // announced before the tap's own behavior, so a consumer (the solve
    // view's hint card) hears about the touch whatever the tap does
    this.clicked.emit();
    if (this.inputMode === 'PUZZLE' && this.cell.needsCheck) {
      // A bare tap must never change a flagged clue: it opens the check picker
      // (the scan's guess highlighted, its runner-up suggested), and only an
      // explicit choice there — or a typed digit — edits the cell and clears
      // the flag. Unflagged cells keep the direct set/clear behavior.
      if (this.checking) {
        this.closeCheckPicker();
      } else {
        this.openCheckPicker();
      }
      return;
    }
    this.setCellValue(this.selectedValue);
  }

  onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && this.checking) {
      this.closeCheckPicker();
      return;
    }
    const allowedKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    if (allowedKeys.includes(event.key)) {
      const newValue = event.key as CellValue;
      this.setCellValue(newValue);
      this.selectedValueChange.emit(newValue);
      if (this.checking) {
        // typing a digit is an explicit answer: the picker has served its purpose
        this.closeCheckPicker();
      }
    }
  }

  /** Confirms the scan's (or another) digit for a flagged cell. */
  protected chooseCandidate(candidate: CellValue) {
    this.cell.value = candidate;
    this.cell.readonly = true;
    this.confirmCheck();
  }

  /** Declares a flagged cell empty — the guess was wrong and there is no digit. */
  protected leaveEmpty() {
    this.cell.value = null;
    this.cell.readonly = false;
    this.confirmCheck();
  }

  ngOnDestroy(): void {
    this.closeCheckPicker();
  }

  /** True for a digit the recognizer offered as the runner-up competitor. */
  protected isSuggested(digit: CellValue): boolean {
    return digit !== this.cell.value && (this.cell.checkCandidates?.includes(digit) ?? false);
  }

  private openCheckPicker() {
    this.checking = true;
    this.outsideClick = (event: MouseEvent) => {
      if (!this.host.contains(event.target as Node)) {
        this.closeCheckPicker();
        // a plain DOM listener is invisible to this zoneless app, so the
        // closed picker would stay on screen until something else triggered
        // change detection — push it by hand (gotcha 9)
        this.cdr.detectChanges();
      }
    };
    document.addEventListener('click', this.outsideClick);
    // render the picker now so it can be measured and placed next to the cell
    // (the app is zoneless, so nothing else would run change detection here)
    this.cdr.detectChanges();
    this.positionCheckPicker();
  }

  private closeCheckPicker() {
    this.checking = false;
    if (this.outsideClick) {
      document.removeEventListener('click', this.outsideClick);
      this.outsideClick = undefined;
    }
  }

  private confirmCheck() {
    // The user's explicit choice supersedes the scan: the flag — and the
    // suggestions behind it — are spent.
    this.cell.needsCheck = false;
    this.cell.checkCandidates = undefined;
    this.closeCheckPicker();
    // both picker paths change the placed value: tell the board to revalidate
    this.edited.emit();
  }

  /**
   * Anchors the fixed-position picker under the tapped cell (above it near the
   * viewport's bottom edge), clamped inside the viewport. Fixed rather than
   * absolute because the board host clips its overflow (see the board's SCSS —
   * the ResizeObserver-loop guard), which would cut the picker off at the
   * board's edge.
   */
  private positionCheckPicker() {
    const picker = this.checkPicker?.nativeElement;
    const button = this.cellButton?.nativeElement;
    if (!picker || !button) {
      return;
    }
    const rect = button.getBoundingClientRect();
    // jsdom (and a pre-layout frame) measures 0; fall back to a sane size
    // for the picker at its minimum (3 × 60px digits + gaps + padding)
    const width = picker.offsetWidth || 220;
    const height = picker.offsetHeight || 290;
    const left = Math.min(
      Math.max(4, rect.left + rect.width / 2 - width / 2),
      window.innerWidth - width - 4,
    );
    const below = rect.bottom + 6;
    const top =
      below + height <= window.innerHeight - 4 ? below : Math.max(4, rect.top - height - 6);
    picker.style.left = `${left}px`;
    picker.style.top = `${top}px`;
  }

  private setCellValue(value: CellValue) {
    switch (this.inputMode) {
      case 'VALUE': {
        if (!this.cell.readonly) {
          this.cell.value = this.cell.value === value ? null : value;
          this.edited.emit();
        }
        break;
      }
      case 'POSSIBLE_VALUES': {
        if (!this.cell.readonly) {
          // The paper cycle: write, strike, erase. An untouched slot (`null`)
          // takes the selected digit as a written candidate (`true`); a
          // written one is struck through (`false`); a struck one is erased
          // back to blank (`null`).
          const current = this.cell.possibleValues[value];
          this.cell.possibleValues[value] =
            current === null ? true : current === true ? false : null;
        }
        break;
      }
      case 'PUZZLE': {
        this.cell.value = this.cell.value === value ? null : value;
        this.cell.readonly = this.cell.value !== null;
        // The user's entry supersedes the scan's guess, flag or not.
        this.cell.needsCheck = false;
        this.cell.checkCandidates = undefined;
        this.edited.emit();
        break;
      }
    }
  }
}
