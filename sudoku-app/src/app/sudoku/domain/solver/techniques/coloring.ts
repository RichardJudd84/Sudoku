import { SolveState, TechniqueStep, bitOf, runsOf, sees, UNITS } from '../board';

/**
 * Simple Coloring.
 *
 * For one digit, the cells holding it as a candidate form chains linked by
 * strong links (two cells that are the only candidates for the digit in a
 * shared unit — one of the pair must hold the digit). Each connected chain is
 * two-coloured by alternation. Two sound rules follow:
 *
 *  1. A cell that sees cells of both colours of one chain cannot hold the
 *     digit: whichever state the chain is in (colour A true, or colour B
 *     true), the cell would share a unit with a same-digit cell.
 *  2. If two cells of the same colour share a unit, that colour is false
 *     everywhere (both would hold the digit), so the digit is removed from
 *     every cell of that colour.
 *
 * Deterministic: digits 1..9, chain components in first-found order, cells
 * row-major.
 */
export function findSimpleColoring(state: SolveState): TechniqueStep | null {
  const eliminations: Array<{ index: number; digits: number[] }> = [];
  // The chain cells behind the eliminations — the pattern the hint draws.
  const patternCells = new Set<number>();

  for (let digit = 1; digit <= 9; digit++) {
    for (const comp of colorComponents(state, digit)) {
      if (comp.length < 2) continue; // no strong links — nothing to colour
      const coloring = twoColor(comp);
      if (coloring === null) continue; // odd cycle — not two-colourable
      const [colorA, colorB] = coloring;

      const aConflicts = conflictsInUnits(colorA);
      const bConflicts = conflictsInUnits(colorB);
      if (aConflicts && bConflicts) continue; // both states impossible — skip

      const before = eliminations.length;

      // Rule 2: the conflicting colour is false everywhere.
      if (aConflicts || bConflicts) {
        const falseColor = aConflicts ? colorA : colorB;
        for (const cell of falseColor) {
          if (state.candidates[cell] & bitOf(digit)) {
            eliminations.push({ index: cell, digits: [digit] });
          }
        }
      }

      // Rule 1: cells seeing both colours cannot hold the digit.
      for (let i = 0; i < 81; i++) {
        if (state.grid[i] !== 0 || !(state.candidates[i] & bitOf(digit))) continue;
        const seesA = colorA.some((c) => sees(i, c));
        const seesB = colorB.some((c) => sees(i, c));
        if (seesA && seesB) {
          eliminations.push({ index: i, digits: [digit] });
        }
      }

      if (eliminations.length > before) {
        for (const cell of comp) patternCells.add(cell);
      }
    }
  }

  const unique = dedupe(eliminations);
  return unique.length > 0
    ? {
        strategyId: 'simple-coloring',
        eliminations: unique,
        context: { cells: [...patternCells], lines: runsOf(unique.map((e) => e.index)) },
      }
    : null;
}

/**
 * Multi-Coloring.
 *
 * Two separate chains of the same digit that see each other. Each chain is
 * two-coloured; align the colours so a cell of one chain sees a same-coloured
 * cell of the other (always possible: if the seeing pair has different
 * labels, relabel one chain). Call the aligned colour blue and the other red.
 * Then any cell outside the chains that sees a red cell of each chain cannot
 * hold the digit:
 *
 *   suppose T held the digit and saw red cell r1 of chain 1. Then r1 ≠ d, so
 *   chain 1 cannot be in its red state (that would put d on r1) — chain 1 is
 *   blue, putting d on every blue cell. Symmetrically, from T seeing red cell
 *   r2 of chain 2, chain 2 is blue. But the aligned blue cells of the two
 *   chains see each other and cannot both hold the digit — contradiction.
 *
 * Cells of the chains themselves are left alone (their digits are governed by
 * the chain states, not by this rule).
 */
