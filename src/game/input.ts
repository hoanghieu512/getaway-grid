import { TRAINING_SEED } from '../engine/generator';
import { decoyResponder, legalDecoyTargets, step } from '../engine/engine';
import { add, DELTA, DIRS, eq, manhattan } from '../engine/geometry';
import { parseSeed } from '../engine/rng';
import type { Action, Dir, GameState, Vec } from '../engine/types';

export type Mode = { kind: 'title' } | { kind: 'play' } | { kind: 'aim'; cursor: Vec };

export type Tool = 'smoke' | 'decoy';

export type Button = Tool | 'wait' | 'retry' | 'new';

export type Command =
  | { kind: 'act'; action: Action }
  | { kind: 'retry' }
  | { kind: 'new' }
  | { kind: 'start' }
  | { kind: 'tool'; tool: Tool }
  | { kind: 'cursor'; dir: Dir }
  | { kind: 'confirm' }
  | { kind: 'cancel' };

/** Kept apart from Command so that only `act` can ever take a turn. */
export type Effect =
  | { kind: 'mode'; mode: Mode }
  | { kind: 'act'; action: Action }
  | { kind: 'retry' }
  | { kind: 'new' }
  | { kind: 'reject' };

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

const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'OS',
  'Super',
  'Hyper',
  'Fn',
  'FnLock',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Symbol',
  'SymbolLock',
]);

export function commandForKey(
  e: { key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean },
  mode: Mode['kind'] = 'play',
): Command | null {
  // A held key must not commit extra turns, and modified keys belong to the browser.
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (mode === 'title') return MODIFIER_KEYS.has(e.key) ? null : { kind: 'start' };

  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'r') return { kind: 'retry' };
  if (k === 'n') return { kind: 'new' };
  const dir = KEY_TO_DIR[k];

  if (mode === 'aim') {
    if (k === 'Enter' || k === ' ') return { kind: 'confirm' };
    if (k === 'Escape' || k === '2') return { kind: 'cancel' };
    return dir ? { kind: 'cursor', dir } : null;
  }

  if (k === '1') return { kind: 'tool', tool: 'smoke' };
  if (k === '2') return { kind: 'tool', tool: 'decoy' };
  if (k === ' ') return { kind: 'act', action: { kind: 'wait' } };
  return dir ? { kind: 'act', action: { kind: 'move', dir } } : null;
}

export function actionForCell(state: GameState, cell: Vec): Action | null {
  if (eq(cell, state.player)) return { kind: 'wait' };
  if (cell.x < 0 || cell.y < 0 || cell.x >= state.width || cell.y >= state.height) return null;
  const dir = DIRS.find((d) => eq(add(state.player, DELTA[d]), cell));
  return dir ? { kind: 'move', dir } : null;
}

export function commandForClick(mode: Mode, state: GameState, cell: Vec, button: Button | null): Command | null {
  if (mode.kind === 'title') return { kind: 'start' };
  if (state.status !== 'playing') return button === 'retry' || button === 'new' ? { kind: button } : null;
  if (mode.kind === 'aim') {
    if (decoyResponder(state, cell) === null) return { kind: 'cancel' };
    return { kind: 'act', action: { kind: 'decoy', target: cell } };
  }
  if (button === 'smoke' || button === 'decoy') return { kind: 'tool', tool: button };
  const action: Action | null = button === 'wait' ? { kind: 'wait' } : actionForCell(state, cell);
  return action ? { kind: 'act', action } : null;
}

export function toolReady(state: GameState, tool: Tool): boolean {
  // The engine returns the same object for an action it does not allow.
  if (tool === 'smoke') return step(state, { kind: 'smoke' }) !== state;
  return legalDecoyTargets(state).length > 0;
}

export function firstCursor(targets: readonly Vec[], crew: Vec): Vec | undefined {
  // Farthest first, so that confirming at once does not call a patrol next to the crew.
  return [...targets].sort((a, b) => manhattan(b, crew) - manhattan(a, crew))[0];
}

export function moveCursor(targets: readonly Vec[], cursor: Vec, dir: Dir): Vec {
  const d = DELTA[dir];
  const ahead = targets.filter((t) => (t.x - cursor.x) * d.x + (t.y - cursor.y) * d.y > 0);
  // Rows rank first so that N/S visit every row and E/W walk along one: no target is out of reach.
  ahead.sort(
    (a, b) =>
      Math.abs(a.y - cursor.y) - Math.abs(b.y - cursor.y) || Math.abs(a.x - cursor.x) - Math.abs(b.x - cursor.x),
  );
  return ahead[0] ?? cursor;
}

/** Returns the same object when nothing changes, so the scene can skip the redraw. */
export function hoverMode(mode: Mode, state: GameState, cell: Vec): Mode {
  if (mode.kind !== 'aim' || eq(mode.cursor, cell) || decoyResponder(state, cell) === null) return mode;
  return { kind: 'aim', cursor: cell };
}

export function resolve(mode: Mode, state: GameState, command: Command): Effect | null {
  switch (command.kind) {
    case 'act':
    case 'retry':
    case 'new':
      return command;
    case 'start':
    case 'cancel':
      return { kind: 'mode', mode: { kind: 'play' } };
    case 'tool': {
      if (!toolReady(state, command.tool)) return { kind: 'reject' };
      if (command.tool === 'smoke') return { kind: 'act', action: { kind: 'smoke' } };
      const cursor = firstCursor(legalDecoyTargets(state), state.player);
      return cursor ? { kind: 'mode', mode: { kind: 'aim', cursor } } : { kind: 'reject' };
    }
    case 'cursor': {
      if (mode.kind !== 'aim') return null;
      const cursor = moveCursor(legalDecoyTargets(state), mode.cursor, command.dir);
      return { kind: 'mode', mode: { kind: 'aim', cursor } };
    }
    case 'confirm':
      return mode.kind === 'aim' ? { kind: 'act', action: { kind: 'decoy', target: mode.cursor } } : null;
  }
}

const FINISHED_KEY = 'getaway-grid:finished';

export function randomSeed(random: () => number): number {
  return 1 + Math.floor(random() * 99999);
}

export function chooseSeed(search: string, finishedBefore: boolean, random: () => number): number {
  const fromUrl = parseSeed(new URLSearchParams(search).get('seed'));
  return fromUrl ?? (finishedBefore ? randomSeed(random) : TRAINING_SEED);
}

// Storage is passed as a getter because a blocked browser throws on the property access itself.
export function readFinished(storage: () => Pick<Storage, 'getItem'>): boolean {
  try {
    return storage().getItem(FINISHED_KEY) !== null;
  } catch {
    return false;
  }
}

export function markFinished(storage: () => Pick<Storage, 'setItem'>): void {
  try {
    storage().setItem(FINISHED_KEY, '1');
  } catch {
    // A player with blocked storage stays new.
  }
}
