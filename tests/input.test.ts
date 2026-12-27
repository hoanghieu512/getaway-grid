import { describe, expect, it } from 'vitest';
import { createGame, legalDecoyTargets, step } from '../src/engine/engine';
import { eq, key, manhattan } from '../src/engine/geometry';
import { beginRun, pickNext } from '../src/engine/run';
import {
  actionForCell,
  chooseSeed,
  commandForClick,
  commandForKey,
  firstCursor,
  hasBadSeed,
  hoverMode,
  markFinished,
  moveCursor,
  randomSeed,
  readFinished,
  readBest,
  resolve,
  saveBest,
  smokeCells,
  toolReady,
  type Mode,
} from '../src/game/input';
import { pickButtons, stopButtonAt } from '../src/game/view';
import { at, cameraAt, replay } from './helpers';

type Modifiers = { repeat?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean };
const press = (key: string, changes: Modifiers = {}, mode: Mode['kind'] = 'play') =>
  commandForKey({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...changes }, mode);

const title: Mode = { kind: 'title' };
const play: Mode = { kind: 'play' };
const aim = (x: number, y: number): Mode => ({ kind: 'aim', cursor: at(x, y) });

const move = (dir: 'N' | 'E' | 'S' | 'W') => ({ kind: 'move', dir }) as const;

describe('commandForKey', () => {
  it('maps arrows, WASD and Space to actions, in either letter case', () => {
    const keys = [
      ['ArrowUp', 'w', 'W', 'N'],
      ['ArrowRight', 'd', 'D', 'E'],
      ['ArrowDown', 's', 'S', 'S'],
      ['ArrowLeft', 'a', 'A', 'W'],
    ] as const;
    for (const [arrow, lower, upper, dir] of keys) {
      for (const key of [arrow, lower, upper]) expect(press(key), key).toEqual({ kind: 'act', action: move(dir) });
    }
    expect(press(' ')).toEqual({ kind: 'act', action: { kind: 'wait' } });
  });

  it('maps R to retry and N to a new run', () => {
    for (const key of ['r', 'R']) expect(press(key)).toEqual({ kind: 'retry' });
    for (const key of ['n', 'N']) expect(press(key)).toEqual({ kind: 'new' });
  });

  it('ignores other keys', () => {
    for (const key of ['q', 'Shift']) expect(press(key), key).toBeNull();
  });

  it('restarts with Enter only once the run is over', () => {
    const state = createGame(1);
    expect(press('Enter')).toEqual({ kind: 'confirm' });
    expect(resolve(play, state, { kind: 'confirm' })).toBeNull();
    for (const status of ['busted', 'escaped'] as const) {
      expect(resolve(play, { ...state, status }, { kind: 'confirm' })).toEqual({ kind: 'retry' });
      expect(resolve({ kind: 'stop' }, { ...state, status }, { kind: 'confirm' })).toBeNull();
    }
  });

  it('ignores repeats and browser shortcuts in every mode', () => {
    for (const mode of ['title', 'play', 'aim'] as const) {
      for (const key of [' ', 'ArrowRight', 'n', 'r', '1', '2', 'Enter', 'Escape']) {
        expect(press(key, { repeat: true }, mode), key).toBeNull();
        expect(press(key, { ctrlKey: true }, mode), key).toBeNull();
        expect(press(key, { metaKey: true }, mode), key).toBeNull();
        expect(press(key, { altKey: true }, mode), key).toBeNull();
      }
    }
  });

  it('maps 1 and 2 to the tools in play', () => {
    expect(press('1')).toEqual({ kind: 'tool', tool: 'smoke' });
    expect(press('2')).toEqual({ kind: 'tool', tool: 'decoy' });
  });

  it('starts from the title on any key, turn keys included, but not on a modifier alone', () => {
    for (const key of [' ', 'ArrowRight', 'w', '1', '2', 'r', 'n', 'q', 'Enter', 'Escape']) {
      expect(press(key, {}, 'title'), key).toEqual({ kind: 'start' });
    }
    for (const key of ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock']) {
      expect(press(key, {}, 'title'), key).toBeNull();
    }
  });

  it('moves, confirms and cancels while aiming, and never takes a plain turn', () => {
    expect(press('ArrowUp', {}, 'aim')).toEqual({ kind: 'cursor', dir: 'N' });
    expect(press('d', {}, 'aim')).toEqual({ kind: 'cursor', dir: 'E' });
    for (const key of ['Enter', '2']) expect(press(key, {}, 'aim'), key).toEqual({ kind: 'confirm' });
    expect(press('Escape', {}, 'aim')).toEqual({ kind: 'cancel' });
    expect(press('1', {}, 'aim')).toBeNull();
    expect(press('r', {}, 'aim')).toEqual({ kind: 'retry' });
    expect(press('n', {}, 'aim')).toEqual({ kind: 'new' });
  });
});

