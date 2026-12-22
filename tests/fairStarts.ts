import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/engine/engine';
import { DIRS } from '../src/engine/geometry';
import { solve } from '../src/engine/solver';
import type { GameState, Vec } from '../src/engine/types';
import { move, wait } from './helpers';

/** Every combination of patrol position and camera facing a BLOCK_01 run with this loot spot can start in. */
function startingPhases(loot: Vec): GameState[] {
  const base = createGame(1);
  let starts: GameState[] = [{ ...base, loot }];
  base.patrols.forEach((patrol, i) => {
    starts = starts.flatMap((s) =>
      patrol.path.map((pos, index) => ({
        ...s,
        patrols: s.patrols.map((p, j) => (j === i ? { ...p, index, pos } : p)),
      })),
    );
  });
  base.cameras.forEach((camera, i) => {
    starts = starts.flatMap((s) =>
      camera.dirs.map((_, index) => ({ ...s, cameras: s.cameras.map((c, j) => (j === i ? { ...c, index } : c)) })),
    );
  });
  return starts;
}

const isFair = (s: GameState) =>
  [...DIRS.map(move), wait].every((a) => {
    const n = step(s, a);
    return n.heat === 0 && n.status !== 'busted';
  });

const phaseName = (s: GameState) =>
  `loot ${s.loot.x},${s.loot.y} patrols ${s.patrols.map((p) => p.index)} cameras ${s.cameras.map((c) => c.index)}`;

/** One loot spot per test file, so that the files run in parallel. */
export function describeFairStarts(loot: Vec, fairCount: number): void {
  describe(`fair starts with the loot at ${loot.x},${loot.y}`, () => {
    it('are all solvable without tools and the plans replay to an escape', () => {
      const starts = startingPhases(loot);
      expect(new Set(starts.map(phaseName)).size).toBe(384);
      const fair = starts.filter(isFair);
      expect(fair).toHaveLength(fairCount);
      const failed = fair.filter((start) => {
        const plan = solve(start);
        if (plan === null || plan.some((a) => a.kind !== 'move' && a.kind !== 'wait')) return true;
        return plan.reduce(step, start).status !== 'escaped';
      });
      expect({ count: failed.length, examples: failed.slice(0, 10).map(phaseName) }).toEqual({
        count: 0,
        examples: [],
      });
    }, 30000);
  });
}
