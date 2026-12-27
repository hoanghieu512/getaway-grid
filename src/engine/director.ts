import { logEvent } from './events';
import { add, DELTA, DIRS, eq, key, manhattan } from './geometry';
import { shortestPath } from './path';
import { BACKUP_ID, planDetour } from './patrols';
import type { GameState, OptionFacts, ResponseKind, Tile, Vec } from './types';

const BACKUP_RANGE = 3;
const BACKUP_MIN_STEPS = 4;

type Response =
  | { kind: ResponseKind; score: number; reason: string; facts: OptionFacts; apply: () => void }
  | { kind: ResponseKind; score: null; reason: string; facts: null };

/**
 * Police director: a deterministic rule set that reads heat and the last
 * sighting and decides the police response. For each dispatch threshold that
 * heat has crossed it scores three responses and takes the best available one.
 * Changes the (already cloned) state passed in by replacing its fields, never
 * by writing into the arrays they hold.
 */
export function dispatch(state: GameState): void {
  const thresholds = state.dispatchThresholds;
  while (state.dispatchLevel < thresholds.length && state.heat >= thresholds[state.dispatchLevel]!) {
    const mark = thresholds[state.dispatchLevel]!;
    state.dispatchLevel++;
    const seen = state.lastSeen;
    if (!seen) continue;

    // The order of this list breaks score ties.
    const responses = [roadblock(state, seen), sweep(state, seen), backup(state, seen)];
    let best: Extract<Response, { score: number }> | null = null;
    for (const r of responses) {
      if (r.score !== null && (best === null || r.score > best.score)) best = r;
    }
    state.decisions = [
      ...state.decisions,
      {
        turn: state.turn,
        heat: state.heat,
        mark,
        hasLoot: state.hasLoot,
        lastSeen: seen,
        options: responses.map(({ kind, score, reason, facts }) => ({ kind, score, reason, facts })),
        chosen: best?.kind ?? null,
      },
    ];
    best?.apply();
  }
}

const lootText = (state: GameState) => (state.hasLoot ? 'loot taken' : 'loot not taken');

/** Stepping onto the exit from an adjacent street cell, which the walker reached on a legal route. */
function reachesExit(tiles: readonly (readonly Tile[])[], from: Vec, exit: Vec): boolean {
  if (eq(from, exit)) return true;
  return DIRS.some((dir) => {
    const next = add(exit, DELTA[dir]);
    const t = tiles[next.y]?.[next.x];
    return (t === 'street' || t === 'start') && shortestPath(tiles, from, next) !== null;
  });
}

function roadblock(state: GameState, seen: Vec): Response {
  const open = state.exits.filter((e) => !e.blocked);
  const walkers = state.hasLoot ? [state.player] : [state.player, state.loot];
  const sealable = open.filter(
    (e) =>
      !eq(e.pos, state.player) &&
      open.some((other) => other !== e && walkers.every((from) => reachesExit(state.tiles, from, other.pos))),
  );
  const drive = (exit: Vec) =>
    shortestPath(state.tiles, state.player, exit, exit)?.length ?? state.width * state.height;
  // The sort is stable, so equal distances keep map order.
  const target = sealable.sort(
    (a, b) => drive(a.pos) - drive(b.pos) || manhattan(a.pos, seen) - manhattan(b.pos, seen),
  )[0];
  if (!target) {
    return { kind: 'roadblock', score: null, reason: 'No exit can be sealed while another stays reachable on foot.', facts: null };
  }
  const distance = manhattan(target.pos, seen);
  return {
    kind: 'roadblock',
    score: (state.hasLoot ? 60 : 30) + 5 * Math.max(0, 8 - distance),
    reason: `Exit ${target.id} is ${distance} cells from the last sighting, ${lootText(state)}.`,
    facts: { at: target.pos, distance },
    apply: () => {
      state.exits = state.exits.map((e) => (e === target ? { ...e, blocked: true } : e));
      logEvent(state, {
        kind: 'roadblock',
        at: target.pos,
        by: 'Dispatch',
        text: `Dispatch puts a roadblock on exit ${target.id} at ${key(target.pos)}.`,
      });
    },
  };
}

function sweep(state: GameState, seen: Vec): Response {
  let best: { index: number; id: string; steps: number; cells: Vec[] } | null = null;
  for (const [index, p] of state.patrols.entries()) {
    if (p.detour.length > 0) continue;
    const plan = planDetour(state.tiles, p, seen);
    if (plan && (best === null || plan.steps < best.steps)) best = { index, id: p.id, ...plan };
  }
  if (!best) return { kind: 'sweep', score: null, reason: 'No free patrol can reach the last sighting.', facts: null };
  const { index, id, steps, cells } = best;
  return {
    kind: 'sweep',
    score: (state.hasLoot ? 35 : 50) - 3 * steps,
    reason: `${id} is ${steps} steps from the last sighting, ${lootText(state)}.`,
    facts: { by: id, distance: steps },
    apply: () => {
      state.patrols = state.patrols.map((p, i) => (i === index ? { ...p, detour: cells } : p));
      logEvent(state, { kind: 'sweep', at: seen, by: id, text: `${id} sweeps ${key(seen)}.` });
    },
  };
}

/** The entry cell when it is far enough from the crew, otherwise the exit farthest from the crew on foot. */
function backupSpawn(state: GameState): Vec | null {
  for (const [y, row] of state.tiles.entries()) {
    const x = row.indexOf('start');
    if (x < 0) continue;
    const steps = shortestPath(state.tiles, state.player, { x, y })?.length ?? 0;
    if (steps >= BACKUP_MIN_STEPS) return { x, y };
  }
  let spawn: Vec | null = null;
  let farthest = BACKUP_MIN_STEPS - 1;
  for (const { pos } of state.exits) {
    const steps = shortestPath(state.tiles, state.player, pos, pos)?.length ?? 0;
    if (steps > farthest) {
      spawn = pos;
      farthest = steps;
    }
  }
  return spawn;
}

function backup(state: GameState, seen: Vec): Response {
  if (state.backupUsed) return { kind: 'backup', score: null, reason: 'Backup already used in this block.', facts: null };
  const spawn = backupSpawn(state);
  if (!spawn) {
    return { kind: 'backup', score: null, reason: `No spawn cell at least ${BACKUP_MIN_STEPS} steps from the crew.`, facts: null };
  }
  const route = shortestPath(state.tiles, spawn, seen, spawn);
  if (!route || route.length === 0) {
    return { kind: 'backup', score: null, reason: `No legal route from ${key(spawn)} to the last sighting.`, facts: null };
  }
  return {
    kind: 'backup',
    score: 10 + 10 * state.heat,
    reason: `Backup can enter at ${key(spawn)}, heat ${state.heat}.`,
    facts: { at: spawn },
    apply: () => {
      const out = [spawn, ...route];
      state.backupUsed = true;
      state.patrols = [
        ...state.patrols,
        {
          id: BACKUP_ID,
          path: [...out, ...out.slice(1, -1).reverse()],
          index: 0,
          range: BACKUP_RANGE,
          pos: spawn,
          detour: [],
        },
      ];
      logEvent(state, { kind: 'backup', at: spawn, by: BACKUP_ID, text: `${BACKUP_ID} arrives at ${key(spawn)}.` });
    },
  };
}
