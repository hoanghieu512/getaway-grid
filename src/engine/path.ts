import { add, DELTA, DIRS, eq, key } from './geometry';
import type { Tile, Vec } from './types';

/**
 * Shortest walk over streets and the entry cell, trying neighbours in the order N, E, S, W.
 * Excludes `from`, includes `to`, is empty when they are equal and null when there is no route.
 * `extraExit` is the single exit cell this walk may also use.
 */
export function shortestPath(
  tiles: readonly (readonly Tile[])[],
  from: Vec,
  to: Vec,
  extraExit?: Vec,
): Vec[] | null {
  if (eq(from, to)) return [];
  const previous = new Map<string, Vec>([[key(from), from]]);
  const queue: Vec[] = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!;
    for (const dir of DIRS) {
      const next = add(cell, DELTA[dir]);
      const t = tiles[next.y]?.[next.x];
      const open = t === 'street' || t === 'start' || (t === 'exit' && extraExit !== undefined && eq(next, extraExit));
      if (!open || previous.has(key(next))) continue;
      previous.set(key(next), cell);
      if (eq(next, to)) {
        const path = [next];
        for (let c = cell; !eq(c, from); c = previous.get(key(c))!) path.push(c);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}