export function findMultiColoring(state: SolveState): TechniqueStep | null {
  const eliminations: Array<{ index: number; digits: number[] }> = [];
  // The two chains' cells behind the eliminations — the pattern the hint draws.
  const patternCells = new Set<number>();

  for (let digit = 1; digit <= 9; digit++) {
    const chains: Array<{ a: number[]; b: number[] }> = [];
    for (const comp of colorComponents(state, digit)) {
      if (comp.length < 2) continue;
      const coloring = twoColor(comp);
      if (coloring !== null) chains.push({ a: coloring[0], b: coloring[1] });
    }

    for (let i = 0; i < chains.length; i++) {
      for (let j = i + 1; j < chains.length; j++) {
        const c1 = chains[i];
        const c2 = chains[j];
        const inChains = new Set([...c1.a, ...c1.b, ...c2.a, ...c2.b]);

        // Every alignment of the two chains' colours; for each, if a
        // same-labelled pair sees each other, the opposite labels give the
        // eliminations.
        const alignments: Array<{
          same1: number[];
          same2: number[];
          opp1: number[];
          opp2: number[];
        }> = [
          { same1: c1.a, same2: c2.a, opp1: c1.b, opp2: c2.b },
          { same1: c1.b, same2: c2.b, opp1: c1.a, opp2: c2.a },
          { same1: c1.a, same2: c2.b, opp1: c1.b, opp2: c2.a },
          { same1: c1.b, same2: c2.a, opp1: c1.a, opp2: c2.b },
        ];

        const before = eliminations.length;
        for (const { same1, same2, opp1, opp2 } of alignments) {
          if (!anySees(same1, same2)) continue; // not a same-colour link
          for (let t = 0; t < 81; t++) {
            if (state.grid[t] !== 0 || !(state.candidates[t] & bitOf(digit))) continue;
            if (inChains.has(t)) continue;
            const seesOpp1 = opp1.some((c) => sees(t, c));
            const seesOpp2 = opp2.some((c) => sees(t, c));
            if (seesOpp1 && seesOpp2) {
              eliminations.push({ index: t, digits: [digit] });
            }
          }
        }
        if (eliminations.length > before) {
          for (const cell of inChains) patternCells.add(cell);
        }
      }
    }
  }

  const unique = dedupe(eliminations);
  return unique.length > 0
    ? {
        strategyId: 'multi-coloring',
        eliminations: unique,
        context: { cells: [...patternCells], lines: runsOf(unique.map((e) => e.index)) },
      }
    : null;
}

/**
 * Skyscraper.
 *
 * Two rows each hold exactly two candidates for a digit, and one candidate in
 * each row lies in the same column (the "base"). The other two candidates (the
 * "roofs") lie in different columns; any cell that sees both roofs cannot hold
 * the digit. (If the cell held it, each row would be forced into its base
 * cell — two of the digit in one column.)
 */
