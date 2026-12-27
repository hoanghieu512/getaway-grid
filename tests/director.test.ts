import { describe, expect, it } from 'vitest';
import { dispatch } from '../src/engine/director';
import { createGame, previewThreats, step } from '../src/engine/engine';
import { BLOCK_01 } from '../src/engine/levels';
import { startRun } from '../src/engine/generator';
import { planDetour } from '../src/engine/patrols';
import type { Decision, GameState, Patrol, ResponseKind, Vec } from '../src/engine/types';
import { patrolFacing } from '../src/engine/vision';
import { at, cameraAt, levelOf, move, patrolOn, quiet, replay, wait } from './helpers';

interface Setup {
  crew?: Vec;
  seen: Vec;
  heat?: number;
  thresholds?: number[];
  patrols?: Patrol[];
  hasLoot?: boolean;
  /** Seal every exit but the first, so no roadblock is possible. */
  oneExit?: boolean;
  base?: GameState;
}

/** Runs the director once on a hand-built situation. */
function decide({ crew, seen, heat = 1, thresholds = [1], patrols = [], hasLoot, oneExit, base }: Setup): GameState {
  const from = base ?? quiet();
  const s: GameState = {
    ...from,
    player: crew ?? seen,
    lastSeen: seen,
    heat,
    dispatchThresholds: thresholds,
    patrols,
    hasLoot: hasLoot ?? false,
    exits: oneExit ? from.exits.map((e, i) => ({ ...e, blocked: i > 0 })) : from.exits,
  };
  dispatch(s);
  return s;
}

const option = (d: Decision, kind: ResponseKind) => d.options.find((o) => o.kind === kind)!;
const scores = (d: Decision) => d.options.map((o) => o.score);
const sealed = (s: GameState) => s.exits.filter((e) => e.blocked).map((e) => e.id);

/** Walks between (2,4) and (1,4). From (2,4) it is 5 steps to (5,4). */
const westUnit = (id = 'Unit 12') => patrolOn(id, [[2, 4], [1, 4]]);

describe('decision log', () => {
  it('uses the thresholds 2, 3 and 4 on BLOCK_01', () => {
    expect(BLOCK_01.dispatchThresholds).toEqual([2, 3, 4]);
    expect(createGame(1).dispatchThresholds).toEqual([2, 3, 4]);
  });

  it('records turn, heat, last sighting, all scores with reasons and the choice', () => {
    const s = decide({ seen: at(5, 4) });
    expect(s.dispatchLevel).toBe(1);
    expect(s.decisions).toHaveLength(1);
    const d = s.decisions[0]!;
    expect(d).toMatchObject({ turn: 0, heat: 1, lastSeen: at(5, 4), chosen: 'roadblock' });
    expect(d.options.map((o) => o.kind)).toEqual(['roadblock', 'sweep', 'backup']);
    expect(scores(d)).toEqual([55, null, 20]);
    for (const o of d.options) expect(o.reason.length).toBeGreaterThan(0);
  });

  it('consumes the threshold and chooses nothing when nothing is available', () => {
    const s = decide({ seen: at(5, 4), oneExit: true, base: { ...quiet(), backupUsed: true } });
    expect(s.dispatchLevel).toBe(1);
    expect(s.decisions[0]!.chosen).toBeNull();
    expect(scores(s.decisions[0]!)).toEqual([null, null, null]);
    expect(s.events).toHaveLength(1);
  });

  it('makes two decisions when one sighting crosses two thresholds', () => {
    const s: GameState = {
      ...quiet(),
      heat: 1,
      player: at(1, 2),
      patrols: [patrolOn('Unit 12', [[5, 1], [4, 1], [3, 1], [2, 1]], 1, 3)],
    };
    const n = step(s, move('N'));
    expect(n.heat).toBe(3);
    expect(n.dispatchLevel).toBe(2);
    expect(n.decisions.map((d) => [d.turn, d.heat])).toEqual([
      [1, 3],
      [1, 3],
    ]);
    // The second decision sees the exit the first one sealed.
    expect(n.decisions.map((d) => d.chosen)).toEqual(['roadblock', 'sweep']);
    expect(option(n.decisions[1]!, 'roadblock').score).toBe(30);
  });
});

