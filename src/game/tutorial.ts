import type { GameState, Vec } from '../engine/types';
import { dispatchNote } from './copy';
import {
  BOARD_X,
  cellCorner,
  contains,
  dangerCells,
  deadlyCells,
  HEAT_AREA,
  PANEL_BUTTONS,
  PANEL_WIDTH,
  PANEL_X,
  previewFor,
  TILE,
  type Rect,
} from './view';

export const TIPS = ['goal', 'cops', 'watched', 'heat', 'tools', 'exits'] as const;

export type TipId = (typeof TIPS)[number];

export interface Coach {
  seen: readonly TipId[];
  tour: boolean;
}

export const NEW_COACH: Coach = { seen: [], tour: false };
export const FULL_TOUR: Coach = { seen: [], tour: true };
export const COACH_DONE: Coach = { seen: TIPS, tour: false };

const FIRST_TURN: Record<TipId, number> = { goal: 0, cops: 1, watched: 1, heat: 1, tools: 2, exits: 0 };

const watchedNow = (state: GameState): Vec[] => dangerCells(state, previewFor(state, { kind: 'play' }));

function isDue(state: GameState, id: TipId, tour: boolean): boolean {
  if (id === 'goal' && state.hasLoot) return false;
  if (id === 'watched' && watchedNow(state).length === 0) return false;
  if (tour) return true;
  if (id === 'exits') return state.hasLoot;
  return state.turn >= FIRST_TURN[id];
}

export const lessonState = (state: GameState): GameState =>
  state.status === 'playing' ? state : { ...state, status: 'playing' };

export function dueTip(state: GameState, coach: Coach): TipId | null {
  if (state.status !== 'playing' && !coach.tour) return null;
  const lesson = lessonState(state);
  return TIPS.find((id) => !coach.seen.includes(id) && isDue(lesson, id, coach.tour)) ?? null;
}

export function nextLabel(state: GameState, coach: Coach, id: TipId): string {
  if (dueTip(state, markSeen(coach, id))) return 'Next';
  return id === 'goal' ? 'Got it, drive one cell' : 'Got it';
}

export const markSeen = (coach: Coach, id: TipId): Coach => ({ ...coach, seen: [...coach.seen, id] });

export const isCoachDone = (coach: Coach): boolean => TIPS.every((id) => coach.seen.includes(id));

export function tipText(state: GameState, id: TipId): { title: string; body: string } {
  switch (id) {
    case 'goal':
      return {
        title: 'Get the package',
        body: 'The orange car is you. Drive to the package first.\n\nUse the arrows, WASD, or click the next cell.',
      };
    case 'cops':
      return {
        title: 'Cops move when you do',
        body: 'A red sign shows where a cop goes next.\n\nNever drive onto a cop or a red sign.',
      };
    case 'watched':
      return {
        title: 'Yellow boxes are watched',
        body: 'They show where cops and cameras look after your next move.\n\nMove into one, or stay in one, and you are seen.\n\nA camera adds 1 heat, a cop adds 2.',
      };
    case 'heat': {
      const canClose = state.exits.filter((e) => !e.blocked).length > 1;
      const answers = [
        dispatchNote({ ...state, heat: 0, hasLoot: false }),
        ...(canClose ? ['Once you have the package, they close your nearest exit if they can.'] : []),
      ].join(' ');
      return {
        title: `Heat ${state.maxHeat} ends the run`,
        body: `Each sighting adds heat, and heat follows you to the next block.\n\n${answers}`,
      };
    }
    case 'tools':
      return {
        title: 'In trouble?',
        body: 'Smoke hides your cell and the ones beside it for 3 turns, counting this one. It stays put, and cops can still drive through it.\n\nDecoy lures the cop nearest the cell you pick. It can still see you.\n\nEach uses your turn. What you save goes with you to the next block.',
      };
    case 'exits':
      return {
        title: 'Get out',
        body: 'With the package, reach any green exit to clear the block. Three blocks make a run.\n\nFewer turns and lower heat give more points.',
      };
  }
}

const cellRect = (cell: Vec): Rect => ({ ...cellCorner(cell), width: TILE, height: TILE });

export function tipHoles(state: GameState, id: TipId): Rect[] {
  switch (id) {
    case 'goal':
      return [state.player, state.loot].map(cellRect);
    case 'cops':
      return deadlyCells(state, previewFor(state, { kind: 'play' })).map(cellRect);
    case 'watched':
      return [...watchedNow(state), ...state.cameras.map((c) => c.pos)].map(cellRect);
    case 'heat':
      return [HEAT_AREA];
    case 'tools': {
      const first = PANEL_BUTTONS[0]!;
      return [{ x: PANEL_X - 10, y: first.y - 10, width: PANEL_WIDTH + 20, height: first.height + 20 }];
    }
    case 'exits':
      return state.exits.filter((e) => !e.blocked).map((e) => cellRect(e.pos));
  }
}

const CARD_HEIGHT: Record<TipId, number> = { goal: 380, cops: 380, watched: 440, heat: 440, tools: 540, exits: 440 };

export function tipCard(id: TipId): Rect {
  const onBoard = id === 'heat' || id === 'tools';
  const x = onBoard ? BOARD_X + 9 * TILE - PANEL_WIDTH - 24 : PANEL_X;
  return { x, y: 244, width: PANEL_WIDTH, height: CARD_HEIGHT[id] };
}

export function skipButton(id: TipId): Rect {
  const card = tipCard(id);
  return { x: card.x + card.width - 142, y: card.y + card.height - 88, width: 114, height: 60 };
}

export function nextButton(id: TipId): Rect {
  const card = tipCard(id);
  return { x: card.x + 28, y: card.y + card.height - 88, width: 300, height: 60 };
}

export function tipButtonAt(at: Vec, id: TipId): 'skip' | 'next' | null {
  if (contains(skipButton(id), at)) return 'skip';
  return contains(nextButton(id), at) ? 'next' : null;
}
