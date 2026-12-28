import { SolveState, TechniqueStep, bitOf, digitsOf, popcount, UNITS } from '../board';

/**
 * A cell with exactly one candidate must take it. The simplest technique, and
 * the first the driver tries.
 */
export function findNakedSingle(state: SolveState): TechniqueStep | null {
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0 && popcount(state.candidates[i]) === 1) {
      return {
        strategyId: 'naked-single',
        placements: [{ index: i, digit: digitsOf(state.candidates[i])[0] }],
      };
    }
  }
  return null;
}

/**
 * A digit that has exactly one candidate cell within a unit (row, column, or
 * box) must go there, even if that cell holds other candidates too. Returns a
 * placement (which also clears the cell's other candidates).
 */
export function findHiddenSingle(state: SolveState): TechniqueStep | null {
  for (const unit of UNITS) {
    const placed = new Set<number>();
    for (const cell of unit) {
      if (state.grid[cell] !== 0) placed.add(state.grid[cell]);
    }
    for (let digit = 1; digit <= 9; digit++) {
      if (placed.has(digit)) continue;
      let onlyCell = -1;
      let count = 0;
      for (const cell of unit) {
        if (state.grid[cell] === 0 && state.candidates[cell] & bitOf(digit)) {
          onlyCell = cell;
          count++;
          if (count > 1) break;
        }
      }
      if (count === 1) {
        return {
          strategyId: 'hidden-single',
          placements: [{ index: onlyCell, digit }],
        };
      }
    }
  }
  return null;
}
