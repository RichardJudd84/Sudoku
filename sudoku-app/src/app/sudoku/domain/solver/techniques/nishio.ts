import { SolveState, TechniqueStep, applyStep, bitOf, digitsOf, popcount, UNITS } from '../board';

/**
 * Nishio (human-style trial and error).
 *
 * Assume a candidate in a cell, propagate with singles only (naked and hidden
 * — the deductions a human can follow without backtracking), and watch for a
 * contradiction: an empty cell left with no candidates. If the assumption
 * leads to a contradiction, the candidate is false in the original cell and
 * can be removed from it.
 *
 * This is deliberately NOT full backtracking: a complete search would solve
 * every puzzle computationally and cap every rating at the easiest technique.
 * A stalemate (no singles left, no contradiction) proves nothing, so the
 * assumption is simply abandoned.
 *
 * Soundness: every elimination applied so far is sound, so the state's
 * candidate sets are supersets of every valid completion of the original
 * puzzle. If `state + (cell = d)` has no valid completion, then neither does
 * the original puzzle with `cell = d` — so `d` can be removed from `cell`.
 *
 * Deterministic: cells scanned row-major, candidates ascending; the first
 * contradiction found wins.
 */
export function findNishio(state: SolveState): TechniqueStep | null {
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] !== 0) continue;
    const mask = state.candidates[i];
    if (popcount(mask) < 2) continue;

    for (const digit of digitsOf(mask)) {
      if (contradictsAfterTrial(state, i, digit)) {
        return {
          strategyId: 'nishio',
          eliminations: [{ index: i, digits: [digit] }],
          context: { cells: [i] },
        };
      }
    }
  }
  return null;
}

/**
 * Places `digit` in `cell`, propagates singles to a fixpoint, and reports
 * whether the result is a contradiction (an empty cell with no candidates).
 * A solved board or a stalemate is not a contradiction.
 */
function contradictsAfterTrial(state: SolveState, cell: number, digit: number): boolean {
  const placed = applyStep(state, {
    strategyId: 'nishio',
    placements: [{ index: cell, digit }],
  });
  if (placed === null) return false; // illegal trial — ignore

  let current = placed;
  for (;;) {
    const step = propagateSingle(current);
    if (step === null) break;
    const next = applyStep(current, step);
    if (next === null) return true; // the single is illegal — contradiction
    current = next;
    if (current.grid.every((value) => value !== 0)) return false; // solved
  }

  // Contradiction: an empty cell lost its last candidate.
  return current.candidates.some((mask, index) => current.grid[index] === 0 && mask === 0);
}

/**
 * One naked or hidden single placement, or null when no single remains.
 * Mirrors the driver's first two techniques, condensed for the trial loop.
 */
function propagateSingle(state: SolveState): TechniqueStep | null {
  // Naked single: a cell with exactly one candidate.
  for (let i = 0; i < 81; i++) {
    if (state.grid[i] === 0 && popcount(state.candidates[i]) === 1) {
      return {
        strategyId: 'nishio',
        placements: [{ index: i, digit: digitsOf(state.candidates[i])[0] }],
      };
    }
  }

  // Hidden single: a digit with one candidate cell in a unit.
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
        return { strategyId: 'nishio', placements: [{ index: onlyCell, digit }] };
      }
    }
  }
  return null;
}
