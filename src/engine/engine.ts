import { dispatch } from './director';
import { logEvent } from './events';
import { add, DELTA, DIRS, eq, expandRoute, key, manhattan } from './geometry';
import { BLOCK_01, type LevelDef } from './levels';
import { advancePatrol, planDetour } from './patrols';
import { createRng, randInt } from './rng';
import type { Action, Camera, Exit, GameEvent, GameState, Patrol, SmokeCloud, Tile, Vec } from './types';
import { validateLevel } from './validate';
import { visionMap } from './vision';

export const HEAT_BY_CAMERA = 1;
export const HEAT_BY_PATROL = 2;
export const SCORE = { base: 1000, perTurn: 10, perHeat: 100, floor: 100 } as const;
const TOOL_CHARGES = 1;
const SMOKE_TURNS = 3;
const DECOY_RANGE = 4;
const MAX_SPAWN_DRAWS = 500;

const FIRST_ACTIONS: readonly Action[] = [...DIRS.map((dir) => ({ kind: 'move', dir }) as const), { kind: 'wait' }];

export function createGame(seed: number, level: LevelDef = BLOCK_01): GameState {
  const game = drawGame(seed, level);
  if (!game) throw new Error(`Level ${level.name} has no fair spawn after ${MAX_SPAWN_DRAWS} draws`);
  return game;
}

export function drawGame(seed: number, level: LevelDef): GameState | null {
  const problems = validateLevel(level);
  if (problems.length > 0) throw new Error(`Invalid level ${level?.name}: ${problems.join('; ')}`);

  const rng = createRng(seed);
  const tiles: Tile[][] = [];
  const exits: Exit[] = [];
  const lootSpots: Vec[] = [];
  let start: Vec | null = null;

  level.map.forEach((row, y) => {
    tiles.push(
      [...row].map((ch, x): Tile => {
        switch (ch) {
          case '#':
            return 'wall';
          case 'S':
            start = { x, y };
            return 'start';
          case 'E':
            exits.push({ id: `E${exits.length + 1}`, pos: { x, y }, blocked: false });
            return 'exit';
          case 'L':
            lootSpots.push({ x, y });
            return 'street';
          default:
            return 'street';
        }
      }),
    );
  });
  if (!start) throw new Error(`Level ${level.name} has no start`);

  const loot = lootSpots[randInt(rng, lootSpots.length)]!;
  const routes = level.patrols.map((p) => ({
    id: p.id,
    // Copied because expandRoute reuses the level's waypoint objects.
    path: expandRoute(p.waypoints, p.mode).map((c) => ({ x: c.x, y: c.y })),
    range: p.range,
  }));

  const block: Omit<GameState, 'patrols' | 'cameras'> = {
    seed,
    block: level.name,
    turn: 0,
    width: tiles[0]!.length,
    height: tiles.length,
    tiles,
    player: start,
    loot,
    hasLoot: false,
    exits,
    heat: 0,
    heatAtStart: 0,
    maxHeat: level.maxHeat,
    dispatchThresholds: [...level.dispatchThresholds],
    lastSeen: null,
    dispatchLevel: 0,
    smokeCharges: TOOL_CHARGES,
    decoyCharges: TOOL_CHARGES,
    smoke: [],
    backupUsed: false,
    decisions: [],
    status: 'playing',
    events: [{ turn: 0, kind: 'start', text: `Crew enters ${level.name}. Seed ${seed}.` }],
  };

  // Fair spawn: only the phases are drawn again, the loot stays where it fell.
  for (let draw = 0; draw < MAX_SPAWN_DRAWS; draw++) {
    const patrols: Patrol[] = routes.map((r) => {
      const index = randInt(rng, r.path.length);
      return { ...r, index, pos: r.path[index]!, detour: [] };
    });
    const cameras: Camera[] = level.cameras.map((c) => ({
      id: c.id,
      pos: { x: c.pos.x, y: c.pos.y },
      dirs: [...c.dirs],
      index: randInt(rng, c.dirs.length),
      range: c.range,
    }));
    const state: GameState = { ...block, patrols, cameras };
    if (isFairSpawn(state)) return state;
  }
  return null;
}

