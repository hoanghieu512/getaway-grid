import { TRAINING_SEED } from '../engine/generator';
import { decoyResponder, legalDecoyTargets, previewThreats, step } from '../engine/engine';
import { add, DELTA, DIRS, eq, manhattan } from '../engine/geometry';
import { parseSeed } from '../engine/rng';
import { PICKS, type StopPick } from '../engine/run';
import type { Action, Dir, GameState, Vec } from '../engine/types';
import type { TipId } from './tutorial';

export type Mode =
  | { kind: 'title' }
  | { kind: 'play' }
  | { kind: 'aim'; cursor: Vec }
  | { kind: 'smoke' }
  | { kind: 'tip'; tip: TipId }
  | { kind: 'ask'; ask: 'retry' | 'new' }
  | { kind: 'stop' };

export type Tool = 'smoke' | 'decoy';

export type Button = Tool | 'wait' | 'retry' | 'new' | 'help' | 'skip' | 'next' | 'back' | 'confirm' | 'cancel' | 'reasons' | `pick-${StopPick}`;

export type Command =
  | { kind: 'act'; action: Action }
  | { kind: 'retry' }
  | { kind: 'new' }
  | { kind: 'start' }
  | { kind: 'next' }
  | { kind: 'back' }
  | { kind: 'steer'; dir: Dir; clicked?: true }
  | { kind: 'skip' }
  | { kind: 'help' }
  | { kind: 'far'; cell: Vec }
  | { kind: 'tool'; tool: Tool }
  | { kind: 'pick'; pick: StopPick }
  | { kind: 'cursor'; dir: Dir }
  | { kind: 'confirm' }
  | { kind: 'cancel' }
  | { kind: 'reasons' };

/** Kept apart from Command so that only `act` can ever take a turn. */
export type Effect =
  | { kind: 'mode'; mode: Mode }
  | { kind: 'act'; action: Action }
  | { kind: 'retry' }
  | { kind: 'new' }
  | { kind: 'next' }
  | { kind: 'back' }
  | { kind: 'steer'; dir: Dir; clicked?: true }
  | { kind: 'skip' }
  | { kind: 'help' }
  | { kind: 'far'; cell: Vec }
  | { kind: 'pick'; pick: StopPick }
  | { kind: 'reasons' }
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
  const dir = KEY_TO_DIR[k];

  if (mode === 'tip') {
    if (MODIFIER_KEYS.has(e.key)) return null;
    if (dir) return { kind: 'steer', dir };
    return { kind: k === 'Escape' ? 'skip' : 'next' };
  }

  if (k === 'r') return { kind: 'retry' };
  if (k === 'n') return { kind: 'new' };
  if (mode === 'ask') {
    if (MODIFIER_KEYS.has(e.key)) return null;
    return { kind: k === 'Enter' ? 'confirm' : 'cancel' };
  }
  if (k === 'h') return { kind: 'help' };
  if (k === 'x' && mode !== 'stop') return { kind: 'reasons' };

  if (mode === 'aim') {
    if (k === 'Enter' || k === '2') return { kind: 'confirm' };
    if (k === 'Escape') return { kind: 'cancel' };
    return dir ? { kind: 'cursor', dir } : null;
  }

  if (mode === 'smoke') {
    if (k === 'Enter' || k === '1') return { kind: 'confirm' };
    if (k === '2') return { kind: 'tool', tool: 'decoy' };
    return k === 'Escape' || dir ? { kind: 'cancel' } : null;
  }

  if (mode === 'stop') {
    const pick = PICKS[Number(k) - 1];
    return pick ? { kind: 'pick', pick } : null;
  }
  if (k === '1') return { kind: 'tool', tool: 'smoke' };
  if (k === '2') return { kind: 'tool', tool: 'decoy' };
  if (k === 'Enter') return { kind: 'confirm' };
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
  if (mode.kind === 'tip') {
    if (button === 'skip' || button === 'back') return { kind: button };
    const drive = mode.tip === 'goal' && button === null ? actionForCell(state, cell) : null;
    return drive?.kind === 'move' ? { kind: 'steer', dir: drive.dir, clicked: true } : { kind: 'next' };
  }
  if (mode.kind === 'ask') return { kind: button === 'confirm' ? 'confirm' : 'cancel' };
  if (button === 'retry' || button === 'new' || button === 'help' || button === 'reasons') {
    return { kind: button };
  }
  if (mode.kind === 'stop') {
    const pick = PICKS.find((p) => button === `pick-${p}`);
    return pick ? { kind: 'pick', pick } : null;
  }
  if (mode.kind === 'aim') {
    if (decoyResponder(state, cell) === null) return { kind: 'cancel' };
    return { kind: 'act', action: { kind: 'decoy', target: cell } };
  }
  if (mode.kind === 'smoke') {
    if (button === 'decoy') return { kind: 'tool', tool: 'decoy' };
    const drops = button === 'smoke' || smokeCells(state).some((c) => eq(c, cell));
    return { kind: drops ? 'confirm' : 'cancel' };
  }
  if (state.status !== 'playing') return null;
  if (button === 'smoke' || button === 'decoy') return { kind: 'tool', tool: button };
  const action: Action | null = button === 'wait' ? { kind: 'wait' } : actionForCell(state, cell);
  if (action) return { kind: 'act', action };
  return state.tiles[cell.y]?.[cell.x] === undefined ? null : { kind: 'far', cell };
}

