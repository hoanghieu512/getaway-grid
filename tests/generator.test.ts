import { describe, expect, it } from 'vitest';
import { createGame, isWalkable, step } from '../src/engine/engine';
import { generateRun, startRun, TRAINING_SEED, walkingDistance } from '../src/engine/generator';
import { DIRS } from '../src/engine/geometry';
import { shortestPath } from '../src/engine/path';
import { solveClean } from '../src/engine/solver';
import type { GameState } from '../src/engine/types';
import { visionMap } from '../src/engine/vision';
import { move, wait } from './helpers';

const SEEDS = Array.from({ length: 250 }, (_, i) => i + 1);
const games = SEEDS.map((seed) => generateRun(seed)?.game ?? null).filter((g): g is GameState => g !== null);
const layout = (g: GameState) => g.tiles.flat().join();

describe('generated blocks', () => {
  it('exist for every seed and repeat for the same seed', () => {
    expect(games).toHaveLength(SEEDS.length);
    for (const g of games.slice(0, 40)) expect(startRun(g.seed)).toEqual(g);
  });

  it('can all be escaped at heat 0 under the real rules, never by the shortest walk alone', () => {
    for (const g of games) {
      const plan = solveClean(g)!;
      const end = plan.reduce(step, g);
      expect([end.status, end.heat], `seed ${g.seed}`).toEqual(['escaped', 0]);
      expect(plan.length, `seed ${g.seed}`).toBeGreaterThanOrEqual(walkingDistance(g) + 2);
      expect(plan.length, `seed ${g.seed}`).toBeLessThanOrEqual(30);
    }
  });

  it('have a clean way out that is found at any heat the crew arrives with', () => {
    for (const g of games.slice(0, 10)) {
      const hot = { ...g, heat: 3, heatAtStart: 3 };
      const plan = solveClean(hot);
      expect(plan, `seed ${g.seed}`).toEqual(solveClean(g));
      expect(plan, `seed ${g.seed}`).not.toBeNull();
    }
  });

  it('never punish the first turn', () => {
    for (const g of games) {
      for (const n of [...DIRS.map(move), wait].map((a) => step(g, a))) {
        expect([n.status, n.heat], `seed ${g.seed}`).toEqual(['playing', 0]);
      }
    }
  });

  it('connect the crew to the package and to at least two exits', () => {
    for (const g of games) {
      expect([g.width, g.height]).toEqual([9, 9]);
      expect(shortestPath(g.tiles, g.player, g.loot)!.length).toBeGreaterThanOrEqual(5);
      expect(g.exits.length).toBeGreaterThanOrEqual(2);
      for (const e of g.exits) expect(shortestPath(g.tiles, g.loot, e.pos, e.pos), `seed ${g.seed}`).not.toBeNull();
    }
  });

  it('leave at least three street loops, so there is always another way round', () => {
    for (const g of games) {
      const open = g.tiles.flatMap((row, y) => row.flatMap((t, x) => (t === 'street' ? [{ x, y }] : [])));
      const links = open.flatMap(({ x, y }) => [g.tiles[y]![x + 1], g.tiles[y + 1]![x]]).filter((t) => t === 'street');
      expect(links.length - open.length + 1, `seed ${g.seed}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('keep patrols on the street and cameras on buildings that overlook one', () => {
    for (const g of games) {
      for (const p of g.patrols) for (const c of p.path) expect(isWalkable(g, c), `seed ${g.seed}`).toBe(true);
      expect(g.cameras.length).toBeGreaterThan(0);
      for (const cam of g.cameras) {
        expect(isWalkable(g, cam.pos)).toBe(false);
        const watched = cam.dirs.map((_, index) => visionMap(g.tiles, [], [{ ...cam, index }]).size);
        expect(watched.reduce((a, b) => a + b), `seed ${g.seed}`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('vary: many layouts, every side of the board as the way in', () => {
    expect(new Set(games.map(layout)).size).toBeGreaterThan(200);
    const sides = new Set(
      games.map(({ player: { x, y } }) => (x === 0 ? 'left' : x === 8 ? 'right' : y === 0 ? 'top' : 'bottom')),
    );
    expect(sides.size).toBe(4);
  });
});

describe('startRun', () => {
  it('keeps Harbor Block for the training seed only', () => {
    expect(startRun(TRAINING_SEED)).toEqual(createGame(TRAINING_SEED));
    expect(startRun(TRAINING_SEED).block).toBe('Harbor Block');
    expect(games.some((g) => g.block === 'Harbor Block')).toBe(false);
  });
});