/** No first move and no first wait may get the crew seen or caught. */
function isFairSpawn(state: GameState): boolean {
  return FIRST_ACTIONS.every((a) => {
    const next = step(state, a);
    return next.heat === 0 && next.status !== 'busted';
  });
}

function advance(patrols: readonly Patrol[], cameras: readonly Camera[]): { patrols: Patrol[]; cameras: Camera[] } {
  return {
    patrols: patrols.map(advancePatrol),
    cameras: cameras.map((c) => ({ ...c, index: (c.index + 1) % c.dirs.length })),
  };
}

/**
 * Threats and smoke exactly as detection will use them if the action is taken next:
 * what the board telegraphs to the player. An illegal action previews like a wait.
 */
export function previewThreats(
  state: GameState,
  action: Action = { kind: 'wait' },
): { patrols: Patrol[]; cameras: Camera[]; smoke: readonly SmokeCloud[] } {
  const changes = useTool(state, action)?.changes;
  return { ...advance(changes?.patrols ?? state.patrols, state.cameras), smoke: changes?.smoke ?? state.smoke };
}

/** Can the crew enter this cell? Walls, the grid edge and sealed exits are closed. */
export function isWalkable(state: GameState, v: Vec): boolean {
  const t = state.tiles[v.y]?.[v.x];
  if (t === undefined || t === 'wall') return false;
  if (t === 'exit') return !state.exits.find((e) => eq(e.pos, v))?.blocked;
  return true;
}

const patrolAt = (patrols: readonly Patrol[], v: Vec) => patrols.find((p) => eq(p.pos, v));

function smokeAround(tiles: GameState['tiles'], center: Vec): SmokeCloud {
  const neighbours = DIRS.map((dir) => add(center, DELTA[dir])).filter((c) => {
    const t = tiles[c.y]?.[c.x];
    return t !== undefined && t !== 'wall';
  });
  return { cells: [center, ...neighbours], turnsLeft: SMOKE_TURNS };
}

/** The patrol that would answer a decoy on the target and its detour, or null when the decoy is not allowed. */
function decoyOrder(state: GameState, target: Vec): { index: number; id: string; cells: Vec[] } | null {
  if (state.status !== 'playing' || state.decoyCharges <= 0) return null;
  const tile = state.tiles[target.y]?.[target.x];
  if (tile !== 'street' && tile !== 'start') return null;
  const distance = manhattan(target, state.player);
  if (distance === 0 || distance > DECOY_RANGE || patrolAt(state.patrols, target)) return null;

  let best: { index: number; id: string; steps: number; cells: Vec[] } | null = null;
  for (const [index, p] of state.patrols.entries()) {
    const plan = planDetour(state.tiles, p, target);
    if (plan && (best === null || plan.steps < best.steps)) best = { index, id: p.id, ...plan };
  }
  return best;
}

/** The id of the patrol that would answer a decoy on the target, or null when the decoy is not allowed. */
export function decoyResponder(state: GameState, target: Vec): string | null {
  return decoyOrder(state, target)?.id ?? null;
}

/** Every cell a decoy may be thrown at now, row by row. */
export function legalDecoyTargets(state: GameState): Vec[] {
  return state.tiles
    .flatMap((row, y) => row.map((_, x): Vec => ({ x, y })))
    .filter((target) => decoyOrder(state, target) !== null);
}

interface ToolUse {
  changes: Partial<Pick<GameState, 'patrols' | 'smoke' | 'smokeCharges' | 'decoyCharges'>>;
  event: Omit<GameEvent, 'turn'>;
}

