/**
 * Types for the solving-strategy guide content (`sudoku/data/strategies.json`),
 * rendered by the strategy-guide view. The JSON module import widens literal
 * types (strings become `string`, tuples become arrays), so the data file is
 * cast to `StrategiesData` once, in the component; the shape is pinned at
 * runtime by `strategy-guide.spec.ts`.
 */

/** Qualitative difficulty band a technique's rating falls into. */
export type StrategyTier = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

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

/** The shape of `sudoku/data/strategies.json`. */
export interface StrategiesData {
  about: string;
  references: Record<string, StrategyReference>;
  difficultyScale: {
    description: string;
    range: number[];
    tiers: StrategyTierBand[];
  };
  families: StrategyFamily[];
  techniques: Strategy[];
}
