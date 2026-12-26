import { HEAT_BY_CAMERA, HEAT_BY_PATROL, SCORE, scoreOf } from '../engine/engine';
import { BACKUP_ID } from '../engine/patrols';
import { shortestPath } from '../engine/path';
import type { BustCause, GameEvent, GameState, Vec } from '../engine/types';
import { INK } from './theme';


export const copName = (id: string): string => (id === BACKUP_ID ? 'Backup cop' : id.replace('Unit', 'Cop'));

export const copPlate = (id: string): string => (id === BACKUP_ID ? 'B' : id.replace('Unit ', ''));

export function exitSide(state: GameState, at: Vec): string {
  if (at.y === 0) return 'top';
  if (at.y === state.height - 1) return 'bottom';
  return at.x === 0 ? 'left' : 'right';
}

const orList = (words: readonly string[]): string =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;

export const openExits = (state: GameState): string =>
  orList(state.exits.filter((e) => !e.blocked).map((e) => exitSide(state, e.pos)));

export function lastSightings(state: GameState): string[] {
  const end = state.events.at(-1);
  if (end?.cause !== 'heat') return [];
  return state.events
    .filter((e) => e.turn === end.turn && (e.kind === 'camera_spotted' || e.kind === 'patrol_spotted'))
    .map((e) => e.by ?? '');
}

const BUST_ADVICE: Record<BustCause, string> = {
  ran_into: "Never drive onto a cop's cell.",
  stepped_into: 'A red sign shows where a cop goes next. Stay off it.',
  caught: 'The red sign was on your cell. Move off it in time.',
  heat: 'Every turn you end on a yellow box adds heat.',
};

function bustCause(state: GameState): string {
  const end = state.events.at(-1)!;
  if (end.cause !== 'heat') return bustLine(end);
  const names = lastSightings(state).map((id) => (state.cameras.some((c) => c.id === id) ? 'A camera' : copName(id)));
  return `${names.join(' and ')} saw you: heat ${state.maxHeat} of ${state.maxHeat}.`;
}

function bustLine(e: GameEvent): string {
  const cop = copName(e.by ?? '');
  switch (e.cause) {
    case 'ran_into':
      return `You drove into ${cop}.`;
    case 'stepped_into':
      return `You drove into ${cop}'s next step.`;
    case 'caught':
      return `${cop} caught you.`;
    default:
      return 'Heat maxed out. Every cop closes in.';
  }
}

export interface ScannerLine {
  turn: number;
  text: string;
  color: string;
}

export function scannerLines(state: GameState): ScannerLine[] {
  let heat = 0;
  const seen = (who: string, gain: number) => {
    heat = Math.min(state.maxHeat, heat + gain);
    return `${who} saw you: +${gain} heat (${heat}/${state.maxHeat})`;
  };
  return state.events.map((e) => {
    const line = (text: string, color: string = INK.amber) => ({ turn: e.turn, text, color });
    const cop = copName(e.by ?? '');
    switch (e.kind) {
      case 'start':
        return line(`You enter ${state.block}.`);
      case 'loot_taken':
        return line('You got the package.', INK.good);
      case 'camera_spotted':
        return line(seen('Camera', HEAT_BY_CAMERA), INK.alert);
      case 'patrol_spotted':
        return line(seen(cop, HEAT_BY_PATROL), INK.alert);
      case 'roadblock':
        return line(`Police closed the ${exitSide(state, e.at!)} exit.`, INK.alert);
      case 'sweep':
        return line(`${cop} is searching for you.`);
      case 'backup':
        return line('A backup cop joins the chase.');
      case 'smoke_used':
        return line('You dropped smoke.');
      case 'decoy_used':
        return line(`Your decoy draws ${cop}.`);
      case 'escaped':
        return line(`You got out through the ${exitSide(state, e.at!)} exit.`, INK.good);
      case 'busted':
        return line(bustLine(e), INK.alert);
    }
  });
}

export interface SignText {
  first: { left: string; right: string };
  second: string;
}

export function signText(state: GameState, responder: string | null): SignText {
  if (responder) {
    return { first: { left: `${copName(responder)} will go here`, right: '' }, second: 'Enter throws, Esc cancels' };
  }
  const exits = `Exit: ${openExits(state)}`;
  if (state.hasLoot) return { first: { left: 'You have the package', right: '' }, second: exits };
  if (state.exits.some((e) => e.pos.x === state.player.x && e.pos.y === state.player.y)) {
    return { first: { left: 'You need the package first', right: '' }, second: exits };
  }
  const steps = shortestPath(state.tiles, state.player, state.loot)?.length ?? 0;
  return { first: { left: 'Package', right: `${steps} ${steps === 1 ? 'step' : 'steps'}` }, second: exits };
}

export function dispatchNote(thresholds: readonly number[]): string {
  if (thresholds.length === 0) return '';
  const levels = [thresholds.slice(0, -1).join(', '), thresholds.at(-1)].filter(Boolean).join(' and ');
  return `At ${levels} police close an exit, search or call backup.`;
}

export interface EndText {
  escaped: boolean;
  title: string;
  cause: string;
  score: string;
}

export function endText(state: GameState): EndText | null {
  if (state.status === 'playing') return null;
  if (state.status === 'busted') {
    const advice = BUST_ADVICE[state.events.at(-1)!.cause ?? 'heat'];
    return { escaped: false, title: 'BUSTED', cause: bustCause(state), score: advice };
  }
  const sum = `${SCORE.base} - ${SCORE.perTurn * state.turn} for turns - ${SCORE.perHeat * state.heat} for heat`;
  const score = scoreOf(state);
  const floored = score > SCORE.base - SCORE.perTurn * state.turn - SCORE.perHeat * state.heat;
  return {
    escaped: true,
    title: state.heat === 0 ? 'CLEAN GETAWAY' : 'GOT AWAY',
    cause: `Score ${score}`,
    score: floored ? `${SCORE.floor} is the lowest score` : sum,
  };
}