describe('a tool in hand', () => {
  it('is never spent by Space', () => {
    for (const mode of ['smoke', 'aim'] as const) expect(press(' ', {}, mode), mode).toBeNull();
  });

  it('is used by the second press of its own key', () => {
    expect(press('1', {}, 'smoke')).toEqual({ kind: 'confirm' });
    expect(press('2', {}, 'aim')).toEqual({ kind: 'confirm' });
  });
});

function aboutToBeCaught() {
  const first = beginRun(505);
  const second = pickNext({ ...first, game: replay(first.game, 'RRRURUUU') }, 'smoke');
  return replay(second.game, 'UR1..');
}

function openedAim(state: Parameters<typeof toolReady>[0]) {
  const effect = resolve(play, state, { kind: 'tool', tool: 'decoy' });
  if (effect?.kind !== 'mode' || effect.mode.kind !== 'aim') throw new Error('Aim mode did not open');
  return effect.mode.cursor;
}

describe('resolve', () => {
  const state = createGame(1);
  const targets = legalDecoyTargets(state);

  it('leaves the title without taking a turn, by key or by click', () => {
    const byClick = commandForClick(title, state, at(1, 4), null);
    expect(byClick).toEqual({ kind: 'start' });
    expect(resolve(title, state, byClick!)).toEqual({ kind: 'mode', mode: play });
  });

  it('asks before it drops a run in progress, by key or by click', () => {
    const running = step(state, move('E'));
    for (const kind of ['retry', 'new'] as const) {
      const other = kind === 'retry' ? 'new' : 'retry';
      const ask: Mode = { kind: 'ask', ask: kind };
      expect(commandForClick(play, running, at(10, 9), kind)).toEqual({ kind });
      expect(resolve(play, running, { kind })).toEqual({ kind: 'mode', mode: ask });
      expect(resolve(ask, running, { kind })).toEqual({ kind });
      expect(resolve(ask, running, { kind: 'confirm' })).toEqual({ kind });
      expect(resolve(ask, running, { kind: other })).toEqual({ kind: 'mode', mode: play });
      expect(resolve(ask, running, { kind: 'cancel' })).toEqual({ kind: 'mode', mode: play });
      expect(resolve(play, state, { kind })).toEqual({ kind });
      expect(resolve(play, { ...running, status: 'busted' }, { kind })).toEqual({ kind });
      expect(commandForClick(ask, running, at(3, 3), 'confirm')).toEqual({ kind: 'confirm' });
      expect(commandForClick(ask, running, at(1, 4), null)).toEqual({ kind: 'cancel' });
    }
    expect(press('Enter', {}, 'ask')).toEqual({ kind: 'confirm' });
    for (const key of ['ArrowUp', ' ', 'Escape', '1', 'h']) expect(press(key, {}, 'ask'), key).toEqual({ kind: 'cancel' });
    expect(press('Shift', {}, 'ask')).toBeNull();
  });

  it('picks between blocks with 1 to 3 or a click, and asks before it drops the run there', () => {
    const stop: Mode = { kind: 'stop' };
    const cleared = { ...state, status: 'escaped' as const };
    expect(['1', '2', '3', '4', ' ', 'ArrowUp', 'Enter'].map((key) => press(key, {}, 'stop'))).toEqual([
      { kind: 'pick', pick: 'smoke' },
      { kind: 'pick', pick: 'decoy' },
      { kind: 'pick', pick: 'cool' },
      null,
      null,
      null,
      null,
    ]);
    for (const { id, pick, x, y } of pickButtons(state.player)) {
      expect(stopButtonAt(at(x + 1, y + 1), cleared)).toBe(id);
      expect(commandForClick(stop, cleared, at(1, 4), id)).toEqual({ kind: 'pick', pick });
    }
    expect(commandForClick(stop, cleared, at(1, 4), null)).toBeNull();
    expect(resolve(stop, cleared, { kind: 'retry' }, true)).toEqual({ kind: 'mode', mode: { kind: 'ask', ask: 'retry' } });
    expect(resolve(play, state, { kind: 'new' }, true)).toEqual({ kind: 'mode', mode: { kind: 'ask', ask: 'new' } });
  });

  it('shows the smoke first and drops it on the second press or click', () => {
    const preview: Mode = { kind: 'smoke' };
    const drop = { kind: 'act', action: { kind: 'smoke' } };
    expect(resolve(play, state, { kind: 'tool', tool: 'smoke' })).toEqual({ kind: 'mode', mode: preview });
    for (const key of ['1', 'Enter']) expect(resolve(preview, state, press(key, {}, 'smoke')!), key).toEqual(drop);
    const cells = smokeCells(state);
    expect(cells).toEqual(step(state, { kind: 'smoke' }).smoke[0]!.cells);
    for (const cell of cells) expect(commandForClick(preview, state, cell, null)).toEqual({ kind: 'confirm' });
    expect(commandForClick(preview, state, at(10, 1), 'smoke')).toEqual({ kind: 'confirm' });
  });

  it('opens Help with H while a tool is in hand', () => {
    for (const mode of ['play', 'smoke', 'aim', 'stop'] as const) expect(press('h', {}, mode), mode).toEqual({ kind: 'help' });
    expect(press('h', {}, 'ask')).toEqual({ kind: 'cancel' });
  });

  it('leaves the smoke preview without a turn', () => {
    const preview: Mode = { kind: 'smoke' };
    for (const key of ['Escape', 'ArrowUp', 'd']) expect(press(key, {}, 'smoke'), key).toEqual({ kind: 'cancel' });
    expect(press('Shift', {}, 'smoke')).toBeNull();
    for (const button of [null, 'wait'] as const) {
      expect(commandForClick(preview, state, at(5, 5), button)).toEqual({ kind: 'cancel' });
    }
    expect(resolve(preview, state, { kind: 'cancel' })).toEqual({ kind: 'mode', mode: play });
    expect(press('2', {}, 'smoke')).toEqual({ kind: 'tool', tool: 'decoy' });
    expect(commandForClick(preview, state, at(10, 1), 'decoy')).toEqual({ kind: 'tool', tool: 'decoy' });
    expect(commandForClick(preview, state, at(10, 8), 'retry')).toEqual({ kind: 'retry' });
    expect(smokeCells({ ...state, smokeCharges: 0 })).toEqual([]);
  });

  it('opens aim mode on the legal cell farthest from the crew', () => {
    const effect = resolve(play, state, { kind: 'tool', tool: 'decoy' });
    const farthest = Math.max(...targets.map((t) => manhattan(t, state.player)));
    const cursor = targets.find((t) => manhattan(t, state.player) === farthest)!;
    expect(farthest).toBeGreaterThan(1);
    expect(effect).toEqual({ kind: 'mode', mode: { kind: 'aim', cursor } });
  });

  it('opens aim mode on a cell that saves a crew about to be caught, unseen if it can', () => {
    const trapped = aboutToBeCaught();
    expect(step(trapped, { kind: 'wait' }).status).toBe('busted');
    const thrown = step(trapped, { kind: 'decoy', target: openedAim(trapped) });
    expect([thrown.status, thrown.heat]).toEqual(['playing', trapped.heat]);
  });

  it('opens aim mode on a cell that saves the crew even when it will be seen', () => {
    const watched = { ...aboutToBeCaught(), cameras: [cameraAt(at(2, 8), ['N'])] };
    const thrown = step(watched, { kind: 'decoy', target: openedAim(watched) });
    expect([thrown.status, thrown.heat]).toEqual(['playing', watched.heat + 1]);
  });

  it('rejects a tool with no charge, and ignores it after the run', () => {
    const spent = { ...state, smokeCharges: 0, decoyCharges: 0 };
    const over = { ...state, status: 'busted' as const };
    for (const s of [spent, over]) {
      for (const tool of ['smoke', 'decoy'] as const) {
        expect(toolReady(s, tool)).toBe(false);
        expect(resolve(play, s, { kind: 'tool', tool })).toEqual(s === over ? null : { kind: 'reject' });
      }
    }
  });

  it('rejects the decoy alone when no target is legal', () => {
    // With a patrol on every cell that could take it, nothing is left to aim at.
    const patrol = state.patrols[0]!;
    const cells = [...targets, ...state.patrols.map((p) => p.pos)];
    const blocked = { ...state, patrols: cells.map((pos) => ({ ...patrol, pos })) };
    expect(toolReady(blocked, 'decoy')).toBe(false);
    expect(toolReady(blocked, 'smoke')).toBe(true);
    expect(resolve(play, blocked, { kind: 'tool', tool: 'decoy' })).toEqual({ kind: 'reject' });
  });

  it('throws the decoy at the cursor on confirm, and cancels without a turn', () => {
    const cursor = targets[0]!;
    const mode: Mode = { kind: 'aim', cursor };
    const effect = resolve(mode, state, { kind: 'confirm' });
    expect(effect).toEqual({ kind: 'act', action: { kind: 'decoy', target: cursor } });
    expect(resolve(mode, state, { kind: 'cancel' })).toEqual({ kind: 'mode', mode: play });
  });

  it('confirms a click on a legal cell and cancels a click anywhere else', () => {
    const mode: Mode = { kind: 'aim', cursor: targets[0]! };
    const target = targets.at(-1)!;
    expect(commandForClick(mode, state, target, null)).toEqual({
      kind: 'act',
      action: { kind: 'decoy', target },
    });
    expect(commandForClick(mode, state, state.player, null)).toEqual({ kind: 'cancel' });
    expect(commandForClick(mode, state, at(-1, -1), null)).toEqual({ kind: 'cancel' });
    expect(commandForClick(mode, state, at(10, 1), 'smoke')).toEqual({ kind: 'cancel' });
  });

  it('turns play clicks into tools and board actions', () => {
    expect(commandForClick(play, state, at(10, 1), 'decoy')).toEqual({ kind: 'tool', tool: 'decoy' });
    expect(commandForClick(play, state, at(1, 4), null)).toEqual({ kind: 'act', action: move('E') });
    expect(commandForClick(play, state, at(5, 5), null)).toEqual({ kind: 'far', cell: at(5, 5) });
    expect(commandForClick(play, state, at(10, 5), null)).toBeNull();
  });

  it('takes Retry, New run and Help on the first click while aiming', () => {
    const mode: Mode = { kind: 'aim', cursor: targets[0]! };
    for (const kind of ['retry', 'new', 'help'] as const) {
      expect(commandForClick(mode, state, at(10, 8), kind)).toEqual({ kind });
    }
    const running = step(state, move('E'));
    expect(resolve(mode, running, { kind: 'retry' })).toEqual({ kind: 'mode', mode: { kind: 'ask', ask: 'retry' } });
  });

  it('waits on the Wait button, and only cancels the aim with it', () => {
    expect(commandForClick(play, state, at(10, 2), 'wait')).toEqual({ kind: 'act', action: { kind: 'wait' } });
    const mode: Mode = { kind: 'aim', cursor: targets[0]! };
    expect(commandForClick(mode, state, at(10, 2), 'wait')).toEqual({ kind: 'cancel' });
  });

  it('takes only Retry, New and Help once the run is over', () => {
    const over = { ...state, status: 'busted' as const };
    expect(commandForClick(play, over, at(3, 6), 'retry')).toEqual({ kind: 'retry' });
    expect(commandForClick(play, over, at(5, 6), 'new')).toEqual({ kind: 'new' });
    expect(commandForClick(play, over, at(10, 9), 'help')).toEqual({ kind: 'help' });
    for (const button of [null, 'wait', 'smoke', 'decoy'] as const) {
      // A neighbour of the crew, so that only the end of the run stops the click.
      expect(commandForClick(play, over, at(1, 4), button), String(button)).toBeNull();
    }
  });

  it('moves the cursor with the mouse over legal cells only', () => {
    const [first, second] = [targets[0]!, targets[1]!];
    const mode: Mode = { kind: 'aim', cursor: first };
    expect(hoverMode(mode, state, second)).toEqual({ kind: 'aim', cursor: second });
    expect(hoverMode(mode, state, first)).toBe(mode);
    expect(hoverMode(mode, state, state.player)).toBe(mode);
    expect(hoverMode(play, state, second)).toBe(play);
    expect(hoverMode(aim(0, 0), state, at(-1, 0))).toEqual(aim(0, 0));
  });

  it('keeps the engine state untouched until a confirm', () => {
    const moved = resolve(aim(targets[0]!.x, targets[0]!.y), state, { kind: 'cursor', dir: 'E' });
    expect(moved?.kind).toBe('mode');
    expect(state.decoyCharges).toBe(1);
    expect(step(state, { kind: 'decoy', target: targets[0]! }).decoyCharges).toBe(0);
  });
});

