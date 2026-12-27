import { HEAT_BY_CAMERA, HEAT_BY_PATROL, SCORE, scoreOf } from '../engine/engine';
import { BACKUP_ID } from '../engine/patrols';
import { shortestPath } from '../engine/path';
import { blockNumber, blockResults, BLOCKS_PER_RUN, runScore, runStatus, type StopPick, type Run } from '../engine/run';
import type { BustCause, Decision, GameEvent, GameState, ResponseKind, Vec } from '../engine/types';
import { INK } from './theme';


export const copName = (id: string): string => (id === BACKUP_ID ? 'Cop B' : id.replace('Unit', 'Cop'));

export const copPlate = (id: string): string => (id === BACKUP_ID ? 'B' : id.replace('Unit ', ''));

const EXIT_SIDES = ['top', 'left', 'right', 'bottom'] as const;

export function exitSide(state: GameState, at: Vec): (typeof EXIT_SIDES)[number] {
  if (at.y === 0) return 'top';
  if (at.y === state.height - 1) return 'bottom';
  return at.x === 0 ? 'left' : 'right';
}

const joinList = (words: readonly string[], last: 'and' | 'or'): string =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}`;

export const openExits = (state: GameState): string =>
  joinList(
    EXIT_SIDES.filter((side) => state.exits.some((e) => !e.blocked && exitSide(state, e.pos) === side)),
    'or',
  );

export function lastSightings(state: GameState): string[] {
  const end = state.events.at(-1);
  if (end?.cause !== 'heat') return [];
  return state.events
    .filter((e) => e.turn === end.turn && (e.kind === 'camera_spotted' || e.kind === 'patrol_spotted'))
    .map((e) => e.by ?? '');
}

const BUST_ADVICE: Record<BustCause, string> = {
  ran_into: 'Never drive into a cop, even one about to leave.',
  stepped_into: 'A red sign shows where a cop goes next. Stay off it.',
  caught: 'A red sign on your cell means: move now.',
  heat: 'You ended your turn in a yellow box.',
};

function bustCause(state: GameState): string {
  const end = state.events.at(-1)!;
  if (end.cause !== 'heat') return bustLine(end);
  const seenBy = lastSightings(state);
  const isCamera = (id: string) => state.cameras.some((c) => c.id === id);
  const cameras = seenBy.filter(isCamera).length;
  const names = seenBy.filter((id) => !isCamera(id)).map(copName);
  if (cameras > 0) names.push(cameras === 1 ? 'a camera' : cameras === 2 ? 'two cameras' : `${cameras} cameras`);
  const who = joinList(names, 'and');
  return `${who.charAt(0).toUpperCase()}${who.slice(1)} saw you: heat ${state.maxHeat} of ${state.maxHeat}.`;
}

function bustLine(e: GameEvent): string {
  const cop = copName(e.by ?? '');
  switch (e.cause) {
    case 'ran_into':
      return `You drove into ${cop}.`;
    case 'stepped_into':
      return `You drove into ${cop}'s path.`;
    case 'caught':
      return `${cop} caught you.`;
    default:
      return 'Heat is full. Every cop closed in.';
  }
}

export interface ScannerLine {
  turn: number;
  text: string;
  color: string;
}

export const scannerRow = ({ turn, text, color }: ScannerLine): string =>
  `${String(turn).padStart(2, '0')}  ${color === INK.alert ? '! ' : ''}${text}`;

export function scannerLines(state: GameState): ScannerLine[] {
  let heat = state.heatAtStart;
  const seen = (who: string, gain: number) => {
    const total = heat + gain;
    heat = Math.min(state.maxHeat, total);
    const change = total > state.maxHeat ? `heat ${heat}/${state.maxHeat}` : `+${gain} heat (${heat}/${state.maxHeat})`;
    return `${who} saw you: ${change}.`;
  };
  return state.events.map((e) => {
    const line = (text: string, color: string = INK.amber) => ({ turn: e.turn, text, color });
    const cop = copName(e.by ?? '');
    switch (e.kind) {
      case 'start':
        return line(`You entered ${state.block}.`);
      case 'loot_taken':
        return line('You got the package.', INK.good);
      case 'camera_spotted':
        return line(seen('A camera', HEAT_BY_CAMERA), INK.alert);
      case 'patrol_spotted':
        return line(seen(cop, HEAT_BY_PATROL), INK.alert);
      case 'roadblock':
        return line(`Police closed the ${exitSide(state, e.at!)} exit.`, INK.alert);
      case 'sweep':
        return line(`${cop} started searching for you.`);
      case 'backup':
        return line(`${cop} joined the chase.`);
      case 'smoke_used':
        return line('You dropped smoke.');
      case 'decoy_used':
        return line(`Your decoy lured ${cop}.`);
      case 'escaped':
        return line(`You got out through the ${exitSide(state, e.at!)} exit.`, INK.good);
      case 'busted':
        return line(bustLine(e), INK.alert);
    }
  });
}

export const NO_REASONS_YET = 'The police have not answered yet.';
export const REASONS_HINT = 'X: why?';

const ANSWER_LABEL: Record<ResponseKind, string> = {
  roadblock: 'Close an exit',
  sweep: 'Search',
  backup: 'Call backup',
};

