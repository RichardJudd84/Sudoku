import {
  SolveState,
  TechniqueStep,
  bitOf,
  combinations,
  digitsOf,
  maskOf,
  popcount,
  runsOf,
  UNITS,
} from '../board';

/**
 * Naked subset of size `k`: `k` cells in one unit whose combined candidates are
 * exactly `k` digits. Those digits are confined to those cells, so they are
 * removed from every other empty cell of the unit. `k` is 2, 3, or 4 (pair,
 * triple, quad).
 */
export function findNakedSubset(
  state: SolveState,
  k: number,
  strategyId: string,
): TechniqueStep | null {
  for (const unit of UNITS) {
    const empties = unit.filter((cell) => state.grid[cell] === 0);
    if (empties.length < k) continue;

    for (const pick of combinations(empties.length, k)) {
      const subset = pick.map((position) => empties[position]);
      let union = 0;
      for (const cell of subset) union |= state.candidates[cell];
      if (popcount(union) !== k) continue;

      const subsetSet = new Set(subset);
      const eliminations: Array<{ index: number; digits: number[] }> = [];
      for (const cell of empties) {
        if (subsetSet.has(cell)) continue;
        const removed = state.candidates[cell] & union;
        if (removed) eliminations.push({ index: cell, digits: digitsOf(removed) });
      }
      if (eliminations.length > 0) {
        return {
          strategyId,
          eliminations,
          context: {
            cells: subset,
            units: [unit],
            lines: runsOf(eliminations.map((e) => e.index)),
          },
        };
      }
    }
  }
  return null;
}

/**
 * Hidden subset of size `k`: `k` digits that together can go in exactly `k`
 * cells of one unit. Those digits must occupy those cells, so every other
 * candidate is removed from them. `k` is 2, 3, or 4.
 */
export function findHiddenSubset(
  state: SolveState,
  k: number,
  strategyId: string,
): TechniqueStep | null {
  for (const unit of UNITS) {
    // Candidate cells per digit within this unit (only empty cells count).
    const cellsByDigit: number[][] = Array.from({ length: 10 }, () => []);
    for (let digit = 1; digit <= 9; digit++) {
      for (const cell of unit) {
        if (state.grid[cell] === 0 && state.candidates[cell] & bitOf(digit)) {
          cellsByDigit[digit].push(cell);
        }
      }
    }

    for (const pick of combinations(9, k)) {
      const digits = pick.map((position) => position + 1);
      if (digits.some((digit) => cellsByDigit[digit].length === 0)) continue;

      const cellSet = new Set<number>();
      for (const digit of digits) {
        for (const cell of cellsByDigit[digit]) cellSet.add(cell);
      }
      if (cellSet.size !== k) continue;

      const keep = maskOf(digits);
      const eliminations: Array<{ index: number; digits: number[] }> = [];
      for (const cell of cellSet) {
        const removed = state.candidates[cell] & ~keep;
        if (removed) eliminations.push({ index: cell, digits: digitsOf(removed) });
      }
      if (eliminations.length > 0) {
        return {
          strategyId,
          eliminations,
          context: {
            cells: [...cellSet],
            units: [unit],
            lines: runsOf(eliminations.map((e) => e.index)),
          },
        };
      }
    }
  }
  return null;
}
