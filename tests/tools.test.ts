import { describe, expect, it } from 'vitest';
import { decoyResponder, legalDecoyTargets, previewThreats, step } from '../src/engine/engine';
import type { GameState, Patrol } from '../src/engine/types';
import { patrolFacing, visionMap } from '../src/engine/vision';
import { at, cameraAt, decoy, levelOf, move, patrolOn, quiet, smoke, wait } from './helpers';

/** Walks back and forth along the top street, standing on (2,1). */
const topRow = () =>
  patrolOn(
    'Unit 12',
    [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
      [4, 1],
      [3, 1],
      [2, 1],
    ],
    1,
  );

const withCrew = (x: number, y: number, patrols: Patrol[] = [topRow()]): GameState => ({
  ...quiet(),
  player: at(x, y),
  patrols,
});

describe('decoy detour', () => {
  it('walks to the target, holds 2 extra turns, returns to path[index] and then goes on', () => {
    let s = step(withCrew(1, 4), decoy(1, 3));
    const seen: [number, number, number, string][] = [];
    for (let turn = 0; turn < 9; turn++) {
      const p = s.patrols[0]!;
      seen.push([p.pos.x, p.pos.y, p.index, patrolFacing(p)]);
      s = step(s, wait);
    }
    expect(seen).toEqual([
      [1, 1, 1, 'S'],
      [1, 2, 1, 'S'],
      [1, 3, 1, 'N'], // arrival
      [1, 3, 1, 'N'], // first hold turn
      [1, 3, 1, 'N'], // second hold turn
      [1, 2, 1, 'N'],
      [1, 1, 1, 'E'],
      [2, 1, 1, 'E'], // rejoined at the cell it left
      [3, 1, 2, 'E'],
    ]);
    expect(s.status).toBe('playing');
    expect(s.heat).toBe(0);
  });

  it('starts walking the same turn, spends the charge and logs the unit and cell', () => {
    const s = withCrew(1, 4);
    const n = step(s, decoy(1, 3));
    expect(n.turn).toBe(1);
    expect(n.player).toEqual(s.player);
    expect(n.patrols[0]!.pos).toEqual(at(1, 1));
    expect(n.decoyCharges).toBe(0);
    expect(n.events.at(-1)).toEqual({
      turn: 1,
      kind: 'decoy_used',
      at: at(1, 3),
      by: 'Unit 12',
      text: 'Decoy at 1,3 draws Unit 12.',
    });
  });

  it('replaces a detour the responder already had', () => {
    const busy = { ...topRow(), detour: [at(3, 1), at(4, 1), at(4, 1), at(4, 1), at(3, 1), at(2, 1)] };
    const n = step(withCrew(1, 4, [busy]), decoy(1, 3));
    expect(n.patrols[0]!.pos).toEqual(at(1, 1));
    expect(n.patrols[0]!.detour).toEqual([at(1, 2), at(1, 3), at(1, 3), at(1, 3), at(1, 2), at(1, 1), at(2, 1)]);
    expect(n.patrols[0]!.index).toBe(1);
  });

  it('breaks a walking distance tie by list order', () => {
    const left = patrolOn('Left', [[2, 1], [1, 1]]);
    const right = patrolOn('Right', [[6, 1], [7, 1]]);
    expect(decoyResponder(withCrew(4, 3, [left, right]), at(4, 1))).toBe('Left');
    expect(decoyResponder(withCrew(4, 3, [right, left]), at(4, 1))).toBe('Right');
  });

  it('picks the responder by walking distance, not by straight distance', () => {
    const behindWall = patrolOn('Above', [[3, 1], [2, 1]]);
    const open = patrolOn('Below', [[3, 5], [4, 5]]);
    expect(decoyResponder(withCrew(1, 4, [behindWall, open]), at(3, 3))).toBe('Below');
  });

  const illegal: [string, GameState, number, number][] = [
    ['there is no charge', { ...withCrew(1, 4), decoyCharges: 0 }, 1, 3],
    ['the run is busted', { ...withCrew(1, 4), status: 'busted' }, 1, 3],
    ['the run is over after an escape', { ...withCrew(1, 4), status: 'escaped' }, 1, 3],
    ['the target is a wall', withCrew(1, 4), 2, 3],
    ['the target is an exit', withCrew(4, 2), 4, 0],
    ['the target is outside the grid', withCrew(1, 4), -1, 4],
    ['the target is not a whole cell', withCrew(1, 4), 1.5, 4],
    ['the target is 5 cells away', withCrew(1, 4), 4, 2],
    ['the target is the crew cell', withCrew(1, 4), 1, 4],
    ['a patrol is on the target', withCrew(1, 3), 2, 1],
    ['there is no patrol to answer', withCrew(1, 4, []), 1, 3],
    ['no patrol has a route to it', { ...quiet(levelOf('S.#..LE')), patrols: [patrolOn('P', [[3, 0], [4, 0]])] }, 1, 0],
  ];

  it.each(illegal)('returns the same object when %s', (_, s, x, y) => {
    expect(step(s, decoy(x, y))).toBe(s);
    expect(decoyResponder(s, at(x, y))).toBeNull();
    expect(legalDecoyTargets(s)).not.toContainEqual(at(x, y));
    expect(previewThreats(s, decoy(x, y))).toEqual(previewThreats(s));
  });

  it('lists exactly the cells a decoy is accepted on', () => {
    const s = withCrew(1, 4);
    const targets = legalDecoyTargets(s);
    expect(targets).toContainEqual(at(0, 4)); // the entry cell
    expect(targets).toContainEqual(at(4, 3)); // exactly 4 away
    for (let y = -1; y <= s.height; y++) {
      for (let x = -1; x <= s.width; x++) {
        const listed = targets.some((t) => t.x === x && t.y === y);
        expect(step(s, decoy(x, y)) !== s, `${x},${y}`).toBe(listed);
      }
    }
  });

  it('lists nothing without a charge or after the run', () => {
    expect(legalDecoyTargets({ ...withCrew(1, 4), decoyCharges: 0 })).toEqual([]);
    expect(legalDecoyTargets({ ...withCrew(1, 4), status: 'busted' })).toEqual([]);
  });
});