describe('roadblock', () => {
  it('scores 30 or 60 plus 5 for each cell the exit is closer than 8', () => {
    expect(option(decide({ seen: at(5, 4) }).decisions[0]!, 'roadblock').score).toBe(55);
    expect(option(decide({ seen: at(5, 4), hasLoot: true }).decisions[0]!, 'roadblock').score).toBe(85);
  });

  it('adds nothing for an exit 8 or more cells away', () => {
    expect(option(decide({ seen: at(0, 4) }).decisions[0]!, 'roadblock').score).toBe(30);
    expect(option(decide({ seen: at(0, 4), hasLoot: true }).decisions[0]!, 'roadblock').score).toBe(60);
  });

  it('seals the nearest exit, breaking a tie by map order, and names it', () => {
    const s = decide({ seen: at(5, 3) });
    expect(sealed(s)).toEqual(['E1']);
    expect(s.events.at(-1)).toMatchObject({
      kind: 'roadblock',
      at: at(4, 0),
      text: 'Dispatch puts a roadblock on exit E1 at 4,0.',
    });
    expect(sealed(decide({ seen: at(5, 4) }))).toEqual(['E2']);
  });

  it('only seals an exit that leaves another reachable on a legal route', () => {
    // E2 lies behind E1, so sealing E1 would leave nothing to reach.
    const base = quiet(levelOf('..S.L.E.E'));
    const s = decide({ base, crew: at(2, 0), seen: at(5, 0) });
    expect(sealed(s)).toEqual(['E2']);
  });

  it('needs the other exit reachable from the loot spot too, until the loot is taken', () => {
    // From the loot at (6,0) only E2 can be reached.
    const base = quiet(levelOf('E.S.E.L'));
    expect(sealed(decide({ base, crew: at(2, 0), seen: at(3, 0) }))).toEqual(['E1']);
    expect(sealed(decide({ base, crew: at(2, 0), seen: at(3, 0), hasLoot: true }))).toEqual(['E2']);
  });

  it('measures the nearest exit along the streets the crew can drive', () => {
    const loaded = replay(startRun(4), 'ULUUUU');
    expect([loaded.player, loaded.hasLoot]).toEqual([at(5, 3), true]);
    expect(loaded.exits.filter((e) => e.blocked).map((e) => e.pos)).toEqual([at(8, 1)]);
  });

  it('never seals the exit the crew stands on', () => {
    const parked = replay(startRun(7), 'LULLU.');
    expect(parked.player).toEqual(at(5, 0));
    expect(parked.exits.filter((e) => e.blocked).map((e) => e.pos)).toEqual([at(0, 5)]);
  });

  it('is unavailable when only the exit under the crew could be sealed', () => {
    const base = quiet(levelOf('..S.L.E.E'));
    const s = decide({ base, crew: at(8, 0), seen: at(8, 0) });
    expect(option(s.decisions[0]!, 'roadblock').score).toBeNull();
    expect(sealed(s)).toEqual([]);
  });

  it('is unavailable with a single open exit', () => {
    const s = decide({ seen: at(5, 4), oneExit: true });
    expect(option(s.decisions[0]!, 'roadblock').score).toBeNull();
    expect(sealed(s)).toEqual(['E2', 'E3']);
  });
});

