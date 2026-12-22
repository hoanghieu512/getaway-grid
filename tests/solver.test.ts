import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/engine/engine';
import type { LevelDef } from '../src/engine/levels';
import { solve } from '../src/engine/solver';
import { at, decoy, smoke } from './helpers';

const CORRIDOR: LevelDef = {
  name: 'Corridor',
  map: ['######', 'E.S.LE', '######'],
  patrols: [],
  cameras: [],
  maxHeat: 5,
  dispatchThresholds: [],
};

describe('solver', () => {
  it('solves from the middle of a run with smoke in the air and a patrol on a detour', () => {
    const game = createGame(5);
    const used = step(step(game, decoy(1, 3)), smoke);
    expect(used.patrols.some((p) => p.detour.length > 0)).toBe(true);
    expect(used.smoke).toHaveLength(1);
    expect(used.player).toEqual(at(0, 4));
    expect(solve(used)!.reduce(step, used).status).toBe('escaped');
  });

  it('returns the shortest plan on a hand-checkable level', () => {
    // Two steps east to the package and one more to the near exit; the far exit would take longer.
    const plan = solve(createGame(1, CORRIDOR));
    expect(plan).toHaveLength(3);
    expect(plan).toEqual(Array(3).fill({ kind: 'move', dir: 'E' }));
  });

  it('returns an empty plan for an escaped run and null for a busted one', () => {
    const start = createGame(1, CORRIDOR);
    const escaped = solve(start)!.reduce(step, start);
    expect(escaped.status).toBe('escaped');
    expect(solve(escaped)).toEqual([]);
    expect(solve(escaped, 0)).toEqual([]);
    expect(solve({ ...start, status: 'busted' })).toBeNull();
  });
});
