import { describe, expect, it } from 'vitest';
import { step } from '../src/engine/engine';
import { startRun, TRAINING_SEED } from '../src/engine/generator';
import {
  beginRun,
  blockNumber,
  blockResults,
  blockSeeds,
  canPick,
  carryInto,
  isUnderway,
  pickNext,
  runScore,
  runStatus,
  type Run,
} from '../src/engine/run';
import { MAX_SEED } from '../src/engine/rng';
import { solveClean } from '../src/engine/solver';
import type { GameState } from '../src/engine/types';
import { outcomeSignText, placeText, runEndText, scannerLines, stopText } from '../src/game/copy';
import { cameraAt, at, wait } from './helpers';

const clear = (run: Run, changes: Partial<GameState> = {}): Run => ({
  ...run,
  game: { ...run.game, status: 'escaped', hasLoot: true, turn: 20, ...changes },
});
const bust = (run: Run): Run => ({
  ...run,
  game: {
    ...run.game,
    status: 'busted',
    turn: 5,
    events: [...run.game.events, { turn: 5, kind: 'busted', text: '', by: 'Unit 7', cause: 'ran_into' }],
  },
});

describe('blocks of a run', () => {
  it('fixes three different blocks per seed, the first one being the seed itself', () => {
    for (const seed of [1, 53, TRAINING_SEED, 99999, MAX_SEED]) {
      const seeds = blockSeeds(seed);
      expect(seeds).toEqual(blockSeeds(seed));
      expect(seeds[0]).toBe(seed);
      expect(new Set(seeds).size).toBe(3);
    }
    expect(beginRun(TRAINING_SEED).game.block).toBe('Harbor Block');
  });

  it('never leads from another seed into the training block', () => {
    for (let seed = 1; seed <= 99999; seed++) {
      if (blockSeeds(seed).slice(1).includes(TRAINING_SEED)) expect.fail(`seed ${seed}`);
    }
    expect(blockSeeds(11861)).toEqual([11861, 5524, expect.any(Number)]);
    expect(blockSeeds(73750)).toEqual([73750, 14663, expect.any(Number)]);
  });

  it('draws other later blocks for another seed', () => {
    const later = [1, 7, 53, TRAINING_SEED].map((seed) => blockSeeds(seed).slice(1).join());
    expect(new Set(later).size).toBe(later.length);
  });

  it('opens the second and third seed of the run after each pick', () => {
    const [, second, third] = blockSeeds(53);
    let run = pickNext(clear(beginRun(53)), 'smoke');
    expect(run.game.tiles).toEqual(startRun(second!).tiles);
    expect(run.game.seed).toBe(second);
    run = pickNext(clear(run), 'smoke');
    expect(run.game.tiles).toEqual(startRun(third!).tiles);
    expect(run.game.seed).toBe(third);
  });

  it('never uses the same block name twice in a run, and keeps the first one', () => {
    const names = (seed: number) => {
      const first = beginRun(seed);
      const second = pickNext(clear(first), 'smoke');
      const third = pickNext(clear(second), 'decoy');
      return [first, second, third].map((run) => run.game.block);
    };
    for (let seed = 28000; seed < 28040; seed++) {
      expect(new Set(names(seed)).size, `seed ${seed}`).toBe(3);
      expect(names(seed)[0]).toBe(startRun(seed).block);
    }
    expect(names(28007)).toEqual(names(28007));
    expect(names(28007)[1]).toBe('Viaduct Block');
    const third = pickNext(clear(pickNext(clear(beginRun(28007)), 'smoke')), 'smoke').game;
    expect(third.block).toBe('Canal Block');
    expect(scannerLines(third)[0]!.text).toBe('You entered Canal Block.');
    expect(third.events[0]!.text).not.toContain('Viaduct');
  });

  it.each([1, 53, TRAINING_SEED, MAX_SEED])('can be won from seed %i at heat 4 without tools', (seed) => {
    let run = beginRun(seed);
    for (let block = 1; block <= 3; block++) {
      const plan = solveClean(run.game);
      expect(plan).not.toBeNull();
      let game = carryInto(run.game, 4, 0, 0);
      for (const action of plan!) game = step(game, action);
      expect([game.status, game.heat]).toEqual(['escaped', 4]);
      if (block < 3) run = pickNext(clear(run), 'smoke');
    }
    expect(blockNumber(run)).toBe(3);
  });
});