describe('aim cursor', () => {
  const cells = [at(2, 2), at(4, 2), at(3, 1), at(5, 3), at(1, 3)];

  it('starts on the farthest target, the first listed on a tie', () => {
    expect(firstCursor([at(0, 1), at(2, 0), at(0, 2), at(1, 0)], at(0, 0))).toEqual(at(2, 0));
    expect(firstCursor([], at(0, 0))).toBeUndefined();
  });

  it('takes the smallest row offset, then the smallest column offset, strictly ahead', () => {
    expect(moveCursor(cells, at(2, 2), 'E')).toEqual(at(4, 2));
    expect(moveCursor(cells, at(2, 2), 'N')).toEqual(at(3, 1));
    expect(moveCursor(cells, at(2, 2), 'S')).toEqual(at(1, 3));
    expect(moveCursor(cells, at(2, 2), 'W')).toEqual(at(1, 3));
  });

  it('stays put when nothing is ahead', () => {
    expect(moveCursor(cells, at(3, 1), 'N')).toEqual(at(3, 1));
  });

  it('reaches every legal cell from every other on seeds 1 to 20', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const targets = legalDecoyTargets(createGame(seed));
      expect(targets.length).toBeGreaterThan(1);
      for (const from of targets) {
        const reached = [from];
        for (const cell of reached) {
          for (const dir of ['N', 'E', 'S', 'W'] as const) {
            const next = moveCursor(targets, cell, dir);
            expect(targets.some((t) => eq(t, next))).toBe(true);
            if (!reached.some((r) => eq(r, next))) reached.push(next);
          }
        }
        expect(reached.map(key).sort(), `seed ${seed} from ${key(from)}`).toEqual(targets.map(key).sort());
      }
    }
  });
});