export function toolInHand(mode: Mode): Action | null {
  if (mode.kind === 'smoke') return { kind: 'smoke' };
  return mode.kind === 'aim' ? { kind: 'decoy', target: mode.cursor } : null;
}

export function smokeCells(state: GameState): readonly Vec[] {
  const { smoke } = previewThreats(state, { kind: 'smoke' });
  return smoke.length > state.smoke.length ? smoke.at(-1)!.cells : [];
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

export function safestCursor(state: GameState): Vec | undefined {
  const throws = legalDecoyTargets(state).map((target) => ({ target, after: step(state, { kind: 'decoy', target }) }));
  const alive = throws.filter(({ after }) => after.status !== 'busted');
  const unseen = alive.filter(({ after }) => after.heat === state.heat);
  const best = [unseen, alive, throws].find((group) => group.length > 0) ?? [];
  return firstCursor(
    best.map(({ target }) => target),
    state.player,
  );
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

export function resolve(
  mode: Mode,
  state: GameState,
  command: Command,
  underway = state.status === 'playing' && state.turn > 0,
): Effect | null {
  switch (command.kind) {
    case 'act':
    case 'next':
    case 'back':
    case 'steer':
    case 'far':
    case 'skip':
    case 'help':
    case 'pick':
      return command;
    case 'reasons':
      return state.status === 'playing' ? command : null;
    case 'retry':
    case 'new': {
      if (mode.kind === 'ask' && mode.ask !== command.kind) return { kind: 'mode', mode: { kind: 'play' } };
      if (mode.kind === 'ask' || !underway) return command;
      return { kind: 'mode', mode: { kind: 'ask', ask: command.kind } };
    }
    case 'start':
    case 'cancel':
      return { kind: 'mode', mode: { kind: 'play' } };
    case 'tool': {
      if (state.status !== 'playing') return null;
      if (!toolReady(state, command.tool)) return { kind: 'reject' };
      if (command.tool === 'smoke') return { kind: 'mode', mode: { kind: 'smoke' } };
      const cursor = safestCursor(state);
      return cursor ? { kind: 'mode', mode: { kind: 'aim', cursor } } : { kind: 'reject' };
    }
    case 'cursor': {
      if (mode.kind !== 'aim') return null;
      const cursor = moveCursor(legalDecoyTargets(state), mode.cursor, command.dir);
      return { kind: 'mode', mode: { kind: 'aim', cursor } };
    }
    case 'confirm': {
      if (mode.kind === 'ask') return { kind: mode.ask };
      if (mode.kind === 'play' && state.status !== 'playing') return { kind: 'retry' };
      const action = toolInHand(mode);
      return action && { kind: 'act', action };
    }
  }
}

const FINISHED_KEY = 'getaway-grid:finished';
const COACHED_KEY = 'getaway-grid:coached';

export function randomSeed(random: () => number): number {
  const seed = 1 + Math.floor(random() * 99999);
  return seed === TRAINING_SEED ? seed + 1 : seed;
}

export function chooseSeed(search: string, finishedBefore: boolean, random: () => number): number {
  const fromUrl = parseSeed(new URLSearchParams(search).get('seed'));
  return fromUrl ?? (finishedBefore ? randomSeed(random) : TRAINING_SEED);
}

export function hasBadSeed(search: string): boolean {
  const raw = new URLSearchParams(search).get('seed');
  return raw !== null && parseSeed(raw) === null;
}

// Storage is passed as a getter because a blocked browser throws on the property access itself.
function readFlag(storage: () => Pick<Storage, 'getItem'>, name: string): boolean {
  try {
    return storage().getItem(name) !== null;
  } catch {
    return false;
  }
}

function markFlag(storage: () => Pick<Storage, 'setItem'>, name: string): void {
  try {
    storage().setItem(name, '1');
  } catch {
    // A player with blocked storage stays new.
  }
}

export const readFinished = (storage: () => Pick<Storage, 'getItem'>) => readFlag(storage, FINISHED_KEY);
export const markFinished = (storage: () => Pick<Storage, 'setItem'>) => markFlag(storage, FINISHED_KEY);
export const readCoached = (storage: () => Pick<Storage, 'getItem'>) => readFlag(storage, COACHED_KEY);
export const markCoached = (storage: () => Pick<Storage, 'setItem'>) => markFlag(storage, COACHED_KEY);

const BEST_KEY = 'getaway-grid:best';

export function readBest(storage: () => Pick<Storage, 'getItem'>): number {
  try {
    const best = Number(storage().getItem(BEST_KEY));
    return Number.isInteger(best) && best > 0 ? best : 0;
  } catch {
    return 0;
  }
}

export function saveBest(storage: () => Pick<Storage, 'getItem' | 'setItem'>, score: number): void {
  if (score <= readBest(storage)) return;
  try {
    storage().setItem(BEST_KEY, String(score));
  } catch {
    return;
  }
}