export function findSkyscraper(state: SolveState): TechniqueStep | null {
  for (let digit = 1; digit <= 9; digit++) {
    // Candidate columns per row for this digit.
    const colsByRow: number[][] = Array.from({ length: 9 }, () => []);
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const i = r * 9 + c;
        if (state.grid[i] === 0 && state.candidates[i] & bitOf(digit)) {
          colsByRow[r].push(c);
        }
      }
    }

    for (let r1 = 0; r1 < 9; r1++) {
      for (let r2 = r1 + 1; r2 < 9; r2++) {
        const a = colsByRow[r1];
        const b = colsByRow[r2];
        if (a.length !== 2 || b.length !== 2) continue;

        // Exactly one shared column (the base); otherwise this is an X-Wing.
        const shared = a.filter((c) => b.includes(c));
        if (shared.length !== 1) continue;
        const base = shared[0];
        const roofA = a.find((c) => c !== base);
        const roofB = b.find((c) => c !== base);
        if (roofA === undefined || roofB === undefined || roofA === roofB) continue;

        const roofACell = r1 * 9 + roofA;
        const roofBCell = r2 * 9 + roofB;
        const found: Array<{ index: number; digits: number[] }> = [];
        for (let i = 0; i < 81; i++) {
          if (state.grid[i] !== 0 || !(state.candidates[i] & bitOf(digit))) continue;
          if (i === roofACell || i === roofBCell) continue;
          if (sees(i, roofACell) && sees(i, roofBCell)) {
            found.push({ index: i, digits: [digit] });
          }
        }
        if (found.length > 0) {
          return {
            strategyId: 'skyscraper',
            eliminations: found,
            context: {
              // The pattern: the two base cells (the shared column) and the two
              // roof cells.
              cells: [r1 * 9 + base, r2 * 9 + base, roofACell, roofBCell],
              lines: runsOf(found.map((e) => e.index)),
            },
          };
        }
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Coloring internals
// ---------------------------------------------------------------------------

/**
 * Connected components of the digit's candidate graph, where an edge joins two
 * cells that are the only candidates for `digit` in a shared unit (a strong
 * link). Components are returned in first-found order (row-major scan).
 */
function colorComponents(state: SolveState, digit: number): number[][] {
  const hasDigit = (i: number): boolean =>
    state.grid[i] === 0 && !!(state.candidates[i] & bitOf(digit));

  // Adjacency: for each unit, its digit-candidate cells are pairwise linked
  // (a unit with exactly two candidate cells for the digit is a strong link).
  const adjacency = new Map<number, number[]>();
  for (const unit of UNITS) {
    const cells = unit.filter(hasDigit);
    if (cells.length !== 2) continue;
    if (!adjacency.has(cells[0])) adjacency.set(cells[0], []);
    if (!adjacency.has(cells[1])) adjacency.set(cells[1], []);
    adjacency.get(cells[0])!.push(cells[1]);
    adjacency.get(cells[1])!.push(cells[0]);
  }

  const seen = new Set<number>();
  const components: number[][] = [];
  for (let i = 0; i < 81; i++) {
    if (!hasDigit(i) || seen.has(i) || !adjacency.has(i)) continue;
    const comp: number[] = [];
    const stack = [i];
    seen.add(i);
    while (stack.length > 0) {
      const cell = stack.pop()!;
      comp.push(cell);
      for (const next of adjacency.get(cell) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    components.push(comp);
  }
  return components;
}

/**
 * Two-colour a component by BFS alternation along strong links. Returns
 * `[colorA, colorB]`, or `null` when the component has an odd cycle (not
 * two-colourable).
 */
function twoColor(component: number[]): [number[], number[]] | null {
  const color = new Map<number, number>();
  const colorA: number[] = [];
  const colorB: number[] = [];
  const adjacency = strongLinkAdjacency(component);

  for (const start of component) {
    if (color.has(start)) continue;
    color.set(start, 0);
    colorA.push(start);
    const queue = [start];
    while (queue.length > 0) {
      const cell = queue.shift()!;
      for (const next of adjacency.get(cell) ?? []) {
        const want = 1 - (color.get(cell) ?? 0);
        if (color.has(next)) {
          if (color.get(next) !== want) return null; // odd cycle
        } else {
          color.set(next, want);
          (want === 0 ? colorA : colorB).push(next);
          queue.push(next);
        }
      }
    }
  }
  return [colorA, colorB];
}

/** Strong-link adjacency restricted to a component's cells. */
function strongLinkAdjacency(component: number[]): Map<number, number[]> {
  const inComp = new Set(component);
  const adjacency = new Map<number, number[]>();
  for (const unit of UNITS) {
    const cells = unit.filter((c) => inComp.has(c));
    if (cells.length !== 2) continue;
    if (!adjacency.has(cells[0])) adjacency.set(cells[0], []);
    if (!adjacency.has(cells[1])) adjacency.set(cells[1], []);
    adjacency.get(cells[0])!.push(cells[1]);
    adjacency.get(cells[1])!.push(cells[0]);
  }
  return adjacency;
}

/** True when two cells of the same list share a unit. */
function conflictsInUnits(cells: number[]): boolean {
  for (const unit of UNITS) {
    let count = 0;
    for (const cell of cells) {
      if (unit.includes(cell)) count++;
      if (count > 1) return true;
    }
  }
  return false;
}

/** True when some cell of `from` sees some cell of `to`. */
function anySees(from: number[], to: number[]): boolean {
  for (const a of from) {
    for (const b of to) {
      if (sees(a, b)) return true;
    }
  }
  return false;
}

/** Remove duplicate eliminations for the same cell (keep the first). */
function dedupe(
  eliminations: Array<{ index: number; digits: number[] }>,
): Array<{ index: number; digits: number[] }> {
  const seen = new Set<number>();
  return eliminations.filter((e) => {
    if (seen.has(e.index)) return false;
    seen.add(e.index);
    return true;
  });
}
