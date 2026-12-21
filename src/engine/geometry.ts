import type { Dir, Vec } from './types';

export const DIRS: readonly Dir[] = ['N', 'E', 'S', 'W'];

export const DELTA: Record<Dir, Vec> = {
  N: { x: 0, y: -1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: 1 },
  W: { x: -1, y: 0 },
};

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const eq = (a: Vec, b: Vec): boolean => a.x === b.x && a.y === b.y;
export const key = (v: Vec): string => `${v.x},${v.y}`;
export const manhattan = (a: Vec, b: Vec): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Direction of a single orthogonal step from a to b. */
export function dirBetween(a: Vec, b: Vec): Dir {
  if (b.x > a.x) return 'E';
  if (b.x < a.x) return 'W';
  if (b.y > a.y) return 'S';
  return 'N';
}

/**
 * Expand corner waypoints into a cyclic list of cells.
 * loop: path wraps from the last waypoint back to the first.
 * pingpong: path walks forward then back without repeating the end cells.
 */
export function expandRoute(waypoints: Vec[], mode: 'loop' | 'pingpong'): Vec[] {
  const cells: Vec[] = [];
  const points = mode === 'loop' ? [...waypoints, waypoints[0]!] : waypoints;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (a.x !== b.x && a.y !== b.y) throw new Error(`Route segment not straight: ${key(a)} -> ${key(b)}`);
    const d = DELTA[dirBetween(a, b)];
    let c = a;
    while (!eq(c, b)) {
      cells.push(c);
      c = add(c, d);
    }
  }
  if (mode === 'pingpong') {
    cells.push(points[points.length - 1]!);
    const back = cells.slice(1, -1).reverse();
    return [...cells, ...back];
  }
  return cells;
}

export function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b;
}
