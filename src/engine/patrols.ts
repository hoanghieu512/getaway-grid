import { shortestPath } from './path';
import type { Patrol, Tile, Vec } from './types';

/** The id of the unit the police director adds. Levels may not use it. */
export const BACKUP_ID = 'Backup 1';

/** Turns a patrol stays on a detour target after the turn it arrives. */
const HOLD_TURNS = 2;

export function advancePatrol(p: Patrol): Patrol {
  const next = p.detour[0];
  if (next) return { ...p, pos: next, detour: p.detour.slice(1) };
  const index = (p.index + 1) % p.path.length;
  return { ...p, index, pos: p.path[index]! };
}

/**
 * The detour that walks a patrol to the target, holds it there and brings it back to path[index].
 * `steps` is the walking distance to the target. Null when either leg has no route.
 */
export function planDetour(
  tiles: readonly (readonly Tile[])[],
  p: Patrol,
  target: Vec,
): { steps: number; cells: Vec[] } | null {
  const rejoin = p.path[p.index]!;
  // Backup 1 may use its spawn exit. A level route that runs over an exit must be able to return to it.
  const exit = p.id === BACKUP_ID ? p.path[0] : rejoin;
  const there = shortestPath(tiles, p.pos, target, exit);
  const back = shortestPath(tiles, target, rejoin, exit);
  if (!there || !back) return null;
  const hold = Array.from({ length: HOLD_TURNS }, () => ({ x: target.x, y: target.y }));
  return { steps: there.length, cells: [...there, ...hold, ...back] };
}
