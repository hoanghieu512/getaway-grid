import { HEAT_BY_CAMERA, HEAT_BY_PATROL, legalDecoyTargets, previewThreats, step } from '../engine/engine';
import { add, DELTA, DIRS, eq, key } from '../engine/geometry';
import { PICKS, type StopPick } from '../engine/run';
import type { Action, GameState, Patrol, Vec } from '../engine/types';
import { visionMap } from '../engine/vision';
import { lastSightings, type CrewDanger, type WayOut } from './copy';
import { toolInHand, toolReady, type Button, type Mode } from './input';

export const WIDTH = 1440;
export const HEIGHT = 900;
export const TILE = 88;
export const BOARD_X = 54;
export const BOARD_Y = 54;
export const PANEL_X = 904;
export const PANEL_WIDTH = 482;
export const BOARD_SIZE = 9 * TILE;
const MIDDLE_ROW = 4;
const END_HEIGHT = 332;
const END_MARGIN = 10;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ButtonRect<Id extends Button = Button> = Rect & { id: Id };

export const PANEL_BUTTONS: readonly ButtonRect<'smoke' | 'decoy' | 'wait'>[] = [
  { id: 'smoke', x: PANEL_X, y: 456, width: 152, height: 140 },
  { id: 'decoy', x: PANEL_X + 165, y: 456, width: 152, height: 140 },
  { id: 'wait', x: PANEL_X + 330, y: 456, width: 152, height: 140 },
];

export const LINK_BUTTONS: readonly ButtonRect<'retry' | 'new' | 'help'>[] = [
  { id: 'retry', x: PANEL_X, y: 824, width: 104, height: 44 },
  { id: 'new', x: PANEL_X + 112, y: 824, width: 134, height: 44 },
  { id: 'help', x: PANEL_X + 254, y: 824, width: 98, height: 44 },
];

export const ASK_PANEL: Rect = { x: BOARD_X + 86, y: BOARD_Y + 266, width: 620, height: 260 };

export const ASK_BUTTONS: readonly ButtonRect<'confirm' | 'cancel'>[] = [
  { id: 'confirm', x: ASK_PANEL.x + 62, y: ASK_PANEL.y + 158, width: 220, height: 68 },
  { id: 'cancel', x: ASK_PANEL.x + 298, y: ASK_PANEL.y + 158, width: 260, height: 68 },
];

export const contains = (r: Rect, at: Vec): boolean =>
  at.x >= r.x && at.x < r.x + r.width && at.y >= r.y && at.y < r.y + r.height;

export const HEAT_AREA: Rect = { x: PANEL_X - 12, y: 246, width: PANEL_WIDTH + 24, height: 198 };

export const SCANNER_AREA: Rect = { x: PANEL_X, y: 618, width: PANEL_WIDTH, height: 196 };

export const cellCorner = (v: Vec): Vec => ({ x: BOARD_X + v.x * TILE, y: BOARD_Y + v.y * TILE });

export const cellCenter = (v: Vec): Vec => add(cellCorner(v), { x: TILE / 2, y: TILE / 2 });

export const cellAt = (at: Vec): Vec => ({
  x: Math.floor((at.x - BOARD_X) / TILE),
  y: Math.floor((at.y - BOARD_Y) / TILE),
});

/** In the half of the board away from the crew, so that the place of a bust stays in sight. */
export function endPanel(crew: Vec): Rect {
  const top = crew.y > MIDDLE_ROW ? END_MARGIN : BOARD_SIZE - END_HEIGHT - END_MARGIN;
  return { x: BOARD_X + END_MARGIN, y: BOARD_Y + top, width: BOARD_SIZE - 2 * END_MARGIN, height: END_HEIGHT };
}

export function endButtons(crew: Vec): ButtonRect<'retry' | 'new'>[] {
  const panel = endPanel(crew);
  const middle = panel.x + panel.width / 2;
  const size = { y: panel.y + panel.height - 98, width: 220, height: 72 };
  return [
    { id: 'retry', x: middle - 232, ...size },
    { id: 'new', x: middle + 12, ...size },
  ];
}

export function pickButtons(crew: Vec): (ButtonRect<`pick-${StopPick}`> & { pick: StopPick })[] {
  const panel = endPanel(crew);
  return PICKS.map((pick, i) => ({
    id: `pick-${pick}`,
    pick,
    x: panel.x + 27 + i * 244,
    y: panel.y + 170,
    width: 230,
    height: 136,
  }));
}

export function stopButtonAt(at: Vec, state: GameState): Button | null {
  const shown: readonly ButtonRect[] = [...pickButtons(state.player), ...LINK_BUTTONS];
  return shown.find((b) => contains(b, at))?.id ?? null;
}

export function buttonAt(at: Vec, state: GameState): Button | null {
  const scanner: ButtonRect = { id: 'reasons', ...SCANNER_AREA };
  const shown = state.status === 'playing' ? [...PANEL_BUTTONS, scanner] : endButtons(state.player);
  return [...shown, ...LINK_BUTTONS].find((b) => contains(b, at))?.id ?? null;
}

