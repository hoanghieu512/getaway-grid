import { decoyResponder, previewThreats, scoreOf, step } from '../engine/engine';
import { add, DELTA, DIRS, eq, key } from '../engine/geometry';
import type { GameState, Patrol, Vec } from '../engine/types';
import { visionMap } from '../engine/vision';
import { toolReady, type Button, type Mode } from './input';

export const TILE = 60;
export const BOARD_X = 24;
export const BOARD_Y = 72;
export const PANEL_X = 600;
export const PATROL_RADIUS = 17;
export const RING_RADIUS = 14;
// Clear of the detour outline, which every holding patrol wears.
const OUTER_RING_RADIUS = 25;
const RING_GAP = 5;
const LOG_ENTRIES = 9;
const BOARD_SIZE = 9 * TILE;
const MIDDLE_ROW = 4;
const END_HEIGHT = 228;
const END_MARGIN = 6;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ButtonRect<Id extends Button = Button> = Rect & { id: Id };

export const PANEL_BUTTONS: readonly ButtonRect<'smoke' | 'decoy' | 'wait'>[] = [
  { id: 'smoke', x: PANEL_X, y: 218, width: 112, height: 44 },
  { id: 'decoy', x: PANEL_X + 118, y: 218, width: 112, height: 44 },
  { id: 'wait', x: PANEL_X + 236, y: 218, width: 112, height: 44 },
];

export const cellCorner = (v: Vec): Vec => ({ x: BOARD_X + v.x * TILE, y: BOARD_Y + v.y * TILE });

export const cellCenter = (v: Vec): Vec => add(cellCorner(v), { x: TILE / 2, y: TILE / 2 });

export const cellAt = (at: Vec): Vec => ({
  x: Math.floor((at.x - BOARD_X) / TILE),
  y: Math.floor((at.y - BOARD_Y) / TILE),
});

/** In the half of the board away from the crew, so that the place of a bust stays in sight. */
export function endPanel(crew: Vec): Rect {
  const top = crew.y > MIDDLE_ROW ? END_MARGIN : BOARD_SIZE - END_HEIGHT - END_MARGIN;
  return { x: BOARD_X, y: BOARD_Y + top, width: BOARD_SIZE, height: END_HEIGHT };
}

export function endButtons(crew: Vec): ButtonRect<'retry' | 'new'>[] {
  const panel = endPanel(crew);
  const middle = panel.x + panel.width / 2;
  const size = { y: panel.y + panel.height - 56, width: 160, height: 44 };
  return [
    { id: 'retry', x: middle - 172, ...size },
    { id: 'new', x: middle + 12, ...size },
  ];
}

export function buttonAt(at: Vec, state: GameState): Button | null {
  const shown: readonly ButtonRect[] = state.status === 'playing' ? PANEL_BUTTONS : endButtons(state.player);
  const hit = shown.find((b) => at.x >= b.x && at.x < b.x + b.width && at.y >= b.y && at.y < b.y + b.height);
  return hit?.id ?? null;
}

export function previewFor(state: GameState, mode: Mode): ReturnType<typeof previewThreats> {
  return previewThreats(state, mode.kind === 'aim' ? { kind: 'decoy', target: mode.cursor } : { kind: 'wait' });
}

export function dangerCells(state: GameState, preview: ReturnType<typeof previewThreats>): Vec[] {
  if (state.status !== 'playing') return [];
  const watched = visionMap(state.tiles, preview.patrols, preview.cameras, preview.smoke);
  // An exit the crew can escape through on its next move carries no sighting risk.
  for (const dir of DIRS) {
    if (step(state, { kind: 'move', dir }).status === 'escaped') watched.delete(key(add(state.player, DELTA[dir])));
  }
  return state.tiles
    .flatMap((row, y) => row.map((_, x): Vec => ({ x, y })))
    .filter((cell) => watched.has(key(cell)));
}

/** Cells that end the run on contact: where a patrol stands now or will stand after the previewed step. */
export function deadlyCells(state: GameState, preview: ReturnType<typeof previewThreats>): Vec[] {
  if (state.status !== 'playing') return [];
  const cells = [...state.patrols, ...preview.patrols].map((p) => p.pos);
  return cells.filter((cell, i) => cells.findIndex((other) => eq(other, cell)) === i);
}