describe('chooseSeed', () => {
  const random = () => 0.5;

  it('starts a new player on seed 505, which builds a game', () => {
    for (const search of ['', '?seed=', '?seed=abc', '?seed=0', '?seed=1.5', '?other=7']) {
      expect(chooseSeed(search, false, random), search).toBe(505);
    }
    expect(createGame(505).seed).toBe(505);
  });

  it('draws a random seed once a run has been finished', () => {
    expect(chooseSeed('', true, random)).toBe(50000);
    expect(chooseSeed('?seed=-3', true, () => 0)).toBe(1);
  });

  it('lets a valid seed in the URL win', () => {
    for (const finished of [false, true]) expect(chooseSeed('?seed=42', finished, random)).toBe(42);
  });

  it('tells a broken seed from a good or missing one', () => {
    for (const search of ['?seed=0', '?seed=-5', '?seed=abc', '?seed=', '?seed=53.9', '?seed=4294967296']) {
      expect(hasBadSeed(search), search).toBe(true);
    }
    for (const search of ['', '?other=7', '?seed=53']) expect(hasBadSeed(search), search).toBe(false);
  });

  it('keeps random seeds between 1 and 99999', () => {
    expect(randomSeed(() => 0)).toBe(1);
    expect(randomSeed(() => 0.999999999)).toBe(99999);
  });

  it('never draws the training seed', () => {
    expect(randomSeed(() => 504.5 / 99999)).toBe(506);
  });
});

