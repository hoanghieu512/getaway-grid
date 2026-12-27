import { HEAT_BY_CAMERA, HEAT_BY_PATROL, SCORE, scoreOf } from '../engine/engine';
import { BACKUP_ID } from '../engine/patrols';
import { shortestPath } from '../engine/path';
import { blockNumber, blockResults, BLOCKS_PER_RUN, runScore, runStatus, type StopPick, type Run } from '../engine/run';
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
  heat: 'You moved into, or stayed in, a yellow box.',
};

function bustCause(state: GameState): string {
  const end = state.events.at(-1)!;
  if (end.cause !== 'heat') return bustLine(end);
  const names = lastSightings(state).map((id, i) => {
    if (!state.cameras.some((c) => c.id === id)) return copName(id);
    return i === 0 ? 'A camera' : 'a camera';
  });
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
  let heat = state.heatAtStart;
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
  urgent: boolean;
}

export type CrewDanger = 'caught' | 'seen';

const DANGER_LINE: Record<CrewDanger, string> = {
  caught: 'Move or get caught',
  seen: 'Move or be seen',
};

export type WayOut = 'move' | 'smoke' | 'decoy' | 'none';

const NO_SAFE_MOVE_LINE: Record<Exclude<WayOut, 'move'>, string> = {
  smoke: 'No safe move. Use smoke.',
  decoy: 'No safe move. Use a decoy.',
  none: 'No safe move left',
};

const TOOL_FAILS_LINE: Record<CrewDanger, string> = {
  caught: 'You still get caught',
  seen: 'You will still be seen',
};

export function smokeSignText(danger: CrewDanger | null): SignText {
  return {
    first: { left: danger ? TOOL_FAILS_LINE[danger] : 'Smoke hides these cells', right: '' },
    second: '1 drops it, Esc cancels',
    urgent: false,
  };
}

export function signText(
  state: GameState,
  responder: string | null,
  danger: CrewDanger | null,
  wayOut: WayOut = 'move',
): SignText {
  if (responder) {
    return {
      first: { left: danger ? TOOL_FAILS_LINE[danger] : `${copName(responder)} will go here`, right: '' },
      second: '2 throws it, Esc cancels',
      urgent: false,
    };
  }
  const warning = danger && (wayOut === 'move' ? DANGER_LINE[danger] : NO_SAFE_MOVE_LINE[wayOut]);
  const second = warning ?? `Exit: ${openExits(state)}`;
  const line = (left: string, right = ''): SignText => ({ first: { left, right }, second, urgent: danger !== null });
  if (state.hasLoot) return line('You have the package');
  if (state.exits.some((e) => e.pos.x === state.player.x && e.pos.y === state.player.y)) {
    return line('You need the package first');
  }
  const steps = shortestPath(state.tiles, state.player, state.loot)?.length ?? 0;
  return line('Package', `${steps} ${steps === 1 ? 'step' : 'steps'} away`);
}

export function dispatchNote(state: GameState): string {
  const thresholds = state.dispatchThresholds;
  if (thresholds.length === 0) return '';
  const levels = [thresholds.slice(0, -1).join(', '), thresholds.at(-1)].filter(Boolean).join(' and ');
  const canClose = state.exits.filter((e) => !e.blocked).length > 1;
  const closing = state.hasLoot ? 'close your nearest exit, if they can' : 'close an exit, search or call backup';
  const answer = canClose ? closing : 'search or call backup';
  return `At ${levels} police ${answer}.`;
}

export function blockedText(state: GameState, target: Vec): string {
  return state.exits.some((e) => e.blocked && e.pos.x === target.x && e.pos.y === target.y) ? 'Closed' : 'Blocked';
}

export function askText(ask: 'retry' | 'new'): { title: string; body: string; confirm: string } {
  return ask === 'retry'
    ? { title: 'Start the run over?', body: 'Press R or Enter to retry. Any other key keeps driving.', confirm: 'Retry' }
    : { title: 'Leave for a new run?', body: 'Press N or Enter to leave. Any other key keeps driving.', confirm: 'New run' };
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
  const gained = state.heat - state.heatAtStart;
  const sum = `${SCORE.base} - ${SCORE.perTurn * state.turn} for turns - ${SCORE.perHeat * gained} for heat`;
  const score = scoreOf(state);
  const floored = score > SCORE.base - SCORE.perTurn * state.turn - SCORE.perHeat * gained;
  return {
    escaped: true,
    title: gained === 0 ? 'CLEAN GETAWAY' : 'GOT AWAY',
    cause: `Score ${score}`,
    score: floored ? `${SCORE.floor} is the lowest score` : sum,
  };
}

export const placeText = (run: Run): string => `Block ${blockNumber(run)} of ${BLOCKS_PER_RUN}`;

export interface StopText {
  title: string;
  score: string;
  prompt: string;
  picks: Record<StopPick, { label: string; change: string }>;
}

export function stopText(run: Run): StopText {
  const { game } = run;
  const block = endText(game)!;
  return {
    title: `BLOCK ${blockNumber(run)} CLEARED`,
    score: `${block.cause}: ${block.score}`,
    prompt: `Pick one for block ${blockNumber(run) + 1}`,
    picks: {
      cool: { label: 'Lay low', change: game.heat > 0 ? `Heat ${game.heat} to ${game.heat - 1}` : 'No heat to lose' },
      smoke: { label: 'One more smoke', change: `x${game.smokeCharges} to x${game.smokeCharges + 1}` },
      decoy: { label: 'One more decoy', change: `x${game.decoyCharges} to x${game.decoyCharges + 1}` },
    },
  };
}

export interface RunEndText {
  escaped: boolean;
  title: string;
  cause: string;
  detail: string;
  scores: { label: string; score: string }[];
  newBest: boolean;
}

export function runEndText(run: Run, previousBest = 0): RunEndText | null {
  const status = runStatus(run);
  if (status !== 'won' && status !== 'lost') return null;
  const results = blockResults(run);
  const scores = Array.from({ length: BLOCKS_PER_RUN }, (_, i) => ({
    label: `Block ${i + 1}`,
    score: String(results[i]?.score ?? '-'),
  }));
  const total = runScore(run);
  const newBest = total > previousBest;
  scores.push({ label: 'Total', score: String(total) });
  scores.push({ label: newBest ? 'New best' : 'Best', score: String(Math.max(total, previousBest) || '-') });
  if (status === 'lost') {
    const { title, cause, score } = endText(run.game)!;
    return { escaped: false, title, cause, detail: score, scores, newBest };
  }
  const turns = results.reduce((sum, b) => sum + b.turns, 0);
  const heat = results.reduce((sum, b) => sum + b.heatGained, 0);
  return {
    escaped: true,
    title: heat === 0 ? 'CLEAN GETAWAY' : 'YOU GOT AWAY',
    cause: `All ${BLOCKS_PER_RUN} blocks cleared`,
    detail: `${turns} turns, ${heat} heat picked up`,
    scores,
    newBest,
  };
}
