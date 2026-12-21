import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/engine/engine';
import { solve } from '../src/engine/solver';

describe('solver', () => {
  it('finds an escape for every seed 1..200 and the plan replays on the real engine', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const start = createGame(seed);
      const plan = solve(start);
      expect(plan, `seed ${seed} unsolvable`).not.toBeNull();
      let s = start;
      for (const a of plan!) s = step(s, a);
      expect(s.status, `seed ${seed} replay`).toBe('escaped');
    }
  }, 30000);
});
