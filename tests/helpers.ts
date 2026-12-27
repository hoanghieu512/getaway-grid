import { createGame, step } from '../src/engine/engine';
import type { LevelDef } from '../src/engine/levels';
import type { Action, Camera, Dir, GameState, Patrol, Vec } from '../src/engine/types';

export const move = (dir: Dir) => ({ kind: 'move', dir }) as const;
export const wait = { kind: 'wait' } as const;
export const smoke = { kind: 'smoke' } as const;
export const decoy = (x: number, y: number) => ({ kind: 'decoy', target: { x, y } }) as const;
export const at = (x: number, y: number): Vec => ({ x, y });

/** A game with no threats, so tests can add exactly the threats they need. */
export function quiet(level?: LevelDef): GameState {
  const s = createGame(1, level);
  return { ...s, patrols: [], cameras: [] };
}

/** A level with a map and no threats. */
export const levelOf = (...map: string[]): LevelDef => ({
  name: 'Test',
  map,
  patrols: [],
  cameras: [],
  maxHeat: 9,
  dispatchThresholds: [],
});

/** A patrol standing on path[index] with no detour. */
export function patrolOn(id: string, cells: [number, number][], index = 0, range = 1): Patrol {
  const path = cells.map(([x, y]) => at(x, y));
  return { id, path, index, range, pos: path[index]!, detour: [] };
}

export const cameraAt = (pos: Vec, dirs: Dir[], range = 3): Camera => ({ id: 'Cam A', pos, dirs, index: 0, range });

const KEY_ACTIONS: Record<string, Action> = {
  U: move('N'),
  R: move('E'),
  D: move('S'),
  L: move('W'),
  '1': smoke,
  '.': wait,
};

export function replay(state: GameState, keys: string): GameState {
  return [...keys].reduce((s, k) => {
    const next = step(s, KEY_ACTIONS[k]!);
    if (next === s) throw new Error(`The engine refused ${k} on turn ${s.turn}`);
    return next;
  }, state);
}
