import type { GameState } from '../engine/types';
import type { Mode } from './input';

export interface Reasons {
  readonly open: boolean;
  readonly auto: boolean;
}

export const FRESH_REASONS: Reasons = { open: false, auto: true };

export const afterTurn = (reasons: Reasons, before: GameState, after: GameState): Reasons => ({
  ...reasons,
  open: reasons.auto && after.decisions.length > before.decisions.length,
});

export function toggleReasons(reasons: Reasons, state: GameState): Reasons {
  if (!reasons.open) return { open: true, auto: true };
  const answeredThisTurn = state.decisions.at(-1)?.turn === state.turn;
  return { open: false, auto: reasons.auto && !answeredThisTurn };
}

export const showsReasons = (reasons: Reasons, state: GameState, mode: Mode): boolean =>
  reasons.open && state.status === 'playing' && mode.kind !== 'tip';

const SWITCH_MODES: ReadonlySet<Mode['kind']> = new Set(['play', 'smoke', 'aim']);

export const canSwitchReasons = (state: GameState, mode: Mode): boolean =>
  state.status === 'playing' && SWITCH_MODES.has(mode.kind);

const AUTO_KEY = 'getaway-grid:reasons';

export function readAutoReasons(storage: () => Pick<Storage, 'getItem'>): boolean {
  try {
    return storage().getItem(AUTO_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveAutoReasons(storage: () => Pick<Storage, 'setItem'>, auto: boolean): void {
  try {
    storage().setItem(AUTO_KEY, auto ? 'on' : 'off');
  } catch {
    return;
  }
}
