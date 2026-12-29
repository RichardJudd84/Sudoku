/**
 * Types for the solving-strategy guide content (`sudoku/data/strategies.json`),
 * rendered by the strategy-guide view. The JSON module import widens literal
 * types (strings become `string`, tuples become arrays), so the data file is
 * cast to `StrategiesData` once, in the component; the shape is pinned at
 * runtime by `strategy-guide.spec.ts`.
 */

/** Qualitative difficulty band a technique's rating falls into. */
export type StrategyTier = 'Novice' | 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

/**
 * The difficulty rating the views show above the board: one of the guide's
 * five tiers — or `'Beyond Expert'`, the marker for a **valid** puzzle (exactly
 * one solution, proven by the counter) that the technique set cannot finish.
 * Not a guide tier: `strategies.json` defines no rating for it, because it is
 * a statement about the technique set's limits, not about a technique.
 */
export type BoardTier = StrategyTier | 'Beyond Expert';

export interface StrategyDifficulty {
  /** Numeric rating on the 1.0–8.0, Sudoku Explainer-style scale. */
  rating: number;
  tier: StrategyTier;
}

export interface Strategy {
  id: string;
  name: string;
  /** Family id from `StrategiesData.families` this technique belongs to. */
  family: string;
  description: string;
  difficulty: StrategyDifficulty;
  /** Ids into `StrategiesData.references`. */
  references: string[];
}

export interface StrategyFamily {
  id: string;
  label: string;
  blurb: string;
}

export interface StrategyReference {
  title: string;
  authors: string;
  year: number;
  venue?: string;
  doi?: string;
  url: string;
  license: string;
  /** Compact in-text label, e.g. "Nishikawa & Toda (2020)". */
  shortCitation: string;
}

/** One band of the difficulty scale: a tier and its rating range. */
export interface StrategyTierBand {
  tier: StrategyTier;
  range: number[];
}

/** The guide's explanation of the `'Beyond Expert'` rating marker — the
 *  verdict above the guide's own tiers, so it lives with the techniques it is
 *  measured against, not on the board's difficulty row. */
export interface BeyondExpertNote {
  label: string;
  blurb: string;
}

/** The shape of `sudoku/data/strategies.json`. */
export interface StrategiesData {
  about: string;
  references: Record<string, StrategyReference>;
  difficultyScale: {
    description: string;
    range: number[];
    tiers: StrategyTierBand[];
  };
  beyondExpert: BeyondExpertNote;
  families: StrategyFamily[];
  techniques: Strategy[];
}
