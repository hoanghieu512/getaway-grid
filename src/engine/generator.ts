import { createGame, drawGame } from './engine';
import { add, DELTA, DIRS, expandRoute, key, manhattan } from './geometry';
import { BLOCK_01, type LevelDef } from './levels';
import { shortestPath } from './path';
import { createRng, randInt } from './rng';
import { solveClean } from './solver';
import type { GameState, Vec } from './types';

export const TRAINING_SEED = 505;

const SIZE = 9;
const LAST = SIZE - 1;
const MAX_ATTEMPTS = 400;
const MIN_LOOPS = 3;
const MIN_LOOT_STEPS = 5;
const MIN_WALK = 10;
const MAX_WALK = 20;
const MIN_DETOUR = 2;
const MAX_DETOUR = 10;
const LINE_SETS: readonly (readonly number[])[] = [
  [1, 4, 7],
  [1, 3, 7],
  [1, 5, 7],
  [1, 3, 5, 7],
];
const NAMES = [
  'Canal Block',
  'Foundry Block',
  'Market Block',
  'Station Block',
  'Lantern Block',
  'Museum Block',
  'Orchard Block',
  'Printworks Block',
  'Theater Block',
  'Tannery Block',
  'Observatory Block',
  'Viaduct Block',
];

type Rng = () => number;
type Grid = string[][];
type Patrol = LevelDef['patrols'][number];

const pick = <T>(rng: Rng, list: readonly T[]): T => list[randInt(rng, list.length)]!;