/** What a tool changes before the threats advance. Null for moves, waits and tools that are not allowed. */
function useTool(state: GameState, action: Action): ToolUse | null {
  if (state.status !== 'playing') return null;
  if (action.kind === 'smoke') {
    if (state.smokeCharges <= 0) return null;
    return {
      changes: {
        smoke: [...state.smoke, smokeAround(state.tiles, state.player)],
        smokeCharges: state.smokeCharges - 1,
      },
      event: { kind: 'smoke_used', at: state.player, text: `Crew drops smoke at ${key(state.player)}.` },
    };
  }
  if (action.kind === 'decoy') {
    const order = decoyOrder(state, action.target);
    if (!order) return null;
    const target = { x: action.target.x, y: action.target.y };
    return {
      changes: {
        patrols: state.patrols.map((p, i) => (i === order.index ? { ...p, detour: order.cells } : p)),
        decoyCharges: state.decoyCharges - 1,
      },
      event: { kind: 'decoy_used', at: target, by: order.id, text: `Decoy at ${key(target)} draws ${order.id}.` },
    };
  }
  return null;
}

/**
 * Pure turn resolution. Returns the same object when the action is illegal
 * or the run is over, otherwise a new state.
 * Order: crew acts, collision, loot, escape, threats advance, collision,
 * detection through the smoke, max heat, police director, smoke countdown.
 */
export function step(state: GameState, action: Action): GameState {
  if (state.status !== 'playing') return state;

  let target = state.player;
  let tool: ToolUse | null = null;
  if (action.kind === 'move') {
    target = add(state.player, DELTA[action.dir]);
    if (!isWalkable(state, target)) return state;
  } else if (action.kind !== 'wait') {
    tool = useTool(state, action);
    if (!tool) return state;
  }

  // Shallow copy: a step replaces what it changes and never writes into the old arrays.
  const s: GameState = { ...state, ...tool?.changes, turn: state.turn + 1, player: target };
  const log = (e: Omit<GameEvent, 'turn'>) => logEvent(s, e);
  if (tool) log(tool.event);

  const bumped = patrolAt(s.patrols, s.player);
  if (bumped) {
    s.status = 'busted';
    log({ kind: 'busted', at: s.player, by: bumped.id, cause: 'ran_into', text: `Ran straight into ${bumped.id}. Busted.` });
    return s;
  }

  if (!s.hasLoot && eq(s.player, s.loot)) {
    s.hasLoot = true;
    log({ kind: 'loot_taken', at: s.player, text: `Package grabbed at ${key(s.player)}.` });
  }

  if (s.hasLoot && s.exits.some((e) => !e.blocked && eq(e.pos, s.player))) {
    s.status = 'escaped';
    log({ kind: 'escaped', at: s.player, text: `Getaway clean through ${key(s.player)} on turn ${s.turn}.` });
    return s;
  }

  const next = advance(s.patrols, s.cameras);
  s.patrols = next.patrols;
  s.cameras = next.cameras;

  const caught = patrolAt(s.patrols, s.player);
  if (caught) {
    s.status = 'busted';
    log({
      kind: 'busted',
      at: s.player,
      by: caught.id,
      cause: action.kind === 'move' ? 'stepped_into' : 'caught',
      text: `${caught.id} walked right into the crew. Busted.`,
    });
    return s;
  }

  const watchers = visionMap(s.tiles, s.patrols, s.cameras, s.smoke).get(key(s.player)) ?? [];
  for (const id of watchers) {
    const isCamera = s.cameras.some((c) => c.id === id);
    s.heat += isCamera ? HEAT_BY_CAMERA : HEAT_BY_PATROL;
    s.lastSeen = s.player;
    log({
      kind: isCamera ? 'camera_spotted' : 'patrol_spotted',
      at: s.player,
      by: id,
      text: `${id} spotted the crew at ${key(s.player)}. Heat ${s.heat}.`,
    });
  }

  if (s.heat >= s.maxHeat) {
    s.status = 'busted';
    log({ kind: 'busted', at: s.player, cause: 'heat', text: `Heat ${s.heat}: every unit converges. Busted.` });
    return s;
  }

  dispatch(s);
  if (s.smoke.length > 0) {
    s.smoke = s.smoke.map((c) => ({ ...c, turnsLeft: c.turnsLeft - 1 })).filter((c) => c.turnsLeft > 0);
  }
  return s;
}

export function scoreOf(state: GameState): number {
  if (state.status !== 'escaped') return 0;
  return Math.max(SCORE.floor, SCORE.base - SCORE.perTurn * state.turn - SCORE.perHeat * (state.heat - state.heatAtStart));
}
