import { add, DELTA, dirBetween, eq, key } from './geometry';
import type { Camera, Dir, Patrol, SmokeCloud, Tile, Vec } from './types';

/** Facing of a patrol: toward the next upcoming cell that is not the one it stands on. */
export function patrolFacing(p: Patrol): Dir {
  for (const c of p.detour) if (!eq(c, p.pos)) return dirBetween(p.pos, c);
  for (let i = 1; i <= p.path.length; i++) {
    const c = p.path[(p.index + i) % p.path.length]!;
    if (!eq(c, p.pos)) return dirBetween(p.pos, c);
  }
  return 'N';
}

export function cameraFacing(c: Camera): Dir {
  return c.dirs[c.index]!;
}

/** Cells on a straight line from origin (exclusive), stopped by walls, smoke and the grid edge. */
export function sightLine(
  tiles: readonly (readonly Tile[])[],
  origin: Vec,
  dir: Dir,
  range: number,
  smoked?: ReadonlySet<string>,
): Vec[] {
  const cells: Vec[] = [];
  let c = origin;
  for (let i = 0; i < range; i++) {
    c = add(c, DELTA[dir]);
    const t = tiles[c.y]?.[c.x];
    if (t === undefined || t === 'wall' || smoked?.has(key(c))) break;
    cells.push(c);
  }
  return cells;
}

/** Map from cell key to the ids of every threat watching that cell. */
export function visionMap(
  tiles: readonly (readonly Tile[])[],
  patrols: readonly Patrol[],
  cameras: readonly Camera[],
  smoke: readonly SmokeCloud[] = [],
): Map<string, string[]> {
  const smoked = smoke.length > 0 ? new Set(smoke.flatMap((cloud) => cloud.cells.map(key))) : undefined;
  const seen = new Map<string, string[]>();
  const mark = (v: Vec, id: string) => {
    const k = key(v);
    const list = seen.get(k);
    if (list) {
      if (!list.includes(id)) list.push(id);
    } else seen.set(k, [id]);
  };
  for (const p of patrols) {
    for (const c of sightLine(tiles, p.pos, patrolFacing(p), p.range, smoked)) mark(c, p.id);
  }
  for (const cam of cameras) {
    for (const c of sightLine(tiles, cam.pos, cameraFacing(cam), cam.range, smoked)) mark(c, cam.id);
  }
  return seen;
}