describe('finished-run flag', () => {
  it('is unset for a new player and stays set after a run', () => {
    const items = new Map<string, string>();
    const storage = () => ({
      getItem: (name: string) => items.get(name) ?? null,
      setItem: (name: string, value: string) => void items.set(name, value),
    });
    expect(readFinished(storage)).toBe(false);
    markFinished(storage);
    expect(readFinished(storage)).toBe(true);
    expect(items.size).toBe(1);
  });

  it('counts the player as new, without throwing, when storage is blocked', () => {
    const refuse = (): never => {
      throw new Error('SecurityError');
    };
    // Browsers refuse either the property itself or the calls on it.
    for (const storage of [refuse, () => ({ getItem: refuse, setItem: refuse })]) {
      expect(() => markFinished(storage)).not.toThrow();
      expect(readFinished(storage)).toBe(false);
    }
  });
});

describe('best score', () => {
  it('keeps the highest score, and ignores broken or blocked storage', () => {
    const items = new Map<string, string>();
    const storage = () => ({
      getItem: (name: string) => items.get(name) ?? null,
      setItem: (name: string, value: string) => void items.set(name, value),
    });
    expect(readBest(storage)).toBe(0);
    saveBest(storage, 0);
    expect(items.size).toBe(0);
    for (const score of [1400, 2300, 900]) saveBest(storage, score);
    expect(readBest(storage)).toBe(2300);
    for (const name of [...items.keys()]) items.set(name, 'abc');
    expect(readBest(storage)).toBe(0);
    const refuse = (): never => {
      throw new Error('SecurityError');
    };
    expect(() => saveBest(refuse, 5)).not.toThrow();
    expect(readBest(refuse)).toBe(0);
  });
});

describe('actionForCell', () => {
  // The crew starts at (0,4), on the west edge of the board.
  const state = createGame(1);

  it('waits on the crew cell', () => {
    expect(actionForCell(state, { x: 0, y: 4 })).toEqual({ kind: 'wait' });
  });

  it('moves to an orthogonal neighbour inside the grid', () => {
    expect(actionForCell(state, { x: 1, y: 4 })).toEqual(move('E'));
    expect(actionForCell(state, { x: 0, y: 3 })).toEqual(move('N'));
    expect(actionForCell(state, { x: 0, y: 5 })).toEqual(move('S'));
  });

  it('ignores off-board, diagonal and distant cells', () => {
    expect(actionForCell(state, { x: -1, y: 4 })).toBeNull();
    expect(actionForCell(state, { x: 1, y: 3 })).toBeNull();
    expect(actionForCell(state, { x: 2, y: 4 })).toBeNull();
  });
});
