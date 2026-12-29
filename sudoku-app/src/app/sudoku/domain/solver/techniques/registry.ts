import { Technique } from '../board';
import { findNakedSingle, findHiddenSingle } from './singles';
import { findPointing, findClaiming } from './locked';
import { findNakedSubset, findHiddenSubset } from './subsets';
import { findFish, findFinnedXWing, findSashimiXWing } from './fish';
import { findXYWing, findXYZWing, findWWing } from './wings';
import { findSimpleColoring, findMultiColoring, findSkyscraper } from './coloring';
import { findUniqueRectangle, findUniqueRectangleVariants, findBugPlus1 } from './uniqueness';
import { findAlsXz } from './als';
import { findNishio } from './nishio';

/**
 * Every solving technique, in the order the driver tries them: ascending by
 * the difficulty rating in `strategies.json` (easiest first). The driver
 * applies the first technique that fires and restarts, so the trace — and the
 * puzzle's rating, the hardest technique in it — follows this order.
 *
 * All 26 techniques from `strategies.json` are represented. Fish are one
 * generic detector mapped to three ids by size; subsets likewise.
 */
export const TECHNIQUES: Technique[] = [
  // Novice — the whole promise: hidden-single scanning alone
  { strategyId: 'hidden-single', find: findHiddenSingle }, // 1.5
  // Beginner — adds the naked single
  { strategyId: 'naked-single', find: findNakedSingle }, // 2.3
  // Intermediate — the pencil-mark tier: locked candidates and pairs
  { strategyId: 'pointing', find: findPointing }, // 2.6
  { strategyId: 'claiming', find: findClaiming }, // 2.8
  { strategyId: 'naked-pair', find: (s) => findNakedSubset(s, 2, 'naked-pair') }, // 3.0
  { strategyId: 'hidden-pair', find: (s) => findHiddenSubset(s, 2, 'hidden-pair') }, // 3.4
  // Advanced — triples, fish, and wings
  { strategyId: 'x-wing', find: (s) => findFish(s, 2, 'x-wing') }, // 3.5
  { strategyId: 'naked-triple', find: (s) => findNakedSubset(s, 3, 'naked-triple') }, // 3.6
  { strategyId: 'swordfish', find: (s) => findFish(s, 3, 'swordfish') }, // 3.8
  { strategyId: 'hidden-triple', find: (s) => findHiddenSubset(s, 3, 'hidden-triple') }, // 4.0
  { strategyId: 'xy-wing', find: findXYWing }, // 4.2
  { strategyId: 'xyz-wing', find: findXYZWing }, // 4.4
  { strategyId: 'jellyfish', find: (s) => findFish(s, 4, 'jellyfish') }, // 5.2
  { strategyId: 'finned-x-wing', find: findFinnedXWing }, // 5.3
  { strategyId: 'w-wing', find: findWWing }, // 6.0
  { strategyId: 'sashimi-x-wing', find: findSashimiXWing }, // 6.1
  // Expert — quads, coloring, uniqueness, ALS, and nishio
  { strategyId: 'nishio', find: findNishio }, // 6.5
  { strategyId: 'bug-plus-1', find: findBugPlus1 }, // 6.6
  { strategyId: 'naked-quad', find: (s) => findNakedSubset(s, 4, 'naked-quad') }, // 6.7
  { strategyId: 'hidden-quad', find: (s) => findHiddenSubset(s, 4, 'hidden-quad') }, // 6.8
  { strategyId: 'unique-rectangle', find: findUniqueRectangle }, // 6.9
  { strategyId: 'unique-rectangle-variants', find: findUniqueRectangleVariants }, // 7.0
  { strategyId: 'simple-coloring', find: findSimpleColoring }, // 7.1
  { strategyId: 'skyscraper', find: findSkyscraper }, // 7.2
  { strategyId: 'multi-coloring', find: findMultiColoring }, // 7.3
  { strategyId: 'als-xz', find: findAlsXz }, // 7.4
];
