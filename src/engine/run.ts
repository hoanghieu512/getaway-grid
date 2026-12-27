import { scoreOf } from './engine';
import { startRun, TRAINING_SEED, unusedName } from './generator';
import { createRng, randInt } from './rng';
import type { GameState } from './types';

export const BLOCKS_PER_RUN = 3;
const SEED_RANGE = 99999;

export const PICKS = ['smoke', 'decoy', 'cool'] as const;
export type StopPick = (typeof PICKS)[number];

export interface BlockResult {
  turns: number;
  heatGained: number;
  score: number;
}

export interface Run {
  readonly seed: number;
  readonly names: readonly string[];
  readonly cleared: readonly BlockResult[];
  readonly game: GameState;
}

export type RunStatus = 'playing' | 'between' | 'won' | 'lost';

export function blockSeeds(seed: number): number[] {
  const rng = createRng(seed);
  const seeds = [seed];
  while (seeds.length < BLOCKS_PER_RUN) {
    const next = 1 + randInt(rng, SEED_RANGE);
    if (next !== TRAINING_SEED && !seeds.includes(next)) seeds.push(next);
  }
  return seeds;
}

export function beginRun(seed: number): Run {
  const game = startRun(seed);
  return { seed, names: [game.block], cleared: [], game };
}

export const blockNumber = (run: Run): number => run.cleared.length + 1;

export function runStatus(run: Run): RunStatus {
  if (run.game.status === 'busted') return 'lost';
  if (run.game.status === 'playing') return 'playing';
  return blockNumber(run) < BLOCKS_PER_RUN ? 'between' : 'won';
}

export function isUnderway(run: Run): boolean {
  const status = runStatus(run);
  return status === 'between' || (status === 'playing' && (run.cleared.length > 0 || run.game.turn > 0));
}

export function blockResults(run: Run): BlockResult[] {
  const { game } = run;
  if (game.status !== 'escaped') return [...run.cleared];
  return [...run.cleared, { turns: game.turn, heatGained: game.heat - game.heatAtStart, score: scoreOf(game) }];
}

export const runScore = (run: Run): number => blockResults(run).reduce((sum, b) => sum + b.score, 0);

export function carryInto(block: GameState, heat: number, smokeCharges: number, decoyCharges: number): GameState {
  const dispatchLevel = block.dispatchThresholds.filter((t) => t <= heat).length;
  return { ...block, heat, heatAtStart: heat, dispatchLevel, smokeCharges, decoyCharges };
}

function rename(game: GameState, block: string): GameState {
  if (block === game.block) return game;
  const events = game.events.map((e) => ({ ...e, text: e.text.replaceAll(game.block, block) }));
  return { ...game, block, events };
}

export const canPick = (run: Run, pick: StopPick): boolean =>
  runStatus(run) === 'between' && (pick !== 'cool' || run.game.heat > 0);

export function pickNext(run: Run, pick: StopPick): Run {
  if (!canPick(run, pick)) return run;
  const { heat, smokeCharges, decoyCharges } = run.game;
  const next = startRun(blockSeeds(run.seed)[blockNumber(run)]!);
  const block = rename(next, unusedName(next.block, run.names));
  return {
    seed: run.seed,
    names: [...run.names, block.block],
    cleared: blockResults(run),
    game: carryInto(
      block,
      heat - (pick === 'cool' ? 1 : 0),
      smokeCharges + (pick === 'smoke' ? 1 : 0),
      decoyCharges + (pick === 'decoy' ? 1 : 0),
    ),
  };
}
