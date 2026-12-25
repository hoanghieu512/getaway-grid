import { describe, expect, it } from 'vitest';
import { createGame, decoyResponder, legalDecoyTargets, previewThreats, step } from '../src/engine/engine';
import { key } from '../src/engine/geometry';
import { visionMap } from '../src/engine/vision';
import type { Mode } from '../src/game/input';
import { COLORS } from '../src/game/theme';
import {
  aimHint,
  buttonAt,
  cellAt,
  cellCenter,
  cellCorner,
  dangerCells,
  deadlyCells,
  dispatchNote,
  endButtons,
  endPanel,
  endSummary,
  fitLog,
  heatGain,
  heatPips,
  logLines,
  PANEL_BUTTONS,
  panelButtons,
  PATROL_RADIUS,
  patrolPlacements,
  previewFor,
  RING_RADIUS,
  ringRadii,
  TILE,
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

  it('hits each panel button inside its own rectangle only, while the run is on', () => {
    const state = createGame(1);
    const over = { ...state, status: 'busted' as const };
    expect(PANEL_BUTTONS.map((b) => b.id)).toEqual(['smoke', 'decoy', 'wait']);
    for (const b of PANEL_BUTTONS) {
      const middle = at(b.x + b.width / 2, b.y + b.height / 2);
      expect(buttonAt(middle, state)).toBe(b.id);
      expect(buttonAt(at(middle.x, b.y - 1), state)).toBeNull();
      expect(buttonAt(at(middle.x, b.y + b.height), state)).toBeNull();
      expect(buttonAt(middle, over)).toBeNull();
      expect(b.x).toBeGreaterThanOrEqual(600);
      expect(b.x + b.width).toBeLessThanOrEqual(960);
    }
    PANEL_BUTTONS.slice(1).forEach((b, i) => {
      expect(PANEL_BUTTONS[i]!.x + PANEL_BUTTONS[i]!.width).toBeLessThan(b.x);
    });
  });

  it('hits Retry and New only once the run is over', () => {
    for (let row = 0; row < 9; row++) {
      const state = { ...createGame(1), player: at(4, row) };
      const over = { ...state, status: 'escaped' as const };
      const buttons = endButtons(state.player);
      expect(buttons.map((b) => b.id)).toEqual(['retry', 'new']);
      for (const b of buttons) {
        const middle = at(b.x + b.width / 2, b.y + b.height / 2);
        expect(buttonAt(middle, over)).toBe(b.id);
        expect(buttonAt(at(middle.x, b.y - 1), over)).toBeNull();
        expect(buttonAt(middle, state)).toBeNull();
        const panel = endPanel(state.player);
        expect(b.x).toBeGreaterThanOrEqual(panel.x);
        expect(b.x + b.width).toBeLessThanOrEqual(panel.x + panel.width);
        expect(b.y).toBeGreaterThanOrEqual(panel.y);
        expect(b.y + b.height).toBeLessThanOrEqual(panel.y + panel.height);
      }
      expect(buttons[0]!.x + buttons[0]!.width).toBeLessThan(buttons[1]!.x);
    }
  });

  it('keeps the end panel on the board and off the crew, in the other half', () => {
    const top = cellCorner(at(0, 0)).y;
    const bottom = cellCorner(at(0, 9)).y;
    for (let row = 0; row < 9; row++) {
      const panel = endPanel(at(0, row));
      const cellTop = cellCorner(at(0, row)).y;
      expect(panel.y + panel.height <= cellTop || panel.y >= cellTop + TILE, `row ${row}`).toBe(true);
      expect(panel.y).toBeGreaterThanOrEqual(top);
      expect(panel.y + panel.height).toBeLessThanOrEqual(bottom);
      if (row < 4) expect(panel.y).toBeGreaterThanOrEqual(cellCorner(at(0, 5)).y);
      if (row > 4) expect(panel.y + panel.height).toBeLessThanOrEqual(cellCorner(at(0, 4)).y);
    }
  });
});

describe('colors', () => {
  const luminance = (color: number) => {
    const [r, g, b] = [16, 8, 0].map((shift) => {
      const c = ((color >> shift) & 0xff) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: number, b: number) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high! + 0.05) / (low! + 0.05);
  };

  it('sets streets and the entry apart from walls', () => {
    expect(contrast(0xffffff, 0x000000)).toBeCloseTo(21);
    expect(contrast(COLORS.street, COLORS.wall)).toBeGreaterThanOrEqual(3);
    expect(contrast(COLORS.start, COLORS.wall)).toBeGreaterThanOrEqual(3);
  });
});

