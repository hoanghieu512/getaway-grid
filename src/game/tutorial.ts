import type { Dir, GameState, Vec } from '../engine/types';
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
  return id === 'goal' ? 'Got it. Make a move' : 'Got it';
}

export const markSeen = (coach: Coach, id: TipId): Coach => ({ ...coach, seen: [...coach.seen, id] });

export function previousCoach(state: GameState, coach: Coach, current: TipId): Coach | null {
  const back = { ...coach, seen: coach.seen.slice(0, -1) };
  const tip = coach.seen.length > 0 ? dueTip(state, back) : null;
  return tip && tip !== current ? back : null;
}

export function steer(state: GameState, coach: Coach, tip: TipId, dir: Dir, clicked = false): 'drive' | 'back' | 'next' | 'stay' {
  if (tip === 'goal' && !coach.tour) return 'drive';
  if (clicked || dir !== 'W') return 'next';
  return previousCoach(state, coach, tip) ? 'back' : 'stay';
}

export function tipCount(state: GameState, coach: Coach, id: TipId): string {
  const shown = coach.tour ? TIPS.filter((tip) => isDue(lessonState(state), tip, true)) : TIPS;
  return `${shown.indexOf(id) + 1} of ${shown.length}`;
}

export const skipLabel = (coach: Coach): string => (coach.tour ? 'Close' : 'Skip tips');

export const isCoachDone = (coach: Coach): boolean => TIPS.every((id) => coach.seen.includes(id));

export function tipText(state: GameState, id: TipId): { title: string; body: string } {
  switch (id) {
    case 'goal':
      return {
        title: 'Get the package',
        body: 'The orange car is you. Drive to the package first.\n\nUse arrow keys, WASD, or click a cell next to you. Space waits a turn.',
      };
    case 'cops':
      return {
        title: 'Cops move every turn',
        body: 'A red sign shows where a cop goes next. Drive there and you lose.\n\nNever drive into a cop, even one about to leave.',
      };
    case 'watched':
      return {
        title: 'Yellow boxes are watched',
        body: 'They show where cops and cameras will look next. End your turn in one and you are seen.\n\nA camera adds 1 heat. A cop adds 2.\n\nOn a camera, the yellow arrow is its next look. The white one comes after.',
      };
    case 'heat': {
      const canClose = state.exits.filter((e) => !e.blocked).length > 1;
      const answers = [
        dispatchNote({ ...state, heat: 0, hasLoot: false }),
        ...(canClose ? ['Once you have the package, they close your nearest exit if they can.'] : []),
        'Each mark you pass brings one answer.',
      ].join(' ');
      return {
        title: `Heat ${state.maxHeat} ends the run`,
        body: `Each sighting adds heat, and heat follows you to the next block.\n\n${answers}`,
      };
    }
    case 'tools':
      return {
        title: 'In trouble?',
        body: 'Smoke hides your cell and the ones beside it for 3 turns, counting this one. It stays put, and cops can still drive through it.\n\nThrow a decoy up to 4 cells away. It lures the cop nearest to it, but that cop can still see you.\n\nEach one costs a turn. Unused tools carry over to the next block.',
      };
    case 'exits':
      return {
        title: 'Get out',
        body: 'With the package, reach any green exit to clear the block.\n\nA run is three blocks. Fewer turns and less new heat score more.',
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

const CARD_HEIGHT: Record<TipId, number> = { goal: 380, cops: 380, watched: 530, heat: 500, tools: 580, exits: 440 };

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

export function backButton(id: TipId): Rect {
  const card = tipCard(id);
  return { x: card.x + card.width - 118, y: card.y + 20, width: 94, height: 44 };
}

export function tipButtonAt(at: Vec, id: TipId, canGoBack: boolean): 'skip' | 'next' | 'back' | null {
  if (canGoBack && contains(backButton(id), at)) return 'back';
  if (contains(skipButton(id), at)) return 'skip';
  return contains(nextButton(id), at) ? 'next' : null;
}
