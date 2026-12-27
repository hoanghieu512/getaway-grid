import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/engine/engine';
import { DIRS } from '../src/engine/geometry';
import { startRun, TRAINING_SEED } from '../src/engine/generator';
import type { GameState } from '../src/engine/types';
import { commandForClick, commandForKey, markCoached, readCoached, readFinished, resolve, type Mode } from '../src/game/input';
import {
  backButton,
  COACH_DONE,
  dueTip,
  FULL_TOUR,
  isCoachDone,
  lessonState,
  markSeen,
  NEW_COACH,
  nextButton,
  nextLabel,
  previousCoach,
  skipButton,
  skipLabel,
  steer,
  tipButtonAt,
  tipCard,
  tipCount,
  tipHoles,
  TIPS,
  tipText,
  type Coach,
  type TipId,
} from '../src/game/tutorial';
import { HEIGHT, WIDTH, type Rect } from '../src/game/view';
import { at, move, quiet, wait } from './helpers';

function readAll(state: GameState, coach: Coach): { shown: TipId[]; coach: Coach } {
  const shown: TipId[] = [];
  for (let tip = dueTip(state, coach); tip; tip = dueTip(state, coach)) {
    shown.push(tip);
    coach = markSeen(coach, tip);
  }
  return { shown, coach };
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('when tips appear', () => {
  it('teaches the first run one part at a time', () => {
    const start = createGame(TRAINING_SEED);
    const opening = readAll(start, NEW_COACH);
    expect(opening.shown).toEqual(['goal']);
    const one = step(start, move('E'));
    const first = readAll(one, opening.coach);
    expect(first.shown).toEqual(['cops', 'watched', 'heat']);
    const two = step(one, wait);
    expect(two.status).toBe('playing');
    const second = readAll(two, first.coach);
    expect(second.shown).toEqual(['tools']);
    const loaded = readAll({ ...two, hasLoot: true }, second.coach);
    expect(loaded.shown).toEqual(['exits']);
    expect(isCoachDone(loaded.coach)).toBe(true);
  });

  it('holds the watched tip back until a cell is watched, without blocking the others', () => {
    const state = { ...quiet(), turn: 1 };
    expect(readAll(state, NEW_COACH).shown).toEqual(['goal', 'cops', 'heat']);
  });

  it('shows nothing once done, or on its own when the run is over', () => {
    const state = createGame(1);
    expect(dueTip(state, COACH_DONE)).toBeNull();
    expect(dueTip({ ...state, status: 'busted' }, NEW_COACH)).toBeNull();
  });

  it('gives the tour after the run too, with something lit for every tip', () => {
    const over = { ...createGame(TRAINING_SEED), status: 'busted' as const };
    const { shown } = readAll(over, FULL_TOUR);
    expect(shown).toEqual([...TIPS]);
    for (const id of shown) expect(tipHoles(lessonState(over), id).length, id).toBeGreaterThan(0);
  });

  it('promises another tip only when one follows', () => {
    const start = createGame(TRAINING_SEED);
    expect(nextLabel(start, NEW_COACH, 'goal')).toBe('Got it. Make a move');
    expect(nextLabel(start, FULL_TOUR, 'goal')).toBe('Next');
    const one = step(start, move('E'));
    const { coach } = readAll(start, NEW_COACH);
    expect(nextLabel(one, coach, 'cops')).toBe('Next');
    expect(nextLabel(one, { ...coach, seen: ['goal', 'cops', 'watched'] }, 'heat')).toBe('Got it');
  });

  it('goes through everything that still applies when help is asked for', () => {
    const state = createGame(TRAINING_SEED);
    expect(readAll(state, FULL_TOUR).shown).toEqual([...TIPS]);
    expect(readAll({ ...state, hasLoot: true }, FULL_TOUR).shown).toEqual(TIPS.filter((id) => id !== 'goal'));
  });
});

describe('what tips show', () => {
  it('lights something on the screen and never covers it with the card', () => {
    for (const seed of [1, 7, 86888, TRAINING_SEED]) {
      const state = startRun(seed);
      const { shown } = readAll(state, FULL_TOUR);
      expect(shown.length).toBeGreaterThanOrEqual(5);
      for (const id of shown) {
        const card = tipCard(id);
        const holes = tipHoles(state, id);
        expect(holes.length, id).toBeGreaterThan(0);
        for (const hole of holes) {
          expect(overlaps(hole, card), `${id} on seed ${seed}`).toBe(false);
          expect(hole.x >= 0 && hole.y >= 0 && hole.x + hole.width <= WIDTH && hole.y + hole.height <= HEIGHT).toBe(true);
        }
      }
    }
  });

  it('takes the numbers from the state', () => {
    const state = { ...createGame(1), maxHeat: 7, dispatchThresholds: [3] };
    expect(tipText(state, 'heat')).toEqual({
      title: 'Heat 7 ends the run',
      body: 'Each sighting adds heat, and heat follows you to the next block.\n\nHeat 3: police close an exit, search or call backup. Once you have the package, they close your nearest exit if they can. Each mark you pass brings one answer.',
    });
    const heat = (changes: Partial<GameState>) => tipText({ ...createGame(1), ...changes }, 'heat').body;
    expect(heat({ heat: 3, hasLoot: true })).toBe(heat({}));
    const exits = createGame(1).exits.map((e, i) => ({ ...e, blocked: i > 0 }));
    expect(heat({ exits })).toMatch(/Heat 2, 3, 4: police search or call backup\. Each mark you pass brings one answer\.$/);
  });

  it('lights only the exits that are still open', () => {
    const state = createGame(1);
    const exits = state.exits.map((e, i) => ({ ...e, blocked: i === 0 }));
    expect(tipHoles({ ...state, exits }, 'exits')).toHaveLength(state.exits.length - 1);
  });
});

describe('tip input', () => {
  const state = createGame(1);
  const mode: Mode = { kind: 'tip', tip: 'goal' };
  const press = (key: string, kind: Mode['kind'], repeat = false) =>
    commandForKey({ key, repeat, ctrlKey: false, metaKey: false, altKey: false }, kind);

  it('goes on with any key, and hands movement keys to the tip', () => {
    for (const key of [' ', 'r', 'n', '1', 'h', 'Enter']) expect(press(key, 'tip')).toEqual({ kind: 'next' });
    for (const key of ['ArrowUp', 'w']) expect(press(key, 'tip')).toEqual({ kind: 'steer', dir: 'N' });
    expect(press('Escape', 'tip')).toEqual({ kind: 'skip' });
    expect(press('Shift', 'tip')).toBeNull();
    expect(press('ArrowUp', 'tip', true)).toBeNull();
  });

  it('skips on the button and goes on with a click anywhere else', () => {
    for (const id of TIPS) {
      const b = skipButton(id);
      expect(tipButtonAt(at(b.x + b.width / 2, b.y + b.height / 2), id, true)).toBe('skip');
      expect(tipButtonAt(at(b.x - 1, b.y), id, true)).toBeNull();
      const next = nextButton(id);
      expect(tipButtonAt(at(next.x + 1, next.y + 1), id, true)).toBe('next');
      expect(overlaps(b, next)).toBe(false);
      const card = tipCard(id);
      expect(card.y + card.height).toBeLessThanOrEqual(HEIGHT);
    }
    expect(commandForClick(mode, state, at(1, 4), 'skip')).toEqual({ kind: 'skip' });
    expect(commandForClick(mode, state, at(5, 5), null)).toEqual({ kind: 'next' });
    expect(commandForClick(mode, state, at(1, 4), null)).toEqual({ kind: 'steer', dir: 'E', clicked: true });
    expect(commandForClick({ kind: 'tip', tip: 'cops' }, state, at(1, 4), null)).toEqual({ kind: 'next' });
    expect(commandForClick(mode, state, at(1, 4), 'back')).toEqual({ kind: 'back' });
  });

  it('drives off from the first tip of a first run, but not from Help', () => {
    for (const dir of DIRS) expect(steer(state, NEW_COACH, 'goal', dir), dir).toBe('drive');
    expect(steer(state, FULL_TOUR, 'goal', 'E')).toBe('next');
    expect(steer(state, FULL_TOUR, 'goal', 'W')).toBe('stay');
    expect(steer(state, FULL_TOUR, 'goal', 'W', true)).toBe('next');
    expect(steer(state, NEW_COACH, 'goal', 'W', true)).toBe('drive');
  });

  it('goes back one tip with the left arrow, when there is one to go back to', () => {
    const second = markSeen(FULL_TOUR, 'goal');
    expect(steer(state, second, 'cops', 'W')).toBe('back');
    expect(steer(state, second, 'cops', 'E')).toBe('next');
    expect(dueTip(state, previousCoach(state, second, 'cops')!)).toBe('goal');
    expect(previousCoach(state, FULL_TOUR, 'goal')).toBeNull();
    const loaded = { ...state, hasLoot: true, turn: 1 };
    expect(previousCoach(loaded, markSeen(NEW_COACH, 'goal'), 'cops')).toBeNull();
  });

  it('puts Back clear of the other buttons, and only when it works', () => {
    for (const id of TIPS) {
      const b = backButton(id);
      const middle = at(b.x + b.width / 2, b.y + b.height / 2);
      expect(tipButtonAt(middle, id, true)).toBe('back');
      expect(tipButtonAt(middle, id, false)).toBeNull();
      expect(overlaps(b, skipButton(id)) || overlaps(b, nextButton(id))).toBe(false);
    }
  });

  it('counts only the tips that Help will show', () => {
    const loaded = { ...createGame(TRAINING_SEED), hasLoot: true };
    expect(tipCount(loaded, FULL_TOUR, 'cops')).toBe('1 of 5');
    expect(tipCount(createGame(TRAINING_SEED), FULL_TOUR, 'exits')).toBe('6 of 6');
    expect(tipCount(createGame(TRAINING_SEED), NEW_COACH, 'goal')).toBe('1 of 6');
  });

  it('closes Help, and skips the tips of a first run', () => {
    expect([skipLabel(FULL_TOUR), skipLabel(NEW_COACH)]).toEqual(['Close', 'Skip tips']);
  });

  it('opens help with H, also after the run', () => {
    expect(press('H', 'play')).toEqual({ kind: 'help' });
    expect(resolve({ kind: 'play' }, state, { kind: 'help' })).toEqual({ kind: 'help' });
    expect(resolve({ kind: 'play' }, { ...state, status: 'busted' }, { kind: 'help' })).toEqual({ kind: 'help' });
  });

  it('remembers a finished tutorial apart from a finished run', () => {
    const items = new Map<string, string>();
    const storage = () => ({
      getItem: (name: string) => items.get(name) ?? null,
      setItem: (name: string, value: string) => void items.set(name, value),
    });
    markCoached(storage);
    expect(readCoached(storage)).toBe(true);
    expect(readFinished(storage)).toBe(false);
  });
});
