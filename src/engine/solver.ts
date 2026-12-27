import { step } from './engine';
import { DIRS, key } from './geometry';
import type { Action, GameState, Vec } from './types';

const ACTIONS: Action[] = [...DIRS.map((dir) => ({ kind: 'move', dir }) as const), { kind: 'wait' }];

/** Gives equal patrol paths the same short number, so the state key does not spell them out. */
function pathNumbers(): (path: readonly Vec[]) => number {
  const byList = new WeakMap<readonly Vec[], number>();
  const byCells = new Map<string, number>();
  return (path) => {
    let n = byList.get(path);
    if (n === undefined) {
      const cells = path.map(key).join(' ');
      n = byCells.get(cells) ?? byCells.size;
      byCells.set(cells, n);
      byList.set(path, n);
    }
    return n;
  };
}

/** Everything that changes the future of a run played with moves and waits. The turn number does not. */
function stateKey(s: GameState, pathNumber: (path: readonly Vec[]) => number): string {
  const exits = s.exits.map((e) => (e.blocked ? 1 : 0)).join('');
  const cameras = s.cameras.map((c) => c.index).join(',');
  const patrols = s.patrols
    .map((p) => `${p.id}:${pathNumber(p.path)}:${p.index}:${key(p.pos)}:${p.detour.map(key).join(' ')}`)
    .join(';');
  const smoke = s.smoke.map((c) => `${c.turnsLeft}:${c.cells.map(key).join(' ')}`).join(';');
  return [
    key(s.player),
    key(s.loot),
    s.hasLoot ? 1 : 0,
    s.heat,
    s.dispatchLevel,
    s.backupUsed ? 1 : 0,
    exits,
    cameras,
    patrols,
    smoke,
  ].join('|');
}

/**
 * Breadth-first search over the real engine (step), so the plan it returns
 * is valid by construction. Uses moves and waits only: every block must be
 * winnable without tools. Returns the shortest action list that ends in an
 * escape, or null if none exists within maxTurns.
 */
export function solve(start: GameState, maxTurns = 80): Action[] | null {
  if (start.status === 'escaped') return [];
  if (start.status === 'busted') return null;

  const pathNumber = pathNumbers();
  const seen = new Set<string>([stateKey(start, pathNumber)]);
  let frontier: { s: GameState; plan: Action[] }[] = [{ s: start, plan: [] }];

  for (let depth = 0; depth < maxTurns && frontier.length > 0; depth++) {
    const nextFrontier: typeof frontier = [];
    for (const { s, plan } of frontier) {
      for (const a of ACTIONS) {
        const n = step(s, a);
        if (n === s || n.status === 'busted') continue;
        const p = [...plan, a];
        if (n.status === 'escaped') return p;
        const k = stateKey(n, pathNumber);
        if (seen.has(k)) continue;
        seen.add(k);
        nextFrontier.push({ s: n, plan: p });
      }
    }
    frontier = nextFrontier;
  }
  return null;
}

export function solveClean(start: GameState, maxTurns = 80): Action[] | null {
  return solve({ ...start, maxHeat: start.heat + 1, dispatchThresholds: [] }, maxTurns);
}
