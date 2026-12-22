import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine/engine';
import { actionForCell, commandForKey } from '../src/game/input';

const press = (key: string, changes: { repeat?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {}) =>
  commandForKey({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...changes });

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
    for (const key of ['q', 'Enter', 'Shift']) expect(press(key), key).toBeNull();
  });

  it('ignores repeats and browser shortcuts', () => {
    for (const key of [' ', 'ArrowRight', 'n', 'r']) {
      expect(press(key, { repeat: true }), key).toBeNull();
      expect(press(key, { ctrlKey: true }), key).toBeNull();
      expect(press(key, { metaKey: true }), key).toBeNull();
      expect(press(key, { altKey: true }), key).toBeNull();
    }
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