describe('sweep', () => {
  it('scores 50 without loot and 35 with it, less 3 for each step', () => {
    const base = { seen: at(5, 4), crew: at(1, 2), patrols: [westUnit()] };
    expect(option(decide(base).decisions[0]!, 'sweep').score).toBe(35);
    expect(option(decide({ ...base, hasLoot: true }).decisions[0]!, 'sweep').score).toBe(20);
  });

  it('sends the nearest free patrol, leaving busy ones alone', () => {
    const busy = { ...patrolOn('Busy', [[6, 4], [7, 4]]), detour: [at(7, 4), at(7, 4)] };
    const near = patrolOn('Near', [[4, 3], [4, 2]]);
    const near2 = patrolOn('Far', [[1, 7], [2, 7]]);
    const s = decide({ seen: at(5, 4), oneExit: true, patrols: [busy, near2, near] });
    expect(s.decisions[0]!.chosen).toBe('sweep');
    expect(s.patrols[0]).toEqual(busy);
    expect(s.patrols[1]).toEqual(near2);
    expect(s.patrols[2]!.detour).toEqual([at(5, 3), at(5, 4), at(5, 4), at(5, 4), at(5, 3), at(4, 3)]);
    expect(s.events.at(-1)).toMatchObject({ kind: 'sweep', by: 'Near', at: at(5, 4), text: 'Near sweeps 5,4.' });
  });

  it('breaks a distance tie by list order', () => {
    const first = patrolOn('First', [[5, 3], [4, 3]]);
    const second = patrolOn('Second', [[6, 4], [7, 4]]);
    const s = decide({ seen: at(5, 4), oneExit: true, patrols: [first, second] });
    expect(s.events.at(-1)!.by).toBe('First');
  });

  it('only holds, then walks on, when the patrol already stands on the sighting', () => {
    const unit = patrolOn('Unit 12', [[5, 4], [6, 4], [7, 4], [6, 4]]);
    const s = decide({ seen: at(5, 4), crew: at(1, 2), oneExit: true, patrols: [unit] });
    let p = s.patrols[0]!;
    expect(p.detour).toEqual([at(5, 4), at(5, 4)]);
    expect(patrolFacing(p)).toBe('E');
    let next: GameState = { ...s, dispatchThresholds: [] };
    const seen: [number, number][] = [];
    for (let turn = 0; turn < 3; turn++) {
      next = step(next, wait);
      p = next.patrols[0]!;
      seen.push([p.pos.x, p.index]);
    }
    expect(seen).toEqual([
      [5, 0],
      [5, 0],
      [6, 1],
    ]);
  });

  it('starts its detour on the next turn', () => {
    const s: GameState = {
      ...quiet(),
      player: at(5, 3),
      cameras: [cameraAt(at(4, 4), ['N', 'E'])],
      patrols: [patrolOn('Unit 12', [[1, 4], [2, 4], [3, 4], [2, 4]])],
      dispatchThresholds: [1],
    };
    s.exits = s.exits.map((e, i) => ({ ...e, blocked: i > 0 }));
    const n = step(s, move('S'));
    expect(n.decisions[0]!.chosen).toBe('sweep');
    expect(n.patrols[0]!.pos).toEqual(at(2, 4));
    expect(n.patrols[0]!.detour[0]).toEqual(at(3, 4));
    expect(previewThreats(n).patrols[0]!.pos).toEqual(at(3, 4));
    expect(step(n, wait).patrols[0]!.pos).toEqual(at(3, 4));
  });

  it('is unavailable when no patrol is free or none can reach the sighting', () => {
    const busy = { ...westUnit(), detour: [at(1, 4)] };
    expect(option(decide({ seen: at(5, 4), patrols: [busy] }).decisions[0]!, 'sweep').score).toBeNull();
    // No walk may use an exit, so a sighting on one cannot be swept.
    expect(option(decide({ seen: at(8, 4), patrols: [westUnit()] }).decisions[0]!, 'sweep').score).toBeNull();
  });
});