describe('between blocks', () => {
  const cleared = clear(beginRun(1), { heat: 3, smokeCharges: 0, decoyCharges: 1 });

  it('takes one heat off or adds one tool, and carries the rest', () => {
    const carried = (['cool', 'smoke', 'decoy'] as const).map((pick) => {
      const { game } = pickNext(cleared, pick);
      return [game.heat, game.smokeCharges, game.decoyCharges, game.status, game.turn, game.hasLoot];
    });
    expect(carried).toEqual([
      [2, 0, 1, 'playing', 0, false],
      [3, 1, 1, 'playing', 0, false],
      [3, 0, 2, 'playing', 0, false],
    ]);
  });

  it('refuses to lay low at heat 0, and any pick outside the stop', () => {
    const cold = clear(beginRun(1));
    expect(canPick(cold, 'cool')).toBe(false);
    expect(pickNext(cold, 'cool')).toBe(cold);
    for (const run of [beginRun(1), bust(beginRun(1))]) expect(pickNext(run, 'smoke')).toBe(run);
  });

  it('counts the thresholds behind the crew as answered and fires the ones ahead', () => {
    const { game } = pickNext(cleared, 'smoke');
    expect([game.heat, game.dispatchLevel]).toEqual([3, 2]);
    const calm = step({ ...game, patrols: [], cameras: [] }, wait);
    expect(calm.decisions).toEqual([]);
    const lit: GameState = { ...game, patrols: [], player: at(1, 1), cameras: [cameraAt(at(0, 1), ['E'])] };
    const open = { ...lit, tiles: lit.tiles.map((row) => row.map(() => 'street' as const)) };
    const seen = step(open, wait);
    expect(seen.heat).toBe(4);
    expect(seen.decisions).toHaveLength(1);
    expect(scannerLines(seen).map((l) => l.text)).toContain('A camera saw you: +1 heat (4/5).');
  });
});

describe('score of a run', () => {
  it('charges each block for its own turns and heat only', () => {
    let run = clear(beginRun(1), { heat: 3 });
    expect(blockResults(run)).toEqual([{ turns: 20, heatGained: 3, score: 500 }]);
    run = pickNext(run, 'cool');
    expect(runScore(run)).toBe(500);
    run = pickNext(clear(run, { turn: 10 }), 'decoy');
    expect(runScore(run)).toBe(1400);
    expect(runStatus(run)).toBe('playing');
    const won = clear(run, { heat: 4 });
    expect([runStatus(won), runScore(won)]).toEqual(['won', 1400 + 600]);
    expect(runEndText(won)).toMatchObject({
      escaped: true,
      detail: '50 turns, 5 heat added',
      scores: [{ score: '500' }, { score: '900' }, { score: '600' }, { label: 'Total', score: '2000' }, { label: 'New best', score: '2000' }],
    });
    const clean = { ...won, cleared: won.cleared.map((b) => ({ ...b, heatGained: 0 })), game: { ...won.game, heat: won.game.heatAtStart } };
    expect(runEndText(clean)).toMatchObject({ title: 'CLEAN GETAWAY', detail: '50 turns, no heat' });
    const lost = bust(run);
    expect([runStatus(lost), runScore(lost)]).toEqual(['lost', 1400]);
    expect(runEndText(lost)).toMatchObject({
      title: 'BUSTED',
      cause: 'You drove into Cop 7.',
      scores: [{ score: '500' }, { score: '900' }, { score: '-' }, { score: '1400' }, { label: 'New best' }],
    });
    expect(runEndText(won, 2000)!.scores.at(-1)).toEqual({ label: 'Best', score: '2000' });
    expect(runEndText(lost, 2000)).toMatchObject({ newBest: false });
    expect(runEndText(lost, 2000)!.scores.at(-1)).toEqual({ label: 'Best', score: '2000' });
    expect(runEndText(bust(beginRun(1)))!.scores.at(-1)).toEqual({ label: 'Best', score: '-' });
  });

  it('keeps the end card for the end of the run', () => {
    expect(runEndText(beginRun(1))).toBeNull();
    expect(runEndText(clear(beginRun(1)))).toBeNull();
  });
});

describe('run in progress', () => {
  it('starts with the first turn and lasts through the stops', () => {
    const start = beginRun(1);
    expect(isUnderway(start)).toBe(false);
    expect(isUnderway({ ...start, game: step(start.game, wait) })).toBe(true);
    expect(isUnderway(clear(start))).toBe(true);
    expect(isUnderway(pickNext(clear(start), 'smoke'))).toBe(true);
    expect(isUnderway(bust(start))).toBe(false);
  });

  it('turns the sign from directions to the outcome once the block is over', () => {
    const start = beginRun(1);
    const last = pickNext(clear(pickNext(clear(start), 'smoke')), 'smoke');
    const lines = [start, clear(start), bust(start), clear(last)].map((run) => {
      const text = outcomeSignText(run);
      return text && [text.first.left, text.second];
    });
    expect(lines).toEqual([
      null,
      ['Block 1 cleared', 'Pick one to go on'],
      ['Busted', 'R restarts, N starts a new run'],
      ['You got away', 'R restarts, N starts a new run'],
    ]);
  });

  it('says where the run is and what each pick changes', () => {
    const stop = clear(beginRun(1), { heat: 2, smokeCharges: 0 });
    expect(placeText(stop)).toBe('Block 1 of 3');
    expect(stopText(stop)).toMatchObject({
      title: 'BLOCK 1 CLEARED',
      score: 'Score 600: 1000, turns -200, heat -200',
      prompt: 'Pick one for Block 2',
      picks: { cool: { change: 'Heat 2 to 1' }, smoke: { change: 'x0 to x1' }, decoy: { change: 'x1 to x2' } },
    });
  });
});
