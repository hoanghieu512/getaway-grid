import { key, manhattan } from './geometry';
import type { GameState } from './types';

/**
 * Police director: a deterministic rule set that reads heat and the last
 * sighting from the evidence log and decides the police response.
 * Mutates the (already cloned) state passed in.
 *
 * Current rule: each time heat crosses a dispatch threshold, seal the open
 * exit nearest the last sighting with a roadblock. At least one exit stays
 * open, which does not prove that the crew still has a route to it.
 */
export function dispatch(state: GameState): void {
  const thresholds = state.dispatchThresholds;
  while (state.dispatchLevel < thresholds.length && state.heat >= thresholds[state.dispatchLevel]!) {
    state.dispatchLevel++;
    const open = state.exits.filter((e) => !e.blocked);
    if (open.length <= 1 || !state.lastSeen) continue;
    const seen = state.lastSeen;
    const target = [...open].sort((a, b) => manhattan(a.pos, seen) - manhattan(b.pos, seen))[0]!;
    target.blocked = true;
    state.events.push({
      turn: state.turn,
      kind: 'roadblock',
      at: target.pos,
      by: 'Dispatch',
      text: `Heat ${state.heat}: crew last seen at ${key(seen)}, roadblock on exit ${target.id}`,
    });
  }
}
