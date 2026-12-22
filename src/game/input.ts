import { add, DELTA, DIRS, eq } from '../engine/geometry';
import type { Action, Dir, GameState, Vec } from '../engine/types';

export type Command = { kind: 'act'; action: Action } | { kind: 'retry' } | { kind: 'new' };

const KEY_TO_DIR: Record<string, Dir> = {
  ArrowUp: 'N',
  ArrowRight: 'E',
  ArrowDown: 'S',
  ArrowLeft: 'W',
  w: 'N',
  d: 'E',
  s: 'S',
  a: 'W',
};

export function commandForKey(e: {
  key: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): Command | null {
  // A held key must not commit extra turns, and modified keys belong to the browser.
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'r') return { kind: 'retry' };
  if (k === 'n') return { kind: 'new' };
  if (k === ' ') return { kind: 'act', action: { kind: 'wait' } };
  const dir = KEY_TO_DIR[k];
  return dir ? { kind: 'act', action: { kind: 'move', dir } } : null;
}

export function actionForCell(state: GameState, cell: Vec): Action | null {
  if (eq(cell, state.player)) return { kind: 'wait' };
  if (cell.x < 0 || cell.y < 0 || cell.x >= state.width || cell.y >= state.height) return null;
  const dir = DIRS.find((d) => eq(add(state.player, DELTA[d]), cell));
  return dir ? { kind: 'move', dir } : null;
}