const SPREAD_PAIR: readonly Vec[] = [
  { x: -10, y: -9 },
  { x: 10, y: 9 },
];
const SPREAD_CROWD: readonly Vec[] = [
  { x: -12, y: -11 },
  { x: 12, y: -11 },
  { x: 0, y: 12 },
];
const SPREAD_BESIDE_CREW: readonly Vec[] = [
  { x: 14, y: -14 },
  { x: -14, y: -14 },
  { x: 14, y: 14 },
];

/** Patrols that share a cell are spread out, so that none hides another or the crew. */
export function patrolPlacements(patrols: readonly Patrol[], crew: Vec): { offset: Vec; radius: number }[] {
  return patrols.map((p, i) => {
    const sharing = patrols.filter((other) => eq(other.pos, p.pos)).length;
    const slot = patrols.slice(0, i).filter((other) => eq(other.pos, p.pos)).length;
    const onCrew = eq(p.pos, crew);
    if (sharing === 1 && !onCrew) return { offset: { x: 0, y: 0 }, radius: PATROL_RADIUS };
    const spread = onCrew ? SPREAD_BESIDE_CREW : sharing === 2 ? SPREAD_PAIR : SPREAD_CROWD;
    return { offset: spread[slot % spread.length]!, radius: onCrew || sharing > 2 ? 11 : 13 };
  });
}

/** A ring must not disappear into a body on its cell or into another ring there. */
export function ringRadii(patrols: readonly Patrol[], next: readonly Patrol[]): number[] {
  return next.map((n, i) => {
    const base = patrols.some((p) => eq(p.pos, n.pos)) ? OUTER_RING_RADIUS : RING_RADIUS;
    return base + RING_GAP * next.slice(0, i).filter((other) => eq(other.pos, n.pos)).length;
  });
}

export function panelButtons(state: GameState, mode: Mode) {
  const labels = {
    smoke: `1 Smoke x${state.smokeCharges}`,
    decoy: `2 Decoy x${state.decoyCharges}`,
    wait: 'Space Wait',
  };
  return PANEL_BUTTONS.map((b) => ({
    ...b,
    label: labels[b.id],
    ready: b.id === 'wait' ? state.status === 'playing' : toolReady(state, b.id),
    active: mode.kind === 'aim' && b.id === 'decoy',
  }));
}

/** Heat added by the turn that led from one state to the other. */
export const heatGain = (before: GameState, after: GameState): number => after.heat - before.heat;

export function heatPips(state: GameState): { filled: boolean; dispatch: boolean }[] {
  return Array.from({ length: state.maxHeat }, (_, i) => ({
    filled: i < state.heat,
    dispatch: state.dispatchThresholds.includes(i + 1),
  }));
}

export function dispatchNote(thresholds: readonly number[]): string {
  if (thresholds.length === 0) return '';
  const levels = [thresholds.slice(0, -1).join(', '), thresholds.at(-1)].filter(Boolean).join(' and ');
  return `At ${levels} police react: close an exit, search for you, or call backup.`;
}

export function aimHint(state: GameState, mode: Mode): string {
  if (mode.kind !== 'aim') return '';
  return `${decoyResponder(state, mode.cursor)} will check it\nEnter/Space/click throws, Esc/2 cancels`;
}

export function logLines(state: GameState): string[] {
  return state.events.slice(-LOG_ENTRIES).map((e) => `[${String(e.turn).padStart(2, '0')}] ${e.text}`);
}

export function fitLog(lines: readonly string[], fits: (text: string) => boolean): string {
  let first = 0;
  while (first < lines.length - 1 && !fits(lines.slice(first).join('\n'))) first++;
  return lines.slice(first).join('\n');
}

export function endSummary(state: GameState): { escaped: boolean; title: string; cause: string; stats: string } | null {
  if (state.status === 'playing') return null;
  const escaped = state.status === 'escaped';
  return {
    escaped,
    title: escaped ? 'GOT AWAY' : 'BUSTED',
    cause: escaped ? '' : (state.events.at(-1)?.text ?? ''),
    stats: `Score ${scoreOf(state)}   Turns ${state.turn}   Heat ${state.heat}\nR retry this seed   N new seed`,
  };
}
