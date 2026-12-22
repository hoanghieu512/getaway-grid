import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/engine/engine';
import { DIRS } from '../src/engine/geometry';
import type { LevelDef } from '../src/engine/levels';
import { createRng, randInt } from '../src/engine/rng';
import { at, levelOf, move, wait } from './helpers';

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const LOOT_SPOTS = [at(3, 3), at(7, 6), at(3, 7)];

/** The phases D1 would have used: the first draw after the loot. */
function firstDraw(seed: number): number[] {
  const rng = createRng(seed);
  randInt(rng, LOOT_SPOTS.length);
  return [randInt(rng, 24), randInt(rng, 4), randInt(rng, 4)];
}

describe('fair spawn', () => {
  it('leaves every first move and a first wait at heat 0 and not busted for 300 seeds', () => {
    const unfair = SEEDS.filter((seed) => {
      const s = createGame(seed);
      return [...DIRS.map(move), wait].some((a) => {
        const n = step(s, a);
        return n.heat !== 0 || n.status === 'busted';
      });
    });
    expect(unfair).toEqual([]);
  });

  it('draws the loot first and only once', () => {
    for (const seed of SEEDS) {
      expect(createGame(seed).loot, `seed ${seed}`).toEqual(LOOT_SPOTS[randInt(createRng(seed), LOOT_SPOTS.length)]);
    }
  });

  it('keeps a fair first draw and redraws an unfair one', () => {
    const redrawn = SEEDS.filter((seed) => {
      const s = createGame(seed);
      const phases = [...s.patrols.map((p) => p.index), ...s.cameras.map((c) => c.index)];
      return phases.join() !== firstDraw(seed).join();
    });
    expect(redrawn.length).toBeGreaterThan(0);
    expect(redrawn.length).toBeLessThan(SEEDS.length);
  });

  it('is deterministic for 300 seeds', () => {
    for (const seed of SEEDS) expect(createGame(seed)).toEqual(createGame(seed));
  });

  it('throws after 500 failed draws', () => {
    // Both phases of this patrol catch a crew that moves east or waits next to it.
    const trap: LevelDef = {
      ...levelOf('S...LE'),
      patrols: [{ id: 'P', waypoints: [at(1, 0), at(2, 0)], mode: 'pingpong', range: 1 }],
    };
    expect(() => createGame(1, trap)).toThrow('no fair spawn after 500 draws');
  });
});
