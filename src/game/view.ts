import { decoyResponder, previewThreats, scoreOf, step } from '../engine/engine';
import { add, DELTA, DIRS, eq, key } from '../engine/geometry';
import type { GameState, Patrol, Vec } from '../engine/types';
import { visionMap } from '../engine/vision';
import { toolReady, type Mode, type Tool } from './input';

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

export const TOOL_BUTTONS: readonly { tool: Tool; x: number; y: number; width: number; height: number }[] = [
  { tool: 'smoke', x: PANEL_X, y: 184, width: 162, height: 40 },
  { tool: 'decoy', x: PANEL_X + 174, y: 184, width: 162, height: 40 },
];

export const cellCorner = (v: Vec): Vec => ({ x: BOARD_X + v.x * TILE, y: BOARD_Y + v.y * TILE });

export const cellCenter = (v: Vec): Vec => add(cellCorner(v), { x: TILE / 2, y: TILE / 2 });

export const cellAt = (at: Vec): Vec => ({
  x: Math.floor((at.x - BOARD_X) / TILE),
  y: Math.floor((at.y - BOARD_Y) / TILE),
});

export function toolAt(at: Vec): Tool | null {
  const hit = TOOL_BUTTONS.find((b) => at.x >= b.x && at.x < b.x + b.width && at.y >= b.y && at.y < b.y + b.height);
  return hit?.tool ?? null;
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

export function toolButtons(state: GameState, mode: Mode) {
  return TOOL_BUTTONS.map((b) => ({
    ...b,
    label: b.tool === 'smoke' ? `1 Smoke x${state.smokeCharges}` : `2 Decoy x${state.decoyCharges}`,
    ready: toolReady(state, b.tool),
    active: mode.kind === 'aim' && b.tool === 'decoy',
  }));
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
