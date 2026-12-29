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
  // Novice
  { strategyId: 'naked-single', find: findNakedSingle }, // 1.2
  { strategyId: 'hidden-single', find: findHiddenSingle }, // 1.5
  // Beginner
  { strategyId: 'pointing', find: findPointing }, // 1.9
  { strategyId: 'claiming', find: findClaiming }, // 2.2
  { strategyId: 'naked-pair', find: (s) => findNakedSubset(s, 2, 'naked-pair') }, // 2.6
  { strategyId: 'hidden-pair', find: (s) => findHiddenSubset(s, 2, 'hidden-pair') }, // 2.9
  // Intermediate
  { strategyId: 'naked-triple', find: (s) => findNakedSubset(s, 3, 'naked-triple') }, // 3.3
  { strategyId: 'x-wing', find: (s) => findFish(s, 2, 'x-wing') }, // 3.6
  { strategyId: 'hidden-triple', find: (s) => findHiddenSubset(s, 3, 'hidden-triple') }, // 3.9
  { strategyId: 'xy-wing', find: findXYWing }, // 4.2
  { strategyId: 'swordfish', find: (s) => findFish(s, 3, 'swordfish') }, // 4.6
  { strategyId: 'naked-quad', find: (s) => findNakedSubset(s, 4, 'naked-quad') }, // 4.9
  // Advanced
  { strategyId: 'xyz-wing', find: findXYZWing }, // 5.0
  { strategyId: 'finned-x-wing', find: findFinnedXWing }, // 5.3
  { strategyId: 'simple-coloring', find: findSimpleColoring }, // 5.4
  { strategyId: 'hidden-quad', find: (s) => findHiddenSubset(s, 4, 'hidden-quad') }, // 5.6
  { strategyId: 'jellyfish', find: (s) => findFish(s, 4, 'jellyfish') }, // 5.7
  { strategyId: 'skyscraper', find: findSkyscraper }, // 5.8
  { strategyId: 'unique-rectangle', find: findUniqueRectangle }, // 5.9
  { strategyId: 'w-wing', find: findWWing }, // 6.0
  { strategyId: 'sashimi-x-wing', find: findSashimiXWing }, // 6.1
  // Expert
  { strategyId: 'nishio', find: findNishio }, // 6.5
  { strategyId: 'bug-plus-1', find: findBugPlus1 }, // 6.6
  { strategyId: 'multi-coloring', find: findMultiColoring }, // 6.8
  { strategyId: 'unique-rectangle-variants', find: findUniqueRectangleVariants }, // 7.0
  { strategyId: 'als-xz', find: findAlsXz }, // 7.3
];
