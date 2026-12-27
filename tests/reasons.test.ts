import { describe, expect, it } from 'vitest';
import { dispatch } from '../src/engine/director';
import { step } from '../src/engine/engine';
import { startRun } from '../src/engine/generator';
import { DIRS } from '../src/engine/geometry';
import type { GameState } from '../src/engine/types';
import { reasonsText } from '../src/game/copy';
import { commandForClick, commandForKey, resolve, type Mode } from '../src/game/input';
import { afterTurn, canSwitchReasons, FRESH_REASONS, readAutoReasons, saveAutoReasons, showsReasons, toggleReasons } from '../src/game/reasons';
import { buttonAt, SCANNER_AREA, stopButtonAt } from '../src/game/view';
import { at, move, quiet, replay } from './helpers';

const twoMarks = () => replay(startRun(53), 'UR');

function answered(changes: Partial<GameState>): GameState {
  const state = { ...quiet(), lastSeen: at(5, 4), dispatchThresholds: [2, 3, 4], ...changes };
  dispatch(state);
  return state;
}

const press = (key: string, mode: Mode['kind'] = 'play') =>
  commandForKey({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false }, mode);

const chosenRows = (state: GameState) =>
  reasonsText(state)!.marks.map((m) => m.cells.flatMap((c, row) => (c.chosen ? [row] : [])));

describe('decision facts', () => {
  it('keeps the mark, the package and what each score was based on', () => {
    const [first, second] = twoMarks().decisions;
    expect([first!.mark, second!.mark]).toEqual([2, 3]);
    expect(first!.hasLoot).toBe(false);
    expect(first!.options.map((o) => o.facts)).toEqual([
      { at: at(5, 0), distance: 9 },
      { by: 'Unit 12', distance: 2 },
      { at: at(0, 5) },
    ]);
  });

  it('has no facts for an answer that was not possible', () => {
    const [d] = answered({ heat: 2 }).decisions;
    expect(d!.options[1]).toMatchObject({ kind: 'sweep', score: null, facts: null });
  });
});

describe('reasonsText', () => {
  it('has nothing to show before the first answer', () => {
    expect(reasonsText(startRun(53))).toBeNull();
  });

  it('shows two marks of one turn side by side', () => {
    expect(reasonsText(twoMarks())).toEqual({
      title: 'WHY THE POLICE DID THAT',
      rows: ['Close an exit', 'Search', 'Call backup'],
      marks: [
        {
          heading: 'HEAT 2',
          cells: [
            { text: '30', chosen: false },
            { text: '44', chosen: true },
            { text: '40', chosen: false },
          ],
        },
        {
          heading: 'HEAT 3',
          cells: [
            { text: '30', chosen: false },
            { text: '20', chosen: false },
            { text: '40', chosen: true },
          ],
        },
      ],
      lines: ['Heat 2: Cop 12 was 2 steps from you', 'Heat 3: heat is 3, so send more cops'],
    });
  });

  it('shows a dash for an answer that was not possible', () => {
    const text = reasonsText(answered({ heat: 2 }))!;
    expect(text.marks).toHaveLength(1);
    expect(text.marks[0]!.cells[1]).toEqual({ text: '-', chosen: false });
  });

  it('shows three marks with a short title and the last two lines', () => {
    const text = reasonsText(answered({ heat: 4 }))!;
    expect(text.title).toBe('WHY THEY DID IT');
    expect(text.marks.map((m) => m.heading)).toEqual(['HEAT 2', 'HEAT 3', 'HEAT 4']);
    expect(text.lines.map((l) => l.slice(0, 7))).toEqual(['Heat 3:', 'Heat 4:']);
  });

  it('shows only the last turn with an answer', () => {
    const state = twoMarks();
    const [first, second] = state.decisions;
    const later = { ...state, decisions: [first!, { ...second!, turn: 9 }] };
    expect(reasonsText(later)!.marks.map((m) => m.heading)).toEqual(['HEAT 3']);
  });

  it('says why an exit was closed', () => {
    const line = (changes: Partial<GameState>) => reasonsText(answered({ heat: 2, ...changes }))!.lines[0];
    expect(line({})).toBe('Heat 2: the top exit was 5 cells away');
    expect(line({ hasLoot: true })).toBe('Heat 2: package gone, so guard the exits');
    expect(line({ lastSeen: at(0, 4), backupUsed: true })).toBe('Heat 2: the top exit was still open');
  });

  it('says so when no answer was possible', () => {
    const base = quiet();
    const exits = base.exits.map((e, i) => ({ ...e, blocked: i > 0 }));
    const text = reasonsText(answered({ heat: 2, exits, backupUsed: true }))!;
    expect(text.marks[0]!.cells.map((c) => c.text)).toEqual(['-', '-', '-']);
    expect(text.lines).toEqual(['Heat 2: they had no answer left']);
  });

  it('highlights the answer taken, fits the box and hides internal names on many seeds', () => {
    let seen = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let state = startRun(seed);
      for (let turn = 0; turn < 40 && state.status === 'playing'; turn++) {
        const options = DIRS.map((dir) => step(state, move(dir))).filter((n) => n !== state && n.status === 'playing');
        const next = options[(seed + turn) % Math.max(1, options.length)] ?? step(state, { kind: 'wait' });
        const fresh = next.decisions.slice(state.decisions.length);
        state = next;
        if (fresh.length === 0) continue;
        seen++;
        const kinds = ['roadblock', 'sweep', 'backup'];
        expect(chosenRows(state)).toEqual(fresh.map((d) => (d.chosen ? [kinds.indexOf(d.chosen)] : [])));
        for (const line of reasonsText(state)!.lines) {
          expect(line.length, line).toBeLessThanOrEqual(40);
          expect(line).not.toMatch(/Unit|Backup 1|Dispatch|\bE\d|\d,\d|loot|patrol/);
        }
      }
    }
    expect(seen).toBeGreaterThan(40);
  });
});