const CLOSE_EXIT_RANGE = 8;
const REASON_LINES = 2;

export interface ReasonsText {
  title: string;
  rows: string[];
  marks: { heading: string; cells: { text: string; chosen: boolean }[] }[];
  lines: string[];
}

function whyChosen(state: GameState, d: Decision): string {
  const facts = d.options.find((o) => o.kind === d.chosen)?.facts;
  const distance = facts?.distance ?? 0;
  switch (d.chosen) {
    case 'roadblock': {
      if (d.hasLoot) return 'package gone, so guard the exits';
      const exit = `the ${exitSide(state, facts!.at!)} exit`;
      if (distance >= CLOSE_EXIT_RANGE) return `${exit} was still open`;
      return `${exit} was ${distance} ${distance === 1 ? 'cell' : 'cells'} away`;
    }
    case 'sweep':
      return `${copName(facts!.by!)} was ${distance} ${distance === 1 ? 'step' : 'steps'} from you`;
    case 'backup':
      return `heat is ${d.heat}, so send more cops`;
    case null:
      return 'they had no answer left';
  }
}

export function reasonsText(state: GameState): ReasonsText | null {
  const last = state.decisions.at(-1);
  if (!last) return null;
  const decisions = state.decisions.filter((d) => d.turn === last.turn);
  return {
    title: decisions.length > 2 ? 'WHY THEY DID IT' : 'WHY THE POLICE DID THAT',
    rows: last.options.map((o) => ANSWER_LABEL[o.kind]),
    marks: decisions.map((d) => ({
      heading: `HEAT ${d.mark}`,
      cells: d.options.map((o) => ({ text: String(o.score ?? '-'), chosen: o.kind === d.chosen })),
    })),
    lines: decisions.slice(-REASON_LINES).map((d) => `Heat ${d.mark}: ${whyChosen(state, d)}`),
  };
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
    first: { left: danger ? TOOL_FAILS_LINE[danger] : 'Smoke will hide these', right: '' },
    second: 'Click or 1 drops it, Esc cancels',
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
      second: 'Click or 2 throws it, Esc cancels',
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
  if (state.status !== 'playing') return '';
  const ahead = state.dispatchThresholds.filter((t) => t > state.heat);
  if (ahead.length === 0) return state.heat === state.maxHeat - 1 ? 'The next sighting ends the run.' : '';
  const canClose = state.exits.filter((e) => !e.blocked).length > 1;
  const closing = state.hasLoot ? 'close your nearest exit if they can' : 'close an exit, search or call backup';
  const answer = canClose ? closing : 'search or call backup';
  return `Heat ${ahead.join(', ')}: police ${answer}.`;
}

export function blockedText(state: GameState, target: Vec): string {
  return state.exits.some((e) => e.blocked && e.pos.x === target.x && e.pos.y === target.y) ? 'Closed' : 'Blocked';
}

export interface AskText {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
}

export function askText(ask: 'retry' | 'new', betweenBlocks: boolean): AskText {
  const back = betweenBlocks ? 'Esc goes back.' : 'Esc keeps driving.';
  const cancel = betweenBlocks ? 'Go back' : 'Keep driving';
  return ask === 'retry'
    ? { title: 'Restart from Block 1?', body: `Press R or Enter to restart. ${back}`, confirm: 'Restart', cancel }
    : { title: 'Start a new run?', body: `Press N or Enter to start. ${back}`, confirm: 'New run', cancel };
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
  const sum = `${SCORE.base}, turns -${SCORE.perTurn * state.turn}, ${gained > 0 ? `heat -${SCORE.perHeat * gained}` : 'no heat'}`;
  const score = scoreOf(state);
  const floored = score > SCORE.base - SCORE.perTurn * state.turn - SCORE.perHeat * gained;
  return {
    escaped: true,
    title: gained === 0 ? 'CLEAN GETAWAY' : 'GOT AWAY',
    cause: `Score ${score}`,
    score: floored ? `${SCORE.floor} is the minimum` : sum,
  };
}

export const placeText = (run: Run): string => `Block ${blockNumber(run)} of ${BLOCKS_PER_RUN}`;

export function outcomeSignText(run: Run): SignText | null {
  const line = (left: string, second: string): SignText => ({ first: { left, right: '' }, second, urgent: false });
  switch (runStatus(run)) {
    case 'playing':
      return null;
    case 'between':
      return line(`Block ${blockNumber(run)} cleared`, 'Pick one to go on');
    case 'won':
      return line('You got away', 'R restarts, N starts a new run');
    case 'lost':
      return line('Busted', 'R restarts, N starts a new run');
  }
}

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
    prompt: `Pick one for Block ${blockNumber(run) + 1}`,
    picks: {
      cool: { label: 'Lay low', change: game.heat > 0 ? `Heat ${game.heat} to ${game.heat - 1}` : 'No heat to lose' },
      smoke: { label: '+1 smoke', change: `x${game.smokeCharges} to x${game.smokeCharges + 1}` },
      decoy: { label: '+1 decoy', change: `x${game.decoyCharges} to x${game.decoyCharges + 1}` },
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
    detail: `${turns} turns, ${heat > 0 ? `${heat} heat added` : 'no heat'}`,
    scores,
    newBest,
  };
}
