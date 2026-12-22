import { step } from './engine';
import { DIRS, lcm } from './geometry';
import type { Action, GameState } from './types';

const ACTIONS: Action[] = [...DIRS.map((dir) => ({ kind: 'move', dir }) as const), { kind: 'wait' }];

/** Threat cycle length: after this many turns every patrol and camera is back where it started. */
function threatPeriod(s: GameState): number {
  const lengths = [...s.patrols.map((p) => p.path.length), ...s.cameras.map((c) => c.dirs.length)];
  return lengths.reduce(lcm, 1);
}

function stateKey(s: GameState, period: number): string {
  const exits = s.exits.map((e) => (e.blocked ? 1 : 0)).join('');
  return `${s.player.x},${s.player.y}|${s.hasLoot ? 1 : 0}|${s.heat}|${s.dispatchLevel}|${exits}|${s.turn % period}`;
}

/**
 * Breadth-first search over the real engine (step), so the plan it returns
 * is valid by construction. Returns the shortest action list that ends in an
 * escape, or null if none exists within maxTurns.
 */
export function solve(start: GameState, maxTurns = 80): Action[] | null {
  if (start.status === 'escaped') return [];
  if (start.status === 'busted') return null;

  const period = threatPeriod(start);
  const seen = new Set<string>([stateKey(start, period)]);
  let frontier: { s: GameState; plan: Action[] }[] = [{ s: start, plan: [] }];

  for (let depth = 0; depth < maxTurns && frontier.length > 0; depth++) {
    const nextFrontier: typeof frontier = [];
    for (const { s, plan } of frontier) {
      for (const a of ACTIONS) {
        const n = step(s, a);
        if (n === s || n.status === 'busted') continue;
        const p = [...plan, a];
        if (n.status === 'escaped') return p;
        const k = stateKey(n, period);
        if (seen.has(k)) continue;
        seen.add(k);
        nextFrontier.push({ s: n, plan: p });
      }
    }
    frontier = nextFrontier;
  }
  return null;
}
