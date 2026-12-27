import { describe, expect, it } from 'vitest';
import { createGame, legalDecoyTargets, previewThreats, step } from '../src/engine/engine';
import { key } from '../src/engine/geometry';
import { visionMap } from '../src/engine/vision';
import type { Mode } from '../src/game/input';
import { COLORS } from '../src/game/theme';
import {
  activeDecoys,
  buttonAt,
  cellAt,
  cellCenter,
  cellCorner,
  dangerCells,
  deadlyCells,
  endButtons,
  endPanel,
  errandOf,
  heatGain,
  ASK_BUTTONS,
  ASK_PANEL,
  askButtonAt,
  contains,
  crewDanger,
  LINK_BUTTONS,
  heatPips,
  isCopOnCrew,
  isPackageCovered,
  PANEL_BUTTONS,
  panelButtons,
  PANEL_WIDTH,
  PANEL_X,
  patrolPlacements,
  patrolSpot,
  popupSpot,
  previewFor,
  smokeTurns,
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
      expect(b.x).toBeGreaterThanOrEqual(PANEL_X);
      expect(b.x + b.width).toBeLessThanOrEqual(PANEL_X + PANEL_WIDTH);
    }
    PANEL_BUTTONS.slice(1).forEach((b, i) => {
      expect(PANEL_BUTTONS[i]!.x + PANEL_BUTTONS[i]!.width).toBeLessThan(b.x);
    });
  });

  it('takes a click on Retry, New run and Help at any time', () => {
    const state = createGame(1);
    for (const b of LINK_BUTTONS) {
      const middle = at(b.x + b.width / 2, b.y + b.height / 2);
      for (const status of ['playing', 'busted', 'escaped'] as const) {
        expect(buttonAt(middle, { ...state, status })).toBe(b.id);
      }
    }
  });

  it('keeps both answers inside the question', () => {
    for (const b of ASK_BUTTONS) {
      expect(askButtonAt(at(b.x + 1, b.y + 1))).toBe(b.id);
      expect(contains(ASK_PANEL, at(b.x, b.y)) && contains(ASK_PANEL, at(b.x + b.width, b.y + b.height))).toBe(true);
    }
    expect(askButtonAt(at(ASK_PANEL.x, ASK_PANEL.y))).toBeNull();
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

  it('sets streets apart from walls, and white text apart from the signs behind it', () => {
    expect(contrast(0xffffff, 0x000000)).toBeCloseTo(21);
    expect(contrast(COLORS.street, COLORS.wall)).toBeGreaterThanOrEqual(4.5);
    for (const behind of [COLORS.sign, COLORS.stop, COLORS.ink]) {
      expect(contrast(COLORS.paint, behind)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(COLORS.ink, COLORS.ground)).toBeGreaterThanOrEqual(4.5);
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

  it('tells a cop on its way from the one that already caught the crew', () => {
    const { player } = quiet();
    const cop = patrolOn('Unit 7', [
      [player.x + 1, player.y],
      [player.x, player.y],
    ]);
    const coming = { ...quiet(), patrols: [cop] };
    expect(isCopOnCrew(coming)).toBe(false);
    const caught = step(coming, wait);
    expect(caught.status).toBe('busted');
    expect(isCopOnCrew(caught)).toBe(true);
  });

  it('is empty once the run is over', () => {
    const state = { ...createGame(1), status: 'busted' as const };
    expect(deadlyCells(state, previewFor(state, play))).toEqual([]);
  });
});

describe('isPackageCovered', () => {
  const covered = (state: ReturnType<typeof quiet>, mode: Mode = play) =>
    isPackageCovered(state, mode, previewFor(state, mode));

  it('is false on an open street', () => {
    expect(covered(quiet())).toBe(false);
  });

  it('is true under a cop, and under the sign on its next step', () => {
    const { loot } = quiet();
    const beside: [number, number] = [loot.x + 1, loot.y];
    const cop = patrolOn('A', [beside, [loot.x, loot.y]]);
    expect(covered({ ...quiet(), patrols: [cop] })).toBe(true);
    expect(covered({ ...quiet(), patrols: [{ ...cop, index: 1, pos: loot }] })).toBe(true);
    expect(covered({ ...quiet(), patrols: [{ ...cop, index: 1, pos: loot }], status: 'busted' })).toBe(true);
  });

  it('is true under the decoy targets while aiming', () => {
    const state = createGame(1);
    const target = legalDecoyTargets(state)[0]!;
    expect(covered({ ...state, loot: target }, { kind: 'aim', cursor: target })).toBe(true);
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
      { offset: at(0, 0), scale: 1 },
      { offset: at(0, 0), scale: 1 },
    ]);
  });

  it('spreads two or three patrols that share a cell', () => {
    for (const count of [2, 3]) {
      const patrols = ['A', 'B', 'C'].slice(0, count).map((id) => unit(id, 1, 1));
      const placed = patrolPlacements(patrols, at(5, 5));
      placed.forEach((a, i) => {
        expect(a.scale).toBeLessThan(1);
        for (const b of placed.slice(i + 1)) expect(apart(a.offset, b.offset)).toBeGreaterThan(30);
      });
    }
  });

  it('keeps a pair clear of each other and above their two plates', () => {
    const [a, b] = patrolPlacements([unit('A', 1, 1), unit('B', 1, 1)], at(5, 5));
    const carLength = 70 * a!.scale;
    expect(b!.offset.x - a!.offset.x).toBeGreaterThanOrEqual(carLength);
    expect(a!.offset.y).toBe(b!.offset.y);
    expect(a!.offset.y).toBeLessThan(0);
  });

  it('tells where each car of a shared cell is drawn, so it can drive off from there', () => {
    const state = { ...quiet(), player: at(5, 5), patrols: [unit('A', 1, 1), unit('B', 1, 1), unit('C', 3, 1)] };
    const [a, b] = patrolPlacements(state.patrols, state.player);
    const center = cellCenter(at(1, 1));
    expect(patrolSpot(state, 'A')).toEqual(at(center.x + a!.offset.x, center.y + a!.offset.y));
    expect(patrolSpot(state, 'B')).toEqual(at(center.x + b!.offset.x, center.y + b!.offset.y));
    expect(patrolSpot(state, 'C')).toEqual(cellCenter(at(3, 1)));
    expect(patrolSpot(state, 'D')).toBeNull();
  });

  it('moves a patrol off centre when it stands on the crew', () => {
    const [placed] = patrolPlacements([unit('A', 1, 1)], at(1, 1));
    expect(apart(placed!.offset, at(0, 0))).toBeGreaterThan(30);
  });

  it('tells a lured patrol from a searching one, by its latest order', () => {
    const cop = { ...unit('Unit 7', 1, 1), detour: [at(2, 1)] };
    const lure = { turn: 1, kind: 'decoy_used' as const, text: '', by: 'Unit 7', at: at(2, 1) };
    const hunt = { turn: 2, kind: 'sweep' as const, text: '', by: 'Unit 7', at: at(3, 1) };
    const state = { ...quiet(), patrols: [cop] };
    expect(errandOf({ ...state, events: [lure] }, cop)).toBe('lured');
    expect(errandOf({ ...state, events: [lure, hunt] }, cop)).toBe('searching');
    expect(errandOf({ ...state, events: [lure] }, { ...cop, detour: [] })).toBeNull();
  });

  it('shows the thrown decoy only while it draws a patrol', () => {
    const start = createGame(1);
    expect(activeDecoys(start)).toEqual([]);
    const target = legalDecoyTargets(start)[0]!;
    let state = step(start, { kind: 'decoy', target });
    expect(activeDecoys(state)).toEqual([target]);
    for (let i = 0; i < 40 && state.status === 'playing'; i++) state = { ...step(state, wait), heat: 0 };
    expect(state.status).toBe('playing');
    expect(activeDecoys(state)).toEqual([]);
  });

  it('shows one sign for each patrol that is still drawn', () => {
    const lure = (turn: number, by: string, x: number) => ({ turn, kind: 'decoy_used' as const, text: '', by, at: at(x, 1) });
    const cops = [
      { ...unit('Unit 7', 1, 1), detour: [at(2, 1)] },
      { ...unit('Unit 12', 7, 1), detour: [at(6, 1)] },
    ];
    const state = { ...quiet(), patrols: cops, events: [lure(1, 'Unit 7', 2), lure(2, 'Unit 12', 6)] };
    expect(activeDecoys(state)).toEqual([at(2, 1), at(6, 1)]);
    expect(activeDecoys({ ...state, patrols: [cops[0]!, { ...cops[1]!, detour: [] }] })).toEqual([at(2, 1)]);
    const covered = { ...state, loot: at(2, 1) };
    expect(isPackageCovered(covered, play, previewFor(covered, play))).toBe(true);
    const same = { ...state, events: [lure(1, 'Unit 7', 2), lure(2, 'Unit 12', 2)] };
    expect(activeDecoys({ ...same, patrols: [cops[0]!, { ...cops[1]!, detour: [at(2, 1)] }] })).toEqual([at(2, 1)]);
  });

  it('draws overlapping smoke once per cell, with the longest time left', () => {
    const smoke = [
      { cells: [at(1, 1), at(2, 1)], turnsLeft: 1 },
      { cells: [at(2, 1), at(3, 1)], turnsLeft: 3 },
    ];
    expect(smokeTurns({ ...quiet(), smoke })).toEqual([
      { cell: at(1, 1), turnsLeft: 1 },
      { cell: at(2, 1), turnsLeft: 3 },
      { cell: at(3, 1), turnsLeft: 3 },
    ]);
  });
});

describe('panel', () => {
  it('shows live charges and marks tools that cannot be used', () => {
    const state = createGame(1);
    expect(panelButtons(state, play).map((b) => [b.label, b.ready, b.active])).toEqual([
      ['Smoke x1', true, false],
      ['Decoy x1', true, false],
      ['Wait', true, false],
    ]);
    const smoked = step(state, { kind: 'smoke' });
    expect(panelButtons(smoked, play).map((b) => [b.label, b.ready])).toEqual([
      ['Smoke x0', false],
      ['Decoy x1', true],
      ['Wait', true],
    ]);
    const over = { ...state, status: 'escaped' as const };
    expect(panelButtons(over, play).map((b) => b.ready)).toEqual([false, false, false]);
  });

  it('lights the smoke plate and previews what the smoke would hide', () => {
    const state = { ...quiet(), cameras: [cameraAt(at(1, 1), ['E'])], player: at(3, 1) };
    const open = { ...state, tiles: state.tiles.map((row) => row.map(() => 'street' as const)) };
    const mode: Mode = { kind: 'smoke' };
    expect(panelButtons(open, mode).map((b) => b.active)).toEqual([true, false, false]);
    expect(crewDanger(open, previewFor(open, play))).toBe('seen');
    expect(crewDanger(open, previewFor(open, mode))).toBeNull();
  });

  it('turns the Wait plate off while a tool is in hand', () => {
    const state = createGame(1);
    const modes: Mode[] = [{ kind: 'smoke' }, { kind: 'aim', cursor: legalDecoyTargets(state)[0]! }];
    for (const mode of modes) expect(panelButtons(state, mode).at(-1), mode.kind).toMatchObject({ id: 'wait', ready: false });
  });

  it('lights the decoy plate while aiming', () => {
    const state = createGame(1);
    const mode: Mode = { kind: 'aim', cursor: legalDecoyTargets(state)[0]! };
    expect(panelButtons(state, mode).map((b) => b.active)).toEqual([false, true, false]);
  });
});

describe('heat label', () => {
  const size = { width: 120, height: 42 };
  const covered = (spot: { x: number; y: number }) =>
    [-60, 0, 59].flatMap((x) => [-37, 0, 20].map((y) => key(cellAt(at(spot.x + x, spot.y + y)))));

  it('stays on the board and off every exit, wherever the crew is', () => {
    for (const seed of [1, 2, 3, 53, 505]) {
      const state = createGame(seed);
      const exits = state.exits.map((e) => key(e.pos));
      state.tiles.forEach((row, y) =>
        row.forEach((tile, x) => {
          if (tile === 'wall') return;
          const spot = popupSpot({ ...state, player: at(x, y) }, size);
          for (const cell of covered(spot)) expect(exits, `${seed}:${x},${y}`).not.toContain(cell);
          expect(contains({ x: 54 + 60, y: 54 + 21, width: 792 - 119, height: 792 - 41 }, spot)).toBe(true);
        }),
      );
    }
  });

  it('sits above the crew when nothing is in the way', () => {
    const state = { ...quiet(), exits: [], player: at(4, 4), loot: at(0, 0) };
    expect(popupSpot(state, size)).toEqual({ x: cellCenter(at(4, 4)).x, y: cellCenter(at(4, 4)).y - 68 });
  });
});
