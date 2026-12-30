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

      const rows = new Set(cells.map(rowOf));
      const cols = new Set(cells.map(colOf));

      if (rows.size === 1) {
        const step = eliminateAlongLine(state, digit, cells, ROWS[rowOf(cells[0])], box);
        if (step)
          return {
            strategyId: 'pointing',
            eliminations: step,
            context: { cells, units: [box], lines: runsOf(step.map((e) => e.index)) },
          };
      } else if (cols.size === 1) {
        const step = eliminateAlongLine(state, digit, cells, COLS[colOf(cells[0])], box);
        if (step)
          return {
            strategyId: 'pointing',
            eliminations: step,
            context: { cells, units: [box], lines: runsOf(step.map((e) => e.index)) },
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

      const step = eliminateAlongLine(state, digit, cells, BOXES[boxOf(cells[0])], line);
      if (step)
        return {
          strategyId: 'claiming',
          eliminations: step,
          context: { cells, units: [line], lines: runsOf(step.map((e) => e.index)) },
        };
    }
  }
  return null;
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
