import { dispatch } from './director';
import { add, DELTA, eq, expandRoute, key } from './geometry';
import { BLOCK_01, type LevelDef } from './levels';
import { createRng, randInt } from './rng';
import type { Action, Camera, Exit, GameEvent, GameState, Patrol, Tile, Vec } from './types';
import { validateLevel } from './validate';
import { visionMap } from './vision';

const HEAT_BY_CAMERA = 1;
const HEAT_BY_PATROL = 2;

export function createGame(seed: number, level: LevelDef = BLOCK_01): GameState {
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
  const patrols: Patrol[] = level.patrols.map((p) => {
    // Copied because expandRoute reuses the level's waypoint objects.
    const path = expandRoute(p.waypoints, p.mode).map((c) => ({ x: c.x, y: c.y }));
    return { id: p.id, path, index: randInt(rng, path.length), range: p.range };
  });
  const cameras: Camera[] = level.cameras.map((c) => ({
    id: c.id,
    pos: { x: c.pos.x, y: c.pos.y },
    dirs: [...c.dirs],
    index: randInt(rng, c.dirs.length),
    range: c.range,
  }));

  return {
    seed,
    turn: 0,
    width: tiles[0]!.length,
    height: tiles.length,
    tiles,
    player: start,
    loot,
    hasLoot: false,
    exits,
    patrols,
    cameras,
    heat: 0,
    maxHeat: level.maxHeat,
    dispatchThresholds: [...level.dispatchThresholds],
    lastSeen: null,
    dispatchLevel: 0,
    status: 'playing',
    events: [{ turn: 0, kind: 'start', text: `Crew enters ${level.name}. Seed ${seed}.` }],
  };
}

function advance(patrols: readonly Patrol[], cameras: readonly Camera[]): { patrols: Patrol[]; cameras: Camera[] } {
  return {
    patrols: patrols.map((p) => ({ ...p, index: (p.index + 1) % p.path.length })),
    cameras: cameras.map((c) => ({ ...c, index: (c.index + 1) % c.dirs.length })),
  };
}

/** Threat positions and facings after the next step: what the board telegraphs to the player. */
export function previewThreats(state: GameState): { patrols: Patrol[]; cameras: Camera[] } {
  return advance(state.patrols, state.cameras);
}

/** Can the crew enter this cell? Walls, the grid edge and sealed exits are closed. */
export function isWalkable(state: GameState, v: Vec): boolean {
  const t = state.tiles[v.y]?.[v.x];
  if (t === undefined || t === 'wall') return false;
  if (t === 'exit') return !state.exits.find((e) => eq(e.pos, v))?.blocked;
  return true;
}

const patrolAt = (patrols: readonly Patrol[], v: Vec) => patrols.find((p) => eq(p.path[p.index]!, v));

/**
 * Pure turn resolution. Returns the same object when the action is illegal
 * or the run is over, otherwise a new state.
 * Order: crew acts, loot/escape check, threats advance, detection, police director.
 */
export function step(state: GameState, action: Action): GameState {
  if (state.status !== 'playing') return state;

  let target = state.player;
  if (action.kind === 'move') {
    target = add(state.player, DELTA[action.dir]);
    if (!isWalkable(state, target)) return state;
  }

  // Shallow copy: tiles are never mutated by a step, so they are shared.
  const s: GameState = {
    ...state,
    exits: state.exits.map((e) => ({ ...e })),
    events: [...state.events],
  };
  s.turn++;
  s.player = target;
  const log = (e: Omit<GameEvent, 'turn'>) => s.events.push({ turn: s.turn, ...e });

  const bumped = patrolAt(s.patrols, s.player);
  if (bumped) {
    s.status = 'busted';
    log({ kind: 'busted', at: s.player, by: bumped.id, text: `Ran straight into ${bumped.id}. Busted.` });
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
    log({ kind: 'busted', at: s.player, by: caught.id, text: `${caught.id} walked right into the crew. Busted.` });
    return s;
  }

  const watchers = visionMap(s.tiles, s.patrols, s.cameras).get(key(s.player)) ?? [];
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
    log({ kind: 'busted', at: s.player, text: `Heat ${s.heat}: every unit converges. Busted.` });
    return s;
  }

  dispatch(s);
  return s;
}

export function scoreOf(state: GameState): number {
  if (state.status !== 'escaped') return 0;
  return Math.max(100, 1000 - 10 * state.turn - 100 * state.heat);
}