describe('the reasons switch', () => {
  const before = () => replay(startRun(53), 'U');

  it('opens by itself on the turn of an answer and closes on the next turn', () => {
    const open = afterTurn(FRESH_REASONS, before(), twoMarks());
    expect(open).toEqual({ open: true, auto: true });
    expect(afterTurn(open, twoMarks(), { ...twoMarks(), turn: 3 })).toEqual({ open: false, auto: true });
  });

  it('stops opening by itself once closed on the turn of an answer, until opened again', () => {
    const closed = toggleReasons({ open: true, auto: true }, twoMarks());
    expect(closed).toEqual({ open: false, auto: false });
    expect(afterTurn(closed, before(), twoMarks()).open).toBe(false);
    expect(toggleReasons(closed, twoMarks())).toEqual({ open: true, auto: true });
  });

  it('keeps opening by itself when closed on a later turn', () => {
    expect(toggleReasons({ open: true, auto: true }, { ...twoMarks(), turn: 5 })).toEqual({ open: false, auto: true });
  });

  it('stays out of the way of tips and finished blocks', () => {
    const open = { open: true, auto: true };
    expect(showsReasons(open, twoMarks(), { kind: 'play' })).toBe(true);
    expect(showsReasons(open, twoMarks(), { kind: 'smoke' })).toBe(true);
    expect(showsReasons(open, twoMarks(), { kind: 'tip', tip: 'heat' })).toBe(false);
    expect(showsReasons(open, { ...twoMarks(), status: 'busted' }, { kind: 'play' })).toBe(false);
  });

  it('remembers the choice, and survives a blocked browser', () => {
    const kept = new Map<string, string>();
    const storage = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect(readAutoReasons(storage)).toBe(true);
    saveAutoReasons(storage, false);
    expect(readAutoReasons(storage)).toBe(false);
    saveAutoReasons(storage, true);
    expect(readAutoReasons(storage)).toBe(true);
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(readAutoReasons(blocked)).toBe(true);
    expect(() => saveAutoReasons(blocked, false)).not.toThrow();
  });
});

describe('X and the scanner', () => {
  const middle = { x: SCANNER_AREA.x + SCANNER_AREA.width / 2, y: SCANNER_AREA.y + SCANNER_AREA.height / 2 };
  const modes: Mode[] = [{ kind: 'play' }, { kind: 'smoke' }, { kind: 'aim', cursor: at(1, 1) }];

  it('switch the table and never take a turn or drop the tool in hand', () => {
    const state = twoMarks();
    for (const mode of modes) {
      for (const key of ['x', 'X']) expect(press(key, mode.kind), mode.kind).toEqual({ kind: 'reasons' });
      expect(commandForClick(mode, state, at(20, 20), buttonAt(middle, state)), mode.kind).toEqual({ kind: 'reasons' });
      expect(resolve(mode, state, { kind: 'reasons' }), mode.kind).toEqual({ kind: 'reasons' });
    }
  });

  it('are offered only where they work', () => {
    const state = twoMarks();
    for (const mode of modes) expect(canSwitchReasons(state, mode), mode.kind).toBe(true);
    const closed: Mode[] = [{ kind: 'title' }, { kind: 'tip', tip: 'heat' }, { kind: 'ask', ask: 'retry' }, { kind: 'stop' }];
    for (const mode of closed) expect(canSwitchReasons(state, mode), mode.kind).toBe(false);
    expect(canSwitchReasons({ ...state, status: 'busted' }, { kind: 'play' })).toBe(false);
  });

  it('do nothing once the block is over', () => {
    const over: GameState = { ...twoMarks(), status: 'busted' };
    expect(buttonAt(middle, over)).toBeNull();
    expect(stopButtonAt(middle, over)).toBeNull();
    expect(press('x', 'stop')).toBeNull();
    expect(resolve({ kind: 'play' }, over, { kind: 'reasons' })).toBeNull();
  });
});
