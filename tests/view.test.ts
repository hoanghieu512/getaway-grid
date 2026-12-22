import { describe, expect, it } from 'vitest';
import { createGame, decoyResponder, legalDecoyTargets, previewThreats, step } from '../src/engine/engine';
import { key } from '../src/engine/geometry';
import { visionMap } from '../src/engine/vision';
import type { Mode } from '../src/game/input';
import {
  aimHint,
  cellAt,
  cellCenter,
  cellCorner,
  dangerCells,
  endSummary,
  fitLog,
  logLines,
  PATROL_RADIUS,
  patrolPlacements,
  previewFor,
  RING_RADIUS,
  ringRadii,
  TILE,
  TOOL_BUTTONS,
  toolAt,
  toolButtons,
} from '../src/game/view';
import { at, cameraAt, patrolOn, quiet, wait } from './helpers';

const play: Mode = { kind: 'play' };
const keys = (cells: { x: number; y: number }[]) => cells.map(key).sort();

describe('layout', () => {
  it('maps a point back to its cell, up to the cell edges', () => {
    const v = at(3, 5);
    const corner = cellCorner(v);
    expect(cellAt(cellCenter(v))).toEqual(v);
    expect(cellAt(corner)).toEqual(v);
    expect(cellAt(at(corner.x + TILE - 0.5, corner.y + TILE - 0.5))).toEqual(v);
    expect(cellAt(at(corner.x - 0.5, corner.y))).toEqual(at(2, 5));
  });

  it('hits each tool button inside its own rectangle only', () => {
    for (const b of TOOL_BUTTONS) {
      expect(toolAt(at(b.x + b.width / 2, b.y + b.height / 2))).toBe(b.tool);
      expect(toolAt(at(b.x + b.width / 2, b.y - 1))).toBeNull();
      expect(toolAt(at(b.x + b.width / 2, b.y + b.height))).toBeNull();
      expect(b.x).toBeGreaterThanOrEqual(600);
      expect(b.x + b.width).toBeLessThanOrEqual(960);
    }
    const [smoke, decoy] = TOOL_BUTTONS;
    expect(smoke!.x + smoke!.width).toBeLessThan(decoy!.x);
  });
});

describe('dangerCells', () => {
  it('lists what the threats watch after a wait', () => {
    const state = createGame(1);
    const next = previewThreats(state);
    const watched = visionMap(state.tiles, next.patrols, next.cameras, next.smoke);
    expect(keys(dangerCells(state, previewFor(state, play)))).toEqual([...watched.keys()].sort());
  });

  it('follows the decoy at the aim cursor', () => {
    const state = createGame(1);
    for (const cursor of legalDecoyTargets(state)) {
      const mode: Mode = { kind: 'aim', cursor };
      expect(previewFor(state, mode)).toEqual(previewThreats(state, { kind: 'decoy', target: cursor }));
    }
  });

  it('includes entry and exit cells, except an exit the loaded crew can escape through', () => {
    const state = { ...quiet(), player: at(7, 4), cameras: [cameraAt(at(5, 4), ['E'])] };
    const empty = keys(dangerCells(state, previewFor(state, play)));
    expect(empty).toEqual(keys([at(6, 4), at(7, 4), at(8, 4)]));

    const loaded = { ...state, hasLoot: true };
    expect(keys(dangerCells(loaded, previewFor(loaded, play)))).toEqual(keys([at(6, 4), at(7, 4)]));

    const atEntry = { ...quiet(), cameras: [cameraAt(at(1, 4), ['W'])] };
    expect(keys(dangerCells(atEntry, previewFor(atEntry, play)))).toEqual(keys([at(0, 4)]));
  });

  it('is empty once the run is over', () => {
    const state = { ...createGame(1), status: 'busted' as const };
    expect(dangerCells(state, previewFor(state, play))).toEqual([]);
  });
});

