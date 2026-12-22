import { describe, expect, it } from 'vitest';
import { createGame, decoyResponder, legalDecoyTargets, previewThreats, step } from '../src/engine/engine';
import { DIRS, eq, key } from '../src/engine/geometry';
import { createRng, randInt } from '../src/engine/rng';
import type { Action, GameState } from '../src/engine/types';
import { visionMap } from '../src/engine/vision';
import { move, smoke, wait } from './helpers';

const SEEDS = 150;
const TURNS = 50;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

/** Most runs get room to last and to meet the director often; every third one keeps the real rules. */
function startState(seed: number): GameState {
  const game = createGame(seed);
  if (seed % 3 === 0) return game;
  return { ...game, maxHeat: 30, smokeCharges: 3, decoyCharges: 3, dispatchThresholds: [1, 2, 4, 6, 9, 12] };
}

function randomDecoy(s: GameState, rng: () => number): Action {
  const targets = legalDecoyTargets(s);
  // Now and then any cell, legal or not.
  const anywhere = () => ({ x: randInt(rng, s.width + 2) - 1, y: randInt(rng, s.height + 2) - 1 });
  const target = targets.length > 0 && randInt(rng, 5) > 0 ? targets[randInt(rng, targets.length)]! : anywhere();
  return { kind: 'decoy', target };
}

function randomAction(s: GameState, rng: () => number): Action {
  const roll = randInt(rng, 12);
  if (roll === 0) return smoke;
  if (roll === 1) return randomDecoy(s, rng);
  if (roll === 2) return wait;
  return move(DIRS[randInt(rng, DIRS.length)]!);
}

/** Plays one seeded random run on frozen states, so any write into an input state throws. */
function playRandom(seed: number, visit: (s: GameState, a: Action, n: GameState, rng: () => number) => void) {
  const rng = createRng(seed * 7919);
  let s = deepFreeze(startState(seed));
  for (let turn = 0; turn < TURNS && s.status === 'playing'; turn++) {
    let action = randomAction(s, rng);
    // Mostly avoid instant busts, so that runs last long enough to be interesting.
    for (let retry = 0; retry < 4 && step(s, action).status === 'busted'; retry++) action = randomAction(s, rng);
    const n = deepFreeze(step(s, deepFreeze(action)));
    visit(s, action, n, rng);
    s = n;
  }
  return s;
}

/** Checks that the preview of an action is what step then detects with. */
function checkPreview(s: GameState, a: Action): void {
  const preview = previewThreats(s, a);
  const n = deepFreeze(step(s, a));
  if (n === s) {
    expect(preview).toEqual(previewThreats(s));
    return;
  }
  // The run ended before the threats advanced.
  if (n.cameras === s.cameras) return;

  const events = n.events.slice(s.events.length);
  expect(n.cameras).toEqual(preview.cameras);
  const swept = events.filter((e) => e.kind === 'sweep').map((e) => e.by);
  preview.patrols.forEach((patrol, i) => {
    const after = n.patrols[i]!;
    // The director may hand out a detour after detection; it starts next turn.
    expect(swept.includes(patrol.id) ? { ...after, detour: [] } : after).toEqual(patrol);
  });
  const arrived = n.patrols.slice(preview.patrols.length).map((p) => p.id);
  expect(arrived).toEqual(events.some((e) => e.kind === 'backup') ? ['Backup 1'] : []);

  const collided = preview.patrols.find((p) => eq(p.pos, n.player));
  if (collided) {
    expect(n.status).toBe('busted');
    expect(events.at(-1)!.by).toBe(collided.id);
    return;
  }
  const watchers = visionMap(s.tiles, preview.patrols, preview.cameras, preview.smoke).get(key(n.player)) ?? [];
  const spotted = events.filter((e) => e.kind === 'camera_spotted' || e.kind === 'patrol_spotted').map((e) => e.by);
  expect(spotted).toEqual(watchers);
  if (n.status === 'playing') {
    const left = preview.smoke.map((c) => ({ ...c, turnsLeft: c.turnsLeft - 1 })).filter((c) => c.turnsLeft > 0);
    expect(n.smoke).toEqual(left);
  }
}

describe('random action sequences', () => {
  it('keeps the preview equal to the next step and never writes into a state', () => {
    const met = new Map<string, number>();
    const count = (what: string, by = 1) => met.set(what, (met.get(what) ?? 0) + by);

    for (let seed = 1; seed <= SEEDS; seed++) {
      playRandom(seed, (s, a, n, rng) => {
        const thrown = randomDecoy(s, rng);
        if (thrown.kind === 'decoy') decoyResponder(s, thrown.target);
        for (const action of [a, wait, smoke, thrown]) checkPreview(s, action);
        for (const e of n.events.slice(s.events.length)) count(e.kind);
        if (n.decisions.length - s.decisions.length > 1) count('two decisions');
        if (n.patrols.some((p) => p.id === 'Backup 1' && p.detour.length > 0)) count('backup on a detour');
      });
    }

    // Guards against the sequences quietly no longer reaching the new rules.
    const wanted = [
      'smoke_used',
      'decoy_used',
      'roadblock',
      'sweep',
      'backup',
      'two decisions',
      'patrol_spotted',
      'camera_spotted',
      'loot_taken',
      'busted',
      'backup on a detour',
    ];
    expect(wanted.filter((what) => !met.has(what))).toEqual([]);
  }, 30000);

  it('gives the same run for the same seed and actions', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const ignore = () => {};
      expect(playRandom(seed, ignore)).toEqual(playRandom(seed, ignore));
    }
  });
});