export const askButtonAt = (at: Vec): Button | null => ASK_BUTTONS.find((b) => contains(b, at))?.id ?? null;

export function previewFor(state: GameState, mode: Mode): ReturnType<typeof previewThreats> {
  return previewThreats(state, toolInHand(mode) ?? { kind: 'wait' });
}

type Preview = ReturnType<typeof previewThreats>;

function watchers(state: GameState, preview: Preview): Map<string, string[]> {
  if (state.status !== 'playing') return new Map();
  const watched = visionMap(state.tiles, preview.patrols, preview.cameras, preview.smoke);
  // An exit the crew can escape through on its next move carries no sighting risk.
  for (const dir of DIRS) {
    if (step(state, { kind: 'move', dir }).status === 'escaped') watched.delete(key(add(state.player, DELTA[dir])));
  }
  return watched;
}

const allCells = (state: GameState): Vec[] => state.tiles.flatMap((row, y) => row.map((_, x): Vec => ({ x, y })));

export function dangerCells(state: GameState, preview: Preview): Vec[] {
  const watched = watchers(state, preview);
  return allCells(state).filter((cell) => watched.has(key(cell)));
}

const HEAVY_HEAT = 3;

export function heavyCells(state: GameState, preview: Preview): { cell: Vec; heat: number }[] {
  const watched = watchers(state, preview);
  const heatOf = (id: string) => (state.cameras.some((c) => c.id === id) ? HEAT_BY_CAMERA : HEAT_BY_PATROL);
  const deadly = deadlyCells(state, preview);
  return allCells(state)
    .map((cell) => ({ cell, heat: (watched.get(key(cell)) ?? []).reduce((sum, id) => sum + heatOf(id), 0) }))
    .filter(({ cell, heat }) => heat >= HEAVY_HEAT && !deadly.some((d) => eq(d, cell)));
}

export function stayingCops(state: GameState, preview: Preview): Patrol[] {
  if (state.status !== 'playing') return [];
  return state.patrols.filter((p) => preview.patrols.some((next) => next.id === p.id && eq(next.pos, p.pos)));
}

export const coveredExits = (state: GameState): Vec[] =>
  state.exits.filter((e) => !e.blocked && state.patrols.some((p) => eq(p.pos, e.pos))).map((e) => e.pos);

/** Cells that end the run on contact: where a patrol stands now or will stand after the previewed step. */
export function deadlyCells(state: GameState, preview: ReturnType<typeof previewThreats>): Vec[] {
  if (state.status !== 'playing') return [];
  const cells = [...state.patrols, ...preview.patrols].map((p) => p.pos);
  return cells.filter((cell, i) => cells.findIndex((other) => eq(other, cell)) === i);
}

export function crewDanger(state: GameState, preview: ReturnType<typeof previewThreats>): CrewDanger | null {
  if (state.status !== 'playing') return null;
  if (preview.patrols.some((p) => eq(p.pos, state.player))) return 'caught';
  return dangerCells(state, preview).some((cell) => eq(cell, state.player)) ? 'seen' : null;
}

export function wayOut(state: GameState, danger: CrewDanger | null): WayOut {
  const helps = (action: Action): boolean => {
    const after = step(state, action);
    if (after === state || after.status === 'busted') return false;
    return danger === 'caught' || after.heat === state.heat;
  };
  if (danger === null || DIRS.some((dir) => helps({ kind: 'move', dir }))) return 'move';
  if (helps({ kind: 'smoke' })) return 'smoke';
  return legalDecoyTargets(state).some((target) => helps({ kind: 'decoy', target })) ? 'decoy' : 'none';
}

export const isCopOnCrew = (state: GameState): boolean => state.patrols.some((p) => eq(p.pos, state.player));

export function isPackageCovered(state: GameState, mode: Mode, preview: ReturnType<typeof previewThreats>): boolean {
  const covers = [state.player, ...state.patrols.map((p) => p.pos), ...deadlyCells(state, preview)];
  covers.push(...activeDecoys(state));
  if (mode.kind === 'aim') covers.push(mode.cursor, ...legalDecoyTargets(state));
  return covers.some((cell) => eq(cell, state.loot));
}

export function bustCells(state: GameState): Vec[] {
  if (state.status !== 'busted') return [];
  const seenBy = lastSightings(state);
  const spotters = [...state.patrols, ...state.cameras].filter((t) => seenBy.includes(t.id));
  return [state.player, ...spotters.map((t) => t.pos)];
}

const SPREAD_PAIR: readonly Vec[] = [
  { x: -22, y: -14 },
  { x: 22, y: -14 },
];
const SPREAD_CROWD: readonly Vec[] = [
  { x: -21, y: -16 },
  { x: 21, y: -16 },
  { x: 0, y: 20 },
];
const SPREAD_BESIDE_CREW: readonly Vec[] = [
  { x: 28, y: -20 },
  { x: -28, y: -20 },
  { x: 28, y: 24 },
];