describe('patrol drawing', () => {
  const unit = (id: string, x: number, y: number) => patrolOn(id, [[x, y]]);
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  it('centres a patrol that has its cell to itself', () => {
    expect(patrolPlacements([unit('A', 1, 1), unit('B', 2, 1)], at(5, 5))).toEqual([
      { offset: at(0, 0), radius: PATROL_RADIUS },
      { offset: at(0, 0), radius: PATROL_RADIUS },
    ]);
  });

  it('spreads two or three patrols that share a cell', () => {
    for (const count of [2, 3]) {
      const patrols = ['A', 'B', 'C'].slice(0, count).map((id) => unit(id, 1, 1));
      const placed = patrolPlacements(patrols, at(5, 5));
      placed.forEach((a, i) => {
        for (const b of placed.slice(i + 1)) expect(apart(a.offset, b.offset)).toBeGreaterThan(a.radius);
      });
    }
  });

  it('moves a patrol off centre when it stands on the crew', () => {
    const [placed] = patrolPlacements([unit('A', 1, 1)], at(1, 1));
    expect(apart(placed!.offset, at(0, 0))).toBeGreaterThan(placed!.radius);
  });

  it('keeps the next-cell ring outside the body of a holding patrol', () => {
    const moving = patrolOn('A', [
      [1, 1],
      [2, 1],
    ]);
    const holding = { ...moving, detour: [at(1, 1)] };
    expect(ringRadii([moving], [{ ...moving, pos: at(2, 1) }])).toEqual([RING_RADIUS]);
    expect(ringRadii([holding], [holding])[0]).toBeGreaterThan(PATROL_RADIUS);
  });

  it('gives rings on the same next cell different radii', () => {
    const next = [unit('A', 2, 1), unit('B', 2, 1)];
    const [a, b] = ringRadii([unit('A', 1, 1), unit('B', 3, 1)], next);
    expect(a).not.toBe(b);
  });
});

describe('panel', () => {
  it('shows live charges and marks tools that cannot be used', () => {
    const state = createGame(1);
    expect(toolButtons(state, play).map((b) => [b.label, b.ready, b.active])).toEqual([
      ['1 Smoke x1', true, false],
      ['2 Decoy x1', true, false],
    ]);
    const smoked = step(state, { kind: 'smoke' });
    expect(toolButtons(smoked, play).map((b) => [b.label, b.ready])).toEqual([
      ['1 Smoke x0', false],
      ['2 Decoy x1', true],
    ]);
    const over = { ...state, status: 'escaped' as const };
    expect(toolButtons(over, play).map((b) => b.ready)).toEqual([false, false]);
  });

  it('names the patrol that will answer while aiming', () => {
    const state = createGame(1);
    const cursor = legalDecoyTargets(state)[0]!;
    const mode: Mode = { kind: 'aim', cursor };
    expect(aimHint(state, mode)).toContain(`${decoyResponder(state, cursor)} will check it`);
    expect(toolButtons(state, mode).map((b) => b.active)).toEqual([false, true]);
    expect(aimHint(state, play)).toBe('');
  });

  it('keeps the latest nine log entries, stamped with their turn', () => {
    const state = quiet();
    const events = Array.from({ length: 12 }, (_, turn) => ({ turn, kind: 'start' as const, text: `e${turn}` }));
    const lines = logLines({ ...state, events });
    expect(lines).toHaveLength(9);
    expect(lines[0]).toBe('[03] e3');
    expect(lines.at(-1)).toBe('[11] e11');
  });

  it('drops the oldest log lines until the rest fits, never the newest', () => {
    const fitsTwo = (text: string) => text.split('\n').length <= 2;
    expect(fitLog(['a', 'b', 'c', 'd'], fitsTwo)).toBe('c\nd');
    expect(fitLog(['a', 'b'], fitsTwo)).toBe('a\nb');
    expect(fitLog(['a', 'b'], () => false)).toBe('b');
    expect(fitLog([], () => false)).toBe('');
  });
});

describe('endSummary', () => {
  it('is null while the run is on', () => {
    expect(endSummary(createGame(1))).toBeNull();
  });

  it('gives the last event as the cause of a bust', () => {
    const state = {
      ...quiet(),
      patrols: [
        patrolOn('Unit 7', [
          [1, 4],
          [0, 4],
        ]),
      ],
    };
    const busted = step(state, wait);
    expect(endSummary(busted)).toEqual({
      escaped: false,
      title: 'BUSTED',
      cause: 'Unit 7 walked right into the crew. Busted.',
      stats: 'Score 0   Turns 1   Heat 0\nR retry this seed   N new seed',
    });
  });

  it('shows the score of a getaway and no cause', () => {
    const state = { ...quiet(), player: at(7, 4), hasLoot: true };
    const escaped = step(state, { kind: 'move', dir: 'E' });
    expect(endSummary(escaped)).toEqual({
      escaped: true,
      title: 'GOT AWAY',
      cause: '',
      stats: 'Score 990   Turns 1   Heat 0\nR retry this seed   N new seed',
    });
  });
});
