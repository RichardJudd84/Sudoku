import { describe, expect, it } from 'vitest';
import strategiesData from '../../../data/strategies.json';
import { StrategiesData } from '../../../models/strategy';
import { TECHNIQUES } from './registry';

describe('technique registry', () => {
  const data = strategiesData as StrategiesData;
  const dataIds = data.techniques.map((t) => t.id);
  const registryIds = TECHNIQUES.map((t) => t.strategyId);

  it('covers every technique in strategies.json exactly once', () => {
    expect(registryIds.slice().sort()).toEqual(dataIds.slice().sort());
    expect(new Set(registryIds).size).toBe(registryIds.length);
  });

  it('is ordered by ascending difficulty rating', () => {
    const ratings = new Map(data.techniques.map((t) => [t.id, t.difficulty.rating]));
    for (let i = 1; i < TECHNIQUES.length; i++) {
      const previous = ratings.get(TECHNIQUES[i - 1].strategyId)!;
      const current = ratings.get(TECHNIQUES[i].strategyId)!;
      expect(
        current,
        `${TECHNIQUES[i].strategyId} after ${TECHNIQUES[i - 1].strategyId}`,
      ).toBeGreaterThan(previous);
    }
  });

  it('every technique has a find function', () => {
    for (const technique of TECHNIQUES) {
      expect(typeof technique.find).toBe('function');
    }
  });
});
