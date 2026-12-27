import { describe, expect, it } from 'vitest';
import { step } from '../src/engine/engine';
import { startRun } from '../src/engine/generator';
import { DIRS, eq } from '../src/engine/geometry';
import { beginRun, type Run } from '../src/engine/run';
import type { GameState } from '../src/engine/types';
import { scannerLines, scannerRow } from '../src/game/copy';
import type { Mode } from '../src/game/input';
import { spokenText } from '../src/game/spoken';
import { NEW_COACH } from '../src/game/tutorial';
import { coveredExits, heavyCells, previewFor, stayingCops } from '../src/game/view';
import { at, move, replay } from './helpers';

const play: Mode = { kind: 'play' };
const heavy = (state: GameState) => heavyCells(state, previewFor(state, play));

describe('cells that cost 3 heat or more', () => {
  it('are marked before the crew drives into one', () => {
    const state = replay(startRun(53), 'U');
    expect(heavy(state)).toContainEqual({ cell: at(7, 7), heat: 3 });
    expect(step(state, move('E')).heat).toBe(3);
  });

  it('cost exactly what they say on many seeds', () => {
    let checked = 0;
    for (let seed = 1; seed <= 150; seed++) {
      let state = startRun(seed);
      for (let turn = 0; turn < 25 && state.status === 'playing'; turn++) {
        const marks = heavy(state);
        const nexts = DIRS.map((dir) => step(state, move(dir))).filter((n) => n !== state && n.status !== 'escaped');
        for (const n of nexts) {
          const mark = marks.find(({ cell }) => eq(cell, n.player));
          const gain = n.heat - state.heat;
          if (mark) {
            checked++;
            expect(gain).toBe(mark.heat);
          } else if (n.events.at(-1)?.cause === undefined) expect(gain).toBeLessThan(3);
        }
        state = nexts.find((n) => n.status === 'playing') ?? step(state, { kind: 'wait' });
      }
    }
    expect(checked).toBeGreaterThan(5);
  });
});

describe('cops on the board', () => {
  it('are told apart when they stay for a turn', () => {
    const state = replay(startRun(53), 'URUU');
    const staying = stayingCops(state, previewFor(state, play));
    expect(staying.map((p) => [p.id, p.pos])).toContainEqual(['Unit 12', at(7, 7)]);
    const next = step(state, { kind: 'wait' });
    for (const p of staying) expect(next.patrols.find((q) => q.id === p.id)!.pos).toEqual(p.pos);
  });

  it('never hide an open exit without a trace', () => {
    expect(coveredExits(startRun(53))).toEqual([]);
    const state = replay(startRun(53), 'UR');
    expect(coveredExits(state)).toEqual([at(0, 5)]);
    expect(coveredExits({ ...state, exits: state.exits.map((e) => ({ ...e, blocked: true })) })).toEqual([]);
  });
});

describe('scanner rows', () => {
  it('mark bad news with more than a color, and fit the box', () => {
    const rows = scannerLines(replay(startRun(53), 'UR')).map(scannerRow);
    expect(rows).toContain('02  ! Cop 12 saw you: +2 heat (2/5).');
    expect(rows).toContain('00  You entered Museum Block.');
    for (let seed = 1; seed <= 60; seed++) {
      let state = startRun(seed);
      for (let turn = 0; turn < 40 && state.status === 'playing'; turn++) {
        const nexts = DIRS.map((dir) => step(state, move(dir))).filter((n) => n !== state);
        state = nexts[(seed + turn) % nexts.length]!;
      }
      for (const row of scannerLines(state).map(scannerRow)) expect(row.length, row).toBeLessThanOrEqual(40);
    }
  });
});

describe('spoken text', () => {
  const at53 = (keys: string): Run => ({ ...beginRun(53), game: replay(startRun(53), keys) });

  it('gives the news of the last turn and the sign', () => {
    const text = spokenText(at53('UR'), play, NEW_COACH);
    expect(text).toBe(
      'Cop 12 saw you: +2 heat (2/5). A camera saw you: +1 heat (3/5). Cop 12 started searching for you. Cop B joined the chase. Package, 5 steps away. Move or be seen.',
    );
    expect(spokenText(at53('U'), play, NEW_COACH)).toMatch(/^Package, \d+ steps? away\. /);
  });

  it('reads tips, questions and results', () => {
    const run = at53('U');
    expect(spokenText(run, { kind: 'tip', tip: 'cops' }, NEW_COACH)).toMatch(/^Cops move every turn\. A red sign/);
    expect(spokenText(run, { kind: 'ask', ask: 'retry' }, NEW_COACH)).toMatch(/^Restart from Block 1\? Press R/);
    expect(spokenText(run, { kind: 'title' }, NEW_COACH)).toBe('Getaway Grid. Press any key or click to start driving.');
    const stop: Run = { ...run, game: { ...run.game, status: 'escaped', hasLoot: true } };
    expect(spokenText(stop, { kind: 'stop' }, NEW_COACH)).toMatch(/^BLOCK 1 CLEARED\. .*1: \+1 smoke.*3: Lay low/);
    expect(spokenText(at53('UD..UDURUUUUUU'.slice(0, 2)), play, NEW_COACH)).not.toContain('undefined');
  });
});