describe('smoke', () => {
  const watched = (): GameState => ({ ...quiet(), player: at(2, 4), cameras: [cameraAt(at(4, 4), ['W'])] });

  it('covers the crew cell and its non-wall neighbours and logs it', () => {
    const n = step(watched(), smoke);
    expect(n.smoke).toEqual([{ cells: [at(2, 4), at(3, 4), at(1, 4)], turnsLeft: 2 }]);
    expect(n.smokeCharges).toBe(0);
    expect(n.player).toEqual(at(2, 4));
    expect(n.events.at(-1)).toEqual({ turn: 1, kind: 'smoke_used', at: at(2, 4), text: 'Crew drops smoke at 2,4.' });
  });

  it('protects for exactly 3 detections, the turn of use included', () => {
    let s = watched();
    expect(step(s, wait).heat).toBe(1);
    const heat: number[] = [];
    const left: number[] = [];
    for (const action of [smoke, wait, wait, wait]) {
      s = step(s, action);
      heat.push(s.heat);
      left.push(s.smoke[0]?.turnsLeft ?? 0);
    }
    expect(heat).toEqual([0, 0, 0, 1]);
    expect(left).toEqual([2, 1, 0, 0]);
    expect(s.smoke).toEqual([]);
  });

  it('stops a sight line before a smoked cell, hiding what is behind it', () => {
    const s: GameState = { ...quiet(), player: at(3, 3), cameras: [cameraAt(at(4, 4), ['W'])] };
    expect([...visionMap(s.tiles, [], s.cameras).keys()]).toEqual(['3,4', '2,4', '1,4']);
    const cloud = previewThreats(s, smoke).smoke;
    expect(cloud[0]!.cells).not.toContainEqual(at(2, 4));
    expect([...visionMap(s.tiles, [], s.cameras, cloud).keys()]).toEqual([]);
  });

  it('does not stop a patrol walking into the crew', () => {
    const s = withCrew(1, 1, [patrolOn('Unit 12', [[2, 1], [1, 1]])]);
    const n = step(s, smoke);
    expect(n.status).toBe('busted');
    expect(n.events.at(-1)).toMatchObject({ kind: 'busted', by: 'Unit 12' });
  });

  it('does not stop the crew walking into a patrol', () => {
    const s = withCrew(1, 2, [patrolOn('Unit 12', [[1, 1], [2, 1]])]);
    const covered = { ...s, smoke: [{ cells: [at(1, 1), at(1, 2)], turnsLeft: 3 }] };
    expect(step(covered, move('N')).status).toBe('busted');
  });

  it('returns the same object without a charge or after the run', () => {
    const empty = { ...watched(), smokeCharges: 0 };
    expect(step(empty, smoke)).toBe(empty);
    const over: GameState = { ...watched(), status: 'busted' };
    expect(step(over, smoke)).toBe(over);
    expect(previewThreats(empty, smoke)).toEqual(previewThreats(empty));
  });
});

describe('copying', () => {
  it('shares everything a quiet turn does not change', () => {
    const s = quiet();
    const n = step(s, wait);
    expect(n.tiles).toBe(s.tiles);
    expect(n.exits).toBe(s.exits);
    expect(n.events).toBe(s.events);
    expect(n.smoke).toBe(s.smoke);
    expect(n.decisions).toBe(s.decisions);
  });
});
