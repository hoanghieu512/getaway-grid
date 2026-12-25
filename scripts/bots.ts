import { step } from '../src/engine/engine';
import { DIRS } from '../src/engine/geometry';
import { shortestPath } from '../src/engine/path';
import type { Action, GameState } from '../src/engine/types';
import { move, wait } from '../tests/helpers';

const TURN_LIMIT = 80;

function stepsLeft(s: GameState): number {
  if (!s.hasLoot) return 100 + (shortestPath(s.tiles, s.player, s.loot)?.length ?? 99);
  if (s.status === 'escaped') return 0;
  const open = s.exits.filter((e) => !e.blocked);
  return Math.min(...open.map((e) => shortestPath(s.tiles, s.player, e.pos, e.pos)?.length ?? 99));
}

function play(start: GameState, cost: (before: GameState, after: GameState) => number): GameState {
  let s = start;
  while (s.status === 'playing' && s.turn < TURN_LIMIT) {
    const options = [...DIRS.map(move), wait].map((a: Action) => step(s, a)).filter((n) => n !== s);
    s = options.reduce((best, n) => (cost(s, n) < cost(s, best) ? n : best));
  }
  return s;
}

export const rush = (start: GameState) => play(start, (_, n) => stepsLeft(n));

export const readSigns = (start: GameState) =>
  play(start, (s, n) => (n.status === 'busted' ? 10000 : 1000 * (n.heat - s.heat)) + stepsLeft(n));
