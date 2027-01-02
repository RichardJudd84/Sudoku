import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ISudokuCell, CellValue, InputMode } from '../../models/sudoku-models';
import { clearAllMarks } from '../../domain/notes';
import { KeyValuePipe } from '@angular/common';

@Component({
  selector: 'app-sudoku-cell',
  imports: [FormsModule, KeyValuePipe],
  templateUrl: './sudoku-cell-component.html',
  styleUrl: './sudoku-cell-component.scss',
})
export class SudokuCellComponent {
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
  /** Whether the value-match echo renders: every cell holding the selected
   *  value wears the bold digit (and the matching candidate highlights in
   *  notes mode). Driven by the settings menu's Highlight numbers toggle,
   *  through the board — on by default. A dumb display flag like `hideNotes`:
   *  the cell never learns why, and the selected value itself is untouched
   *  (board-mode taps still place it, the keypad still mirrors it). */
  @Input() highlightNumbers = true;
  /** True while this is the cell the board's keypad targets (the tap that
   *  selected it): a ring marks the selection. Distinct from `selected`,
   *  which is the value-match idiom (bold digit) the board's `selectedValue`
   *  drives — in cell mode that value follows the selected cell's placed
   *  value, so every cell holding it echoes the bold. */
  @Input() focused = false;
  /** True while the keypad surface is showing and the board is in CELL mode:
   *  a tap only selects the cell (the ring) and never applies anything — the
   *  keypad keys are the only input path, so the tap must not also apply the
   *  armed digit. The board drives it from `!boardMode`: cell mode (the
   *  default) selects only; board mode performs the armed action (see
   *  `armedEraser`). */
  @Input() selectOnly = false;
  /** True while the keypad's eraser holds the arm (board mode only): the next
   *  tap on this cell ERASES it — the value in value mode, every candidate in
   *  notes mode, the clue's bookkeeping in PUZZLE mode — instead of placing
   *  the armed digit. A digit key disarms the eraser, so the two are
   *  mutually exclusive. Cell mode ignores it (the eraser acts on the
   *  selected cell the moment it is pressed). It also silences the
   *  value-match echo: the armed digit is suspended, so every bold/candidate
   *  echo of it goes quiet until the eraser is disarmed. */
  @Input() armedEraser = false;
  /** The value the hint's suggested digit would place on this cell, while it
   *  is the target of the hint on the board: a solid ring in the hint's own
   *  colour — the keypad-target idiom's shape, in the hint channel — marks the
   *  cell, and the digit sits inside as a ghost placeholder: the move the
   *  chain leads to, marked before the player makes it. Null on every other
   *  cell, and on this one the moment the hint closes or the digit lands (the
   *  ghost never renders over a placed value). A dumb display flag like
   *  `hideNotes`: the cell never learns why — and nothing about it is
   *  editable state (the hint's own keypad path performs the placement). */
  @Input() hintValue: CellValue | null = null;
  @Output() selectedValueChange = new EventEmitter<CellValue>();
  /** Emitted after a placed value changes on this cell (a board-mode tap
   *  performing the armed action, an armed-eraser tap, or a typed digit) so
   *  the board can revalidate. The check-mode keypad's answers edit the cell
   *  through the board, which announces them itself. Pencil-mark toggles do
   *  not emit: candidates are suggestions, not claims, and are never
   *  validated. */
  @Output() edited = new EventEmitter<void>();
  /** Emitted on any tap on the cell — every input mode, whether or not the
   *  tap changes anything: a readonly cell, a pencil-mark toggle, or a
   *  flagged clue's select-only tap all count. The solve view closes its hint
   *  card on the player's first touch of the puzzle; the cell stays dumb
   *  about why. */
  @Output() clicked = new EventEmitter<void>();

  protected cellClicked() {
    // any tap is a touch of the puzzle, even one that changes nothing —
    // announced before the tap's own behavior, so a consumer (the solve
    // view's hint card) hears about the touch whatever the tap does
    this.clicked.emit();
    // A flagged clue is never edited by a bare tap — in every keypad mode:
    // the tap only selects it, and the board's keypad turns into the cell's
    // check surface, where every key is an explicit answer (gotcha 16 — a
    // wrong readonly clue is the worst scan failure). Only an answer on the
    // check-mode keypad — or a typed digit — edits the cell and spends the
    // flag. Unflagged cells keep the direct behavior below.
    if (this.inputMode === 'PUZZLE' && this.cell.needsCheck) {
      return;
    }
    if (this.selectOnly) {
      // cell mode: the tap only selects (the board rings it) — the keypad
      // keys are the only input path, nothing is applied here
      return;
    }
    // board mode: the tap performs the armed action — the eraser while it
    // holds the arm, otherwise the armed digit
    if (this.armedEraser) {
      this.eraseArmed();
      return;
    }
    this.setCellValue(this.selectedValue);
  }

  /** Board mode with the eraser armed: the tap erases this cell — the placed
   *  value (value mode), every candidate (notes mode — silent, candidates are
   *  never validated), or the clue's bookkeeping (PUZZLE mode: the value
   *  clears and the cell un-readonlys, the leave-empty act; a flagged cell
   *  never reaches here — its tap only selects it for the check-mode keypad,
   *  gotcha 16). Mirrors the keypad's cell-mode eraser and the check-mode
   *  Empty answer's PUZZLE bookkeeping. */
  private eraseArmed() {
    switch (this.inputMode) {
      case 'VALUE': {
        if (!this.cell.readonly) {
          this.cell.value = null;
          this.edited.emit();
        }
        break;
      }
      case 'POSSIBLE_VALUES': {
        if (!this.cell.readonly) {
          clearAllMarks(this.cell.possibleValues);
          // silent: candidates are suggestions, not claims — no revalidation
        }
        break;
      }
      case 'PUZZLE': {
        this.cell.value = null;
        this.cell.readonly = false;
        this.edited.emit();
        break;
      }
    }
  }

  onKeyDown(event: KeyboardEvent) {
    const allowedKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    if (allowedKeys.includes(event.key)) {
      const newValue = event.key as CellValue;
      this.setCellValue(newValue);
      this.selectedValueChange.emit(newValue);
    }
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
