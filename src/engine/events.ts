import type { GameEvent, GameState } from './types';

/** Appends to a new list, so the list shared with the previous state is left alone. */
export function logEvent(state: GameState, event: Omit<GameEvent, 'turn'>): void {
  state.events = [...state.events, { turn: state.turn, ...event }];
}