/** Patrols that share a cell are spread out, so that none hides another or the crew. */
export function patrolPlacements(patrols: readonly Patrol[], crew: Vec): { offset: Vec; scale: number }[] {
  return patrols.map((p, i) => {
    const sharing = patrols.filter((other) => eq(other.pos, p.pos)).length;
    const slot = patrols.slice(0, i).filter((other) => eq(other.pos, p.pos)).length;
    const onCrew = eq(p.pos, crew);
    if (sharing === 1 && !onCrew) return { offset: { x: 0, y: 0 }, scale: 1 };
    const spread = onCrew ? SPREAD_BESIDE_CREW : sharing === 2 ? SPREAD_PAIR : SPREAD_CROWD;
    return { offset: spread[slot % spread.length]!, scale: onCrew || sharing > 2 ? 0.62 : 0.6 };
  });
}

export function patrolSpot(state: GameState, id: string): Vec | null {
  const i = state.patrols.findIndex((p) => p.id === id);
  if (i < 0) return null;
  return add(cellCenter(state.patrols[i]!.pos), patrolPlacements(state.patrols, state.player)[i]!.offset);
}

export function errandOf(state: GameState, p: Patrol): 'lured' | 'searching' | null {
  if (p.detour.length === 0) return null;
  const order = state.events.findLast((e) => e.by === p.id && (e.kind === 'decoy_used' || e.kind === 'sweep'));
  return order?.kind === 'decoy_used' ? 'lured' : 'searching';
}

export function activeDecoys(state: GameState): Vec[] {
  const targets = state.patrols.flatMap((p) => {
    if (errandOf(state, p) !== 'lured') return [];
    const target = state.events.findLast((e) => e.kind === 'decoy_used' && e.by === p.id)?.at;
    return target && [p.pos, ...p.detour].some((c) => eq(c, target)) ? [target] : [];
  });
  return targets.filter((cell, i) => targets.findIndex((other) => eq(other, cell)) === i);
}

export function smokeTurns(state: GameState): { cell: Vec; turnsLeft: number }[] {
  const byCell = new Map<string, { cell: Vec; turnsLeft: number }>();
  for (const { cells, turnsLeft } of state.smoke) {
    for (const cell of cells) {
      const longest = Math.max(turnsLeft, byCell.get(key(cell))?.turnsLeft ?? 0);
      byCell.set(key(cell), { cell, turnsLeft: longest });
    }
  }
  return [...byCell.values()];
}

export function panelButtons(state: GameState, mode: Mode) {
  const labels = {
    smoke: `Smoke x${state.smokeCharges}`,
    decoy: `Decoy x${state.decoyCharges}`,
    wait: 'Wait',
  };
  return PANEL_BUTTONS.map((b) => ({
    ...b,
    label: labels[b.id],
    ready: b.id === 'wait' ? state.status === 'playing' && toolInHand(mode) === null : toolReady(state, b.id),
    active: toolInHand(mode)?.kind === b.id,
  }));
}

const POPUP_DRIFT = 16;

export function popupSpot(state: GameState, size: { width: number; height: number }): Vec {
  const crew = cellCenter(state.player);
  const besideX = TILE / 2 + size.width / 2 + 6;
  const half = size.width / 2;
  const keepIn = (x: number) => Math.max(BOARD_X + half, Math.min(BOARD_X + BOARD_SIZE - half, x));
  const spots: Vec[] = [
    { x: keepIn(crew.x), y: crew.y - 68 },
    { x: keepIn(crew.x), y: crew.y + 68 },
    { x: crew.x + besideX, y: crew.y },
    { x: crew.x - besideX, y: crew.y },
  ];
  const rectAt = (at: Vec): Rect => ({
    x: at.x - half,
    y: at.y - size.height / 2 - POPUP_DRIFT,
    width: size.width,
    height: size.height + POPUP_DRIFT,
  });
  const covers = (rect: Rect, cell: Vec) => {
    const corner = cellCorner(cell);
    return (
      rect.x < corner.x + TILE && rect.x + rect.width > corner.x && rect.y < corner.y + TILE && rect.y + rect.height > corner.y
    );
  };
  const cost = (at: Vec): number => {
    const rect = rectAt(at);
    const inside =
      rect.x >= BOARD_X &&
      rect.y >= BOARD_Y - POPUP_DRIFT &&
      rect.x + rect.width <= BOARD_X + BOARD_SIZE &&
      rect.y + rect.height <= BOARD_Y + BOARD_SIZE;
    const count = (cells: readonly Vec[]) => cells.filter((cell) => covers(rect, cell)).length;
    return (
      (inside ? 0 : 1000) +
      100 * count(state.exits.map((e) => e.pos)) +
      10 * count(state.patrols.map((p) => p.pos)) +
      count([...state.cameras.map((c) => c.pos), ...(state.hasLoot ? [] : [state.loot])])
    );
  };
  return spots.reduce((best, at) => (cost(at) < cost(best) ? at : best));
}

/** Heat added by the turn that led from one state to the other. */
export const heatGain = (before: GameState, after: GameState): number => after.heat - before.heat;

export function heatPips(state: GameState): { filled: boolean; dispatch: boolean }[] {
  return Array.from({ length: state.maxHeat }, (_, i) => ({
    filled: i < state.heat,
    dispatch: state.dispatchThresholds.includes(i + 1),
  }));
}