describe('backup', () => {
  const backupUnit = (s: GameState) => s.patrols.find((p) => p.id === 'Backup 1')!;

  it('scores 10 plus 10 for each heat', () => {
    for (const heat of [1, 3, 4]) {
      expect(option(decide({ seen: at(5, 4), heat }).decisions[0]!, 'backup').score).toBe(10 + 10 * heat);
    }
  });

  it('enters on the entry cell when that is at least 4 steps from the crew', () => {
    const s = decide({ seen: at(3, 3), oneExit: true });
    expect(s.decisions[0]!.chosen).toBe('backup');
    expect(s.backupUsed).toBe(true);
    expect(backupUnit(s)).toEqual({
      id: 'Backup 1',
      path: [at(0, 4), at(1, 4), at(2, 4), at(3, 4), at(3, 3), at(3, 4), at(2, 4), at(1, 4)],
      index: 0,
      range: 3,
      pos: at(0, 4),
      detour: [],
    });
    expect(s.events.at(-1)).toMatchObject({ kind: 'backup', at: at(0, 4), text: 'Backup 1 arrives at 0,4.' });
  });

  it('otherwise enters on the exit farthest from the crew on foot, sealed or not', () => {
    const s = decide({ seen: at(1, 4), oneExit: true });
    expect(backupUnit(s).pos).toEqual(at(8, 4));
    expect(s.exits[1]!.blocked).toBe(true);
    expect(backupUnit(s).path).toContainEqual(at(1, 4));
  });

  it('accepts an exit exactly 4 steps away and breaks a tie by map order', () => {
    const base = quiet(levelOf('E...S.L.E'));
    const s = decide({ base, seen: at(4, 0), oneExit: true });
    expect(backupUnit(s).pos).toEqual(at(0, 0));
  });

  it('is unavailable when no spawn cell is 4 steps from the crew', () => {
    const base = quiet(levelOf('E.S.L.E'));
    const s = decide({ base, seen: at(3, 0), oneExit: true });
    expect(option(s.decisions[0]!, 'backup').score).toBeNull();
    expect(s.patrols).toEqual([]);
  });

  it('is unavailable without a legal route to the sighting', () => {
    // The sighting is on an exit that is not the spawn cell.
    const s = decide({ seen: at(4, 0), oneExit: true });
    expect(option(s.decisions[0]!, 'backup').score).toBeNull();
  });

  it('comes only once per block', () => {
    const s = decide({ seen: at(1, 4), oneExit: true, heat: 3, thresholds: [1, 2, 3] });
    expect(s.decisions).toHaveLength(3);
    expect(s.decisions.filter((d) => d.chosen === 'backup')).toHaveLength(1);
    expect(s.patrols.filter((p) => p.id === 'Backup 1')).toHaveLength(1);
    expect(option(s.decisions[1]!, 'backup')).toMatchObject({ score: null, reason: 'Backup already used in this block.' });
  });

  it('may return to its spawn exit on a detour', () => {
    const s = decide({ seen: at(1, 4), oneExit: true });
    const away = { ...backupUnit(s), pos: at(7, 4), index: 0 };
    const plan = planDetour(s.tiles, away, at(6, 4))!;
    expect(plan.cells).toEqual([at(6, 4), at(6, 4), at(6, 4), at(7, 4), at(8, 4)]);
  });

  it('appears the turn it is dispatched without seeing or hitting the crew in that step', () => {
    const s: GameState = {
      ...quiet(),
      player: at(1, 3),
      cameras: [cameraAt(at(4, 4), ['N', 'W'])],
      dispatchThresholds: [1],
    };
    s.exits = s.exits.map((e, i) => ({ ...e, blocked: i > 0 }));
    const n = step(s, move('S'));
    expect(n.decisions[0]!.chosen).toBe('backup');
    expect(n.status).toBe('playing');
    expect(n.heat).toBe(1);
    expect(backupUnit(n).pos).toEqual(at(8, 4));
    expect(step(n, wait).patrols[0]).toEqual(previewThreats(n).patrols[0]);
  });
});

describe('score ties', () => {
  it('prefers the roadblock over an equal sweep', () => {
    const unit = patrolOn('Unit 12', [[5, 3], [4, 3]]);
    const s = decide({ seen: at(5, 3), crew: at(1, 2), patrols: [unit] });
    expect(scores(s.decisions[0]!)).toEqual([50, 50, 20]);
    expect(s.decisions[0]!.chosen).toBe('roadblock');
  });

  it('prefers the roadblock over an equal backup', () => {
    const s = decide({ seen: at(5, 3), heat: 4 });
    expect(scores(s.decisions[0]!)).toEqual([50, null, 50]);
    expect(s.decisions[0]!.chosen).toBe('roadblock');
  });

  it('prefers the sweep over an equal backup', () => {
    const s = decide({ seen: at(5, 4), crew: at(1, 2), hasLoot: true, oneExit: true, patrols: [westUnit()] });
    expect(scores(s.decisions[0]!)).toEqual([null, 20, 20]);
    expect(s.decisions[0]!.chosen).toBe('sweep');
  });
});
