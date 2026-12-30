import {
  SolveState,
  TechniqueStep,
  bitOf,
  boxOf,
  rowOf,
  colOf,
  ROWS,
  COLS,
  BOXES,
  runsOf,
} from '../board';

/**
 * Pointing: when every candidate for a digit within one box lies in a single
 * row (or column), the digit cannot appear elsewhere on that row (or column),
 * so it is removed from the rest of the line outside the box.
 */
export function findPointing(state: SolveState): TechniqueStep | null {
  for (const box of BOXES) {
    const placed = new Set<number>();
    for (const cell of box) {
      if (state.grid[cell] !== 0) placed.add(state.grid[cell]);
    }

    for (let digit = 1; digit <= 9; digit++) {
      if (placed.has(digit)) continue;

      const cells: number[] = [];
      for (const cell of box) {
        if (state.grid[cell] === 0 && state.candidates[cell] & bitOf(digit)) {
          cells.push(cell);
        }
      }
      if (cells.length < 2) continue; // 0 or 1 candidates: not a pointing pattern

      const digitCells = digitCellsOf(state, digit);

      const rows = new Set(cells.map(rowOf));
      const cols = new Set(cells.map(colOf));

      if (rows.size === 1) {
        const line = ROWS[rowOf(cells[0])];
        const step = eliminateAlongLine(state, digit, cells, line, box);
        if (step)
          return {
            strategyId: 'pointing',
            eliminations: step,
            // The pair the technique reasons about: the box the pattern is
            // confined in, and the line the digit claims — the overlay shades
            // both, the claimed line green (the eliminations land inside it)
            // and the box blue, so the whole picture (box ∩ line) is on the
            // board.
            context: {
              cells,
              digit,
              digitCells,
              units: [box, line],
              lines: runsOf(step.map((e) => e.index)),
            },
          };
      } else if (cols.size === 1) {
        const line = COLS[colOf(cells[0])];
        const step = eliminateAlongLine(state, digit, cells, line, box);
        if (step)
          return {
            strategyId: 'pointing',
            eliminations: step,
            context: {
              cells,
              digit,
              digitCells,
              units: [box, line],
              lines: runsOf(step.map((e) => e.index)),
            },
          };
      }
    }
  }
  return null;
}

/**
 * Claiming (box-line reduction): when every candidate for a digit within one
 * row (or column) lies inside a single box, the digit cannot appear elsewhere
 * in that box, so it is removed from the rest of the box outside the line.
 */
export function findClaiming(state: SolveState): TechniqueStep | null {
  for (const line of [...ROWS, ...COLS]) {
    const placed = new Set<number>();
    for (const cell of line) {
      if (state.grid[cell] !== 0) placed.add(state.grid[cell]);
    }

    for (let digit = 1; digit <= 9; digit++) {
      if (placed.has(digit)) continue;

      const cells: number[] = [];
      for (const cell of line) {
        if (state.grid[cell] === 0 && state.candidates[cell] & bitOf(digit)) {
          cells.push(cell);
        }
      }
      if (cells.length < 2) continue;

      const boxes = new Set(cells.map(boxOf));
      if (boxes.size !== 1) continue;

      const digitCells = digitCellsOf(state, digit);
      const box = BOXES[boxOf(cells[0])];
      const step = eliminateAlongLine(state, digit, cells, box, line);
      if (step)
        return {
          strategyId: 'claiming',
          eliminations: step,
          // The mirror of pointing: the line the pattern lies in, and the box
          // the digit claims — shaded as the pair it reasons about, the
          // claimed box green (the eliminations land inside it) and the line
          // blue.
          context: {
            cells,
            digit,
            digitCells,
            units: [line, box],
            lines: runsOf(step.map((e) => e.index)),
          },
        };
    }
  }
  return null;
}

/**
 * The digit's footprint: every empty cell that currently holds `digit` as a
 * candidate — the overlay's spotlight. Points at the cells the technique can
 * reason about and the cells it eliminates from alike.
 */
function digitCellsOf(state: SolveState, digit: number): number[] {
  const cells: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit)) {
      cells.push(i);
    }
  }
  return cells;
}

/**
 * Removes `digit` from every candidate cell of `line` that is outside `exclude`
 * (the box or line the pattern is anchored in) and is not one of `anchorCells`.
 * Returns the elimination list, or `null` when nothing would be removed.
 */
function eliminateAlongLine(
  state: SolveState,
  digit: number,
  anchorCells: number[],
  line: number[],
  exclude: number[],
): Array<{ index: number; digits: number[] }> | null {
  const anchor = new Set(anchorCells);
  const excluded = new Set(exclude);
  const eliminations: Array<{ index: number; digits: number[] }> = [];

  for (const cell of line) {
    if (anchor.has(cell) || excluded.has(cell)) continue;
    if (state.grid[cell] === 0 && state.candidates[cell] & bitOf(digit)) {
      eliminations.push({ index: cell, digits: [digit] });
    }
  }
  return eliminations.length > 0 ? eliminations : null;
}
