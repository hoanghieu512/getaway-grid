import { add, DELTA, dirBetween, key } from './geometry';
import type { Camera, Dir, Patrol, Tile, Vec } from './types';

/** Facing of a patrol: toward the next cell on its path. */
export function patrolFacing(p: Patrol): Dir {
  const here = p.path[p.index]!;
  const next = p.path[(p.index + 1) % p.path.length]!;
  return dirBetween(here, next);
}

export function cameraFacing(c: Camera): Dir {
  return c.dirs[c.index]!;
}

/** Cells on a straight line from origin (exclusive), stopped by walls and the grid edge. */
export function sightLine(tiles: readonly (readonly Tile[])[], origin: Vec, dir: Dir, range: number): Vec[] {
  const cells: Vec[] = [];
  let c = origin;
  for (let i = 0; i < range; i++) {
    c = add(c, DELTA[dir]);
    const t = tiles[c.y]?.[c.x];
    if (t === undefined || t === 'wall') break;
    cells.push(c);
  }
  return cells;
}

/** Map from cell key to the ids of every threat watching that cell. */
export function visionMap(
  tiles: readonly (readonly Tile[])[],
  patrols: readonly Patrol[],
  cameras: readonly Camera[],
): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  const mark = (v: Vec, id: string) => {
    const k = key(v);
    const list = seen.get(k);
    if (list) {
      if (!list.includes(id)) list.push(id);
    } else seen.set(k, [id]);
  };
  for (const p of patrols) {
    const pos = p.path[p.index]!;
    for (const c of sightLine(tiles, pos, patrolFacing(p), p.range)) mark(c, p.id);
  }
  for (const cam of cameras) {
    for (const c of sightLine(tiles, cam.pos, cameraFacing(cam), cam.range)) mark(c, cam.id);
  }
  return seen;
}
