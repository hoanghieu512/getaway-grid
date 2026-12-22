import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/engine/engine';
import { BLOCK_01, type LevelDef } from '../src/engine/levels';
import { solve } from '../src/engine/solver';
import type { GameState } from '../src/engine/types';

const CORRIDOR: LevelDef = {
  name: 'Corridor',
  map: ['######', 'E.S.LE', '######'],
  patrols: [],
  cameras: [],
  maxHeat: 5,
  dispatchThresholds: [],
};

/** Every combination of loot spot, patrol position and camera facing a BLOCK_01 run can start in. */
function startingPhases(): GameState[] {
  const base = createGame(1);
  const spots = BLOCK_01.map.flatMap((row, y) => [...row].flatMap((ch, x) => (ch === 'L' ? [{ x, y }] : [])));
  let starts: GameState[] = spots.map((loot) => ({ ...base, loot }));
  base.patrols.forEach((patrol, i) => {
    starts = starts.flatMap((s) =>
      patrol.path.map((_, index) => ({ ...s, patrols: s.patrols.map((p, j) => (j === i ? { ...p, index } : p)) })),
    );
  });
  base.cameras.forEach((camera, i) => {
    starts = starts.flatMap((s) =>
      camera.dirs.map((_, index) => ({ ...s, cameras: s.cameras.map((c, j) => (j === i ? { ...c, index } : c)) })),
    );
  });
  return starts;
}

const phaseName = (s: GameState) =>
  `loot ${s.loot.x},${s.loot.y} patrols ${s.patrols.map((p) => p.index)} cameras ${s.cameras.map((c) => c.index)}`;

describe('solver', () => {
  it('finds an escape from every starting phase of BLOCK_01 and the plan replays on the real engine', () => {
    const starts = startingPhases();
    expect(new Set(starts.map(phaseName)).size).toBe(1152);
    const failed = starts.filter((start) => {
      const plan = solve(start);
      return plan === null || plan.reduce(step, start).status !== 'escaped';
    });
    expect(failed.map(phaseName)).toEqual([]);
  }, 30000);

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