describe('deadlyCells', () => {
  const walker = patrolOn('A', [
    [1, 1],
    [2, 1],
  ]);

  it('lists where cops stand now and after the next step', () => {
    const state = { ...quiet(), patrols: [walker] };
    expect(keys(deadlyCells(state, previewFor(state, play)))).toEqual(keys([at(1, 1), at(2, 1)]));
  });

  it('lists a shared cell once', () => {
    const other = patrolOn('B', [
      [2, 1],
      [1, 1],
    ]);
    const state = { ...quiet(), patrols: [walker, other] };
    expect(keys(deadlyCells(state, previewFor(state, play)))).toEqual(keys([at(1, 1), at(2, 1)]));
  });

  it('follows the decoy at the aim cursor', () => {
    const state = createGame(1);
    const waiting = keys(deadlyCells(state, previewFor(state, play)));
    let differs = false;
    for (const cursor of legalDecoyTargets(state)) {
      const next = previewThreats(state, { kind: 'decoy', target: cursor });
      const expected = [...new Set([...state.patrols, ...next.patrols].map((p) => key(p.pos)))].sort();
      const cells = keys(deadlyCells(state, previewFor(state, { kind: 'aim', cursor })));
      expect(cells).toEqual(expected);
      differs ||= cells.join(';') !== waiting.join(';');
    }
    expect(differs).toBe(true);
  });

  it('is empty once the run is over', () => {
    const state = { ...createGame(1), status: 'busted' as const };
    expect(deadlyCells(state, previewFor(state, play))).toEqual([]);
  });
});

describe('heat', () => {
  const seen = () => ({
    ...quiet(),
    player: at(3, 1),
    cameras: [cameraAt(at(1, 1), ['E'])],
    patrols: [
      patrolOn(
        'Unit 7',
        [
          [6, 1],
          [5, 1],
          [4, 1],
        ],
        0,
        2,
      ),
    ],
  });

  it('totals what one turn added, also on the turn that ends the run', () => {
    const state = seen();
    expect(heatGain(state, step(state, wait))).toBe(3);
    const hot = { ...state, heat: 4 };
    const busted = step(hot, wait);
    expect(busted.status).toBe('busted');
    expect(heatGain(hot, busted)).toBe(3);
    const calm = quiet();
    expect(heatGain(calm, step(calm, wait))).toBe(0);
  });

  it('marks the pips at the dispatch thresholds of the state', () => {
    const state = { ...quiet(), heat: 2 };
    expect(heatPips(state).map((p) => p.filled)).toEqual([true, true, false, false, false]);
    expect(heatPips(state).map((p) => p.dispatch)).toEqual([false, true, true, true, false]);
    expect(heatPips({ ...state, dispatchThresholds: [1, 5] }).map((p) => p.dispatch)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it('says what police do at those thresholds', () => {
    const rest = 'police react: close an exit, search for you, or call backup.';
    expect(dispatchNote([2, 3, 4])).toBe(`At 2, 3 and 4 ${rest}`);
    expect(dispatchNote([1, 6])).toBe(`At 1 and 6 ${rest}`);
    expect(dispatchNote([3])).toBe(`At 3 ${rest}`);
    expect(dispatchNote([])).toBe('');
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
    expect(panelButtons(state, play).map((b) => [b.label, b.ready, b.active])).toEqual([
      ['1 Smoke x1', true, false],
      ['2 Decoy x1', true, false],
      ['Space Wait', true, false],
    ]);
    const smoked = step(state, { kind: 'smoke' });
    expect(panelButtons(smoked, play).map((b) => [b.label, b.ready])).toEqual([
      ['1 Smoke x0', false],
      ['2 Decoy x1', true],
      ['Space Wait', true],
    ]);
    const over = { ...state, status: 'escaped' as const };
    expect(panelButtons(over, play).map((b) => b.ready)).toEqual([false, false, false]);
  });

  it('names the patrol that will answer while aiming', () => {
    const state = createGame(1);
    const cursor = legalDecoyTargets(state)[0]!;
    const mode: Mode = { kind: 'aim', cursor };
    expect(aimHint(state, mode)).toContain(`${decoyResponder(state, cursor)} will check it`);
    expect(panelButtons(state, mode).map((b) => b.active)).toEqual([false, true, false]);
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