function shuffled<T>(rng: Rng, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const cells = (grid: Grid): Vec[] => grid.flatMap((row, y) => row.map((_, x) => ({ x, y })));
const at = (grid: Grid, v: Vec): string => grid[v.y]?.[v.x] ?? '#';
const isStreet = (grid: Grid, v: Vec): boolean => at(grid, v) === '.';
const openSides = (grid: Grid, v: Vec) => DIRS.filter((dir) => isStreet(grid, add(v, DELTA[dir])));

function isConnected(grid: Grid): boolean {
  const streets = cells(grid).filter((v) => isStreet(grid, v));
  const seen = new Set([key(streets[0]!)]);
  const queue = [streets[0]!];
  for (const v of queue) {
    for (const dir of openSides(grid, v)) {
      const next = add(v, DELTA[dir]);
      if (seen.has(key(next))) continue;
      seen.add(key(next));
      queue.push(next);
    }
  }
  return seen.size === streets.length;
}

function between(a: Vec, b: Vec): Vec[] {
  return expandRoute([a, b], 'pingpong').slice(1, manhattan(a, b));
}

function layStreets(rng: Rng): { grid: Grid; rows: readonly number[]; columns: readonly number[] } {
  const rows = pick(rng, LINE_SETS);
  const columns = pick(rng, LINE_SETS);
  const inside = (n: number) => n > 0 && n < LAST;
  const grid = Array.from({ length: SIZE }, (_, y) =>
    Array.from({ length: SIZE }, (_, x) =>
      inside(x) && inside(y) && (rows.includes(y) || columns.includes(x)) ? '.' : '#',
    ),
  );
  const segments = [
    ...rows.flatMap((y) => columns.slice(1).map((x, i) => between({ x: columns[i]!, y }, { x, y }))),
    ...columns.flatMap((x) => rows.slice(1).map((y, i) => between({ x, y: rows[i]! }, { x, y }))),
  ];
  const corners = rows.flatMap((y) => columns.map((x) => ({ x, y })));
  const loops = (rows.length - 1) * (columns.length - 1);
  let closures = 1 + randInt(rng, loops - MIN_LOOPS);
  for (const segment of shuffled(rng, segments)) {
    if (closures === 0) break;
    for (const v of segment) grid[v.y]![v.x] = '#';
    if (isConnected(grid) && corners.every((v) => openSides(grid, v).length >= 2)) closures--;
    else for (const v of segment) grid[v.y]![v.x] = '.';
  }
  return { grid, rows, columns };
}

function placeGates(rng: Rng, grid: Grid): boolean {
  const inner = Array.from({ length: SIZE - 2 }, (_, i) => i + 1);
  const west = inner.map((y) => ({ x: 0, y })).filter((v) => isStreet(grid, add(v, DELTA.E)));
  const sides = shuffled(rng, [
    inner.map((x) => ({ x, y: 0 })).filter((v) => isStreet(grid, add(v, DELTA.S))),
    inner.map((x) => ({ x, y: LAST })).filter((v) => isStreet(grid, add(v, DELTA.N))),
    inner.map((y) => ({ x: LAST, y })).filter((v) => isStreet(grid, add(v, DELTA.W))),
  ]);
  const start = pick(rng, west);
  const exits = sides
    .slice(0, randInt(rng, 3) === 0 ? 2 : 3)
    .flatMap((side) => shuffled(rng, side.filter((v) => manhattan(v, start) >= 5)).slice(0, 1));
  if (exits.length < 2) return false;
  grid[start.y]![start.x] = 'S';
  for (const v of exits) grid[v.y]![v.x] = 'E';
  return true;
}

function routesOn(grid: Grid, rows: readonly number[], columns: readonly number[]) {
  const loops: Vec[][] = [];
  const lines: Vec[][] = [];
  const drivable = (path: Vec[]) => path.every((v) => isStreet(grid, v));
  rows.forEach((top, i) => {
    columns.forEach((left, j) => {
      for (const bottom of rows.slice(i + 1)) {
        for (const right of columns.slice(j + 1)) {
          const loop = [
            { x: left, y: top },
            { x: right, y: top },
            { x: right, y: bottom },
            { x: left, y: bottom },
          ];
          if (drivable(expandRoute(loop, 'loop'))) loops.push(loop);
          loop.forEach((corner, k) => {
            const bend = [loop[(k + 3) % 4]!, corner, loop[(k + 1) % 4]!];
            if (drivable(expandRoute(bend, 'pingpong'))) lines.push(bend);
          });
        }
      }
    });
  });
  const straight = (ends: [Vec, Vec]) => {
    if (drivable(expandRoute(ends, 'pingpong'))) lines.push(ends);
  };
  for (const y of rows) {
    columns.forEach((from, i) => columns.slice(i + 1).forEach((to) => straight([{ x: from, y }, { x: to, y }])));
  }
  for (const x of columns) {
    rows.forEach((from, i) => rows.slice(i + 1).forEach((to) => straight([{ x, y: from }, { x, y: to }])));
  }
  return { loops, lines };
}

function placePatrols(rng: Rng, grid: Grid, rows: readonly number[], columns: readonly number[]): Patrol[] | null {
  const { loops, lines } = routesOn(grid, rows, columns);
  const wide = loops.filter((loop) => expandRoute(loop, 'loop').length >= 12);
  if (wide.length === 0) return null;
  const beat = pick(rng, wide);
  const covered = new Set(expandRoute(beat, 'loop').map(key));
  const mostlyApart = (route: Vec[], mode: Patrol['mode']) => {
    const path = new Set(expandRoute(route, mode).map(key));
    return path.size >= 3 && [...path].filter((k) => covered.has(k)).length * 2 <= path.size;
  };
  const second = [
    ...loops.filter((r) => mostlyApart(r, 'loop')).map((waypoints) => ({ waypoints, mode: 'loop' as const })),
    ...lines.filter((r) => mostlyApart(r, 'pingpong')).map((waypoints) => ({ waypoints, mode: 'pingpong' as const })),
  ];
  if (second.length === 0) return null;
  const turned = randInt(rng, 2) === 0 ? beat : [...beat].reverse();
  return [
    { id: 'Unit 12', waypoints: turned, mode: 'loop', range: 3 },
    { id: 'Unit 7', ...pick(rng, second), range: 2 },
  ];
}

function sightOf(grid: Grid, from: Vec, range: number): Vec[] {
  return DIRS.flatMap((dir) => {
    const line: Vec[] = [];
    for (let v = add(from, DELTA[dir]); line.length < range && isStreet(grid, v); v = add(v, DELTA[dir])) line.push(v);
    return line;
  });
}

function placeCameras(rng: Rng, grid: Grid): LevelDef['cameras'] {
  const range = 3;
  const useful = cells(grid).filter(
    (v) => at(grid, v) === '#' && openSides(grid, v).length >= 2 && sightOf(grid, v, range).length >= 5,
  );
  const cameras: LevelDef['cameras'] = [];
  const wanted = 1 + randInt(rng, 2);
  for (const pos of shuffled(rng, useful)) {
    if (cameras.length === wanted) break;
    if (cameras.some((c) => manhattan(c.pos, pos) < 4)) continue;
    cameras.push({ id: `Cam ${'AB'[cameras.length]}`, pos, dirs: [...DIRS], range });
  }
  return cameras;
}

function placeLoot(rng: Rng, grid: Grid): boolean {
  const gates = cells(grid).filter((v) => at(grid, v) === 'S' || at(grid, v) === 'E');
  const spots = cells(grid).filter(
    (v) => isStreet(grid, v) && gates.every((g) => manhattan(g, v) >= (at(grid, g) === 'S' ? MIN_LOOT_STEPS : 3)),
  );
  if (spots.length === 0) return false;
  const loot = pick(rng, spots);
  grid[loot.y]![loot.x] = 'L';
  return true;
}

function quarterTurn(level: LevelDef): LevelDef {
  const turn = (v: Vec): Vec => ({ x: LAST - v.y, y: v.x });
  return {
    ...level,
    map: level.map.map((row, y) => [...row].map((_, x) => level.map[LAST - x]![y]!).join('')),
    patrols: level.patrols.map((p) => ({ ...p, waypoints: p.waypoints.map(turn) })),
    cameras: level.cameras.map((c) => ({ ...c, pos: turn(c.pos) })),
  };
}

function draft(rng: Rng): LevelDef | null {
  const { grid, rows, columns } = layStreets(rng);
  const patrols = placePatrols(rng, grid, rows, columns);
  if (!patrols) return null;
  const cameras = placeCameras(rng, grid);
  if (cameras.length === 0 || !placeGates(rng, grid) || !placeLoot(rng, grid)) return null;
  let level: LevelDef = {
    name: pick(rng, NAMES),
    map: grid.map((row) => row.join('')),
    patrols,
    cameras,
    maxHeat: BLOCK_01.maxHeat,
    dispatchThresholds: [...BLOCK_01.dispatchThresholds],
  };
  for (let turns = randInt(rng, 4); turns > 0; turns--) level = quarterTurn(level);
  return level;
}

export function walkingDistance(state: GameState): number {
  const toLoot = shortestPath(state.tiles, state.player, state.loot)?.length ?? Infinity;
  const out = state.exits.map((e) => shortestPath(state.tiles, state.loot, e.pos, e.pos)?.length ?? Infinity);
  return toLoot + Math.min(...out);
}

function isWorthPlaying(state: GameState): boolean {
  const walk = walkingDistance(state);
  if (walk < MIN_WALK || walk > MAX_WALK) return false;
  const plan = solveClean(state, walk + MAX_DETOUR);
  return plan !== null && plan.length >= walk + MIN_DETOUR;
}

export function generateRun(seed: number): { game: GameState; attempts: number } | null {
  const rng = createRng(seed);
  for (let attempts = 1; attempts <= MAX_ATTEMPTS; attempts++) {
    const level = draft(rng);
    const game = level && drawGame(seed, level);
    if (game && isWorthPlaying(game)) return { game, attempts };
  }
  return null;
}

export function unusedName(name: string, used: readonly string[]): string {
  const start = NAMES.indexOf(name);
  if (start < 0) return name;
  const inOrder = NAMES.map((_, i) => NAMES[(start + i) % NAMES.length]!);
  return inOrder.find((other) => !used.includes(other)) ?? name;
}

export function startRun(seed: number): GameState {
  if (seed === TRAINING_SEED) return createGame(seed);
  return generateRun(seed)?.game ?? createGame(seed);
}
