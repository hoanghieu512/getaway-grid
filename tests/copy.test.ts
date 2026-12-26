import { describe, expect, it } from 'vitest';
import { createGame, scoreOf, step } from '../src/engine/engine';
import type { EventKind, GameEvent, GameState } from '../src/engine/types';
import { copName, copPlate, dispatchNote, endText, exitSide, openExits, scannerLines, signText } from '../src/game/copy';
import { bustCells } from '../src/game/view';
import { at, cameraAt, move, patrolOn, quiet, wait } from './helpers';

const withEvents = (events: GameEvent[]): GameState => ({ ...quiet(), events });
const lastLine = (state: GameState) => scannerLines(state).at(-1)!.text;

describe('names', () => {
  it('calls patrols cops', () => {
    expect([copName('Unit 7'), copName('Backup 1')]).toEqual(['Cop 7', 'Backup cop']);
    expect([copPlate('Unit 12'), copPlate('Backup 1')]).toEqual(['12', 'B']);
  });

  it('names exits by the side of the board and lists only the open ones', () => {
    const state = createGame(1);
    expect(state.exits.map((e) => exitSide(state, e.pos)).sort()).toEqual(['bottom', 'right', 'top']);
    const only = (...open: string[]) => ({
      ...state,
      exits: state.exits.map((e) => ({ ...e, blocked: !open.includes(exitSide(state, e.pos)) })),
    });
    expect(openExits(only('top', 'right'))).toBe('top or right');
    expect(openExits(only('bottom'))).toBe('bottom');
  });
});

describe('scannerLines', () => {
  it('counts the heat up to the heat of the state', () => {
    let state = createGame(1);
    for (const action of [move('E'), wait, wait, wait, wait, move('E'), move('E'), move('S')]) state = step(state, action);
    const heats = scannerLines(state).flatMap((l) => l.text.match(/\((\d)\/5\)/)?.[1] ?? []);
    expect(state.heat).toBeGreaterThan(0);
    expect(Number(heats.at(-1))).toBe(state.heat);
  });

  it('never shows a coordinate, a unit name or a missing value', () => {
    const kinds: EventKind[] = [
      'start',
      'loot_taken',
      'camera_spotted',
      'patrol_spotted',
      'roadblock',
      'sweep',
      'backup',
      'smoke_used',
      'decoy_used',
      'escaped',
      'busted',
    ];
    const lines = scannerLines(
      withEvents(kinds.map((kind, turn) => ({ turn, kind, text: '', by: 'Unit 7', at: at(8, 4) }))),
    );
    expect(lines).toHaveLength(kinds.length);
    for (const { text } of lines) expect(text).not.toMatch(/Unit|undefined|\d,\s*\d/);
  });

  it('says who drove into whom', () => {
    const cop = patrolOn('Unit 7', [
      [2, 4],
      [1, 4],
    ]);
    const start = { ...quiet(), patrols: [cop] };
    expect(lastLine(step(start, move('E')))).toBe("You drove into Cop 7's next step.");
    const beside = { ...quiet(), patrols: [patrolOn('Unit 7', [[1, 4]])] };
    expect(lastLine(step(beside, move('E')))).toBe('You drove into Cop 7.');
    const onto = {
      ...quiet(),
      patrols: [
        patrolOn('Unit 7', [
          [1, 4],
          [0, 4],
        ]),
      ],
    };
    expect(lastLine(step(onto, wait))).toBe('Cop 7 caught you.');
  });
});

describe('signText', () => {
  it('gives the way to the package, then to the exits', () => {
    const state = createGame(1);
    expect(signText(state, null).first.left).toBe('Package');
    expect(signText(state, null).first.right).toMatch(/^\d+ steps$/);
    expect(signText({ ...state, hasLoot: true }, null).first.left).toBe('You have the package');
    expect(signText(state, 'Unit 7')).toEqual({
      first: { left: 'Cop 7 will go here', right: '' },
      second: 'Enter throws, Esc cancels',
    });
  });

  it('reminds a crew that stands on an exit without the package', () => {
    const state = { ...quiet(), player: at(8, 4) };
    expect(signText(state, null).first.left).toBe('You need the package first');
  });
});

describe('dispatchNote', () => {
  it('says what police do at the thresholds of the level', () => {
    const rest = 'police close an exit, search or call backup.';
    expect(dispatchNote([2, 3, 4])).toBe(`At 2, 3 and 4 ${rest}`);
    expect(dispatchNote([3])).toBe(`At 3 ${rest}`);
    expect(dispatchNote([])).toBe('');
  });
});

describe('endText', () => {
  it('is null while the run is on', () => {
    expect(endText(createGame(1))).toBeNull();
  });

  it('breaks down a score that adds up', () => {
    const won = { ...step({ ...quiet(), player: at(7, 4), hasLoot: true }, move('E')), turn: 16, heat: 1 };
    expect(scoreOf(won)).toBe(740);
    expect(endText(won)).toEqual({
      escaped: true,
      title: 'GOT AWAY',
      cause: 'Score 740',
      score: '1000 - 160 for turns - 100 for heat',
    });
    expect(endText({ ...won, heat: 0 })!.title).toBe('CLEAN GETAWAY');
    expect(endText({ ...won, turn: 90 })!.score).toBe('100 is the lowest score');
  });

  it('gives the cause of a bust', () => {
    const state = { ...quiet(), patrols: [patrolOn('Unit 7', [[1, 4]])] };
    expect(endText(step(state, move('E')))).toEqual({
      escaped: false,
      title: 'BUSTED',
      cause: 'You drove into Cop 7.',
      score: "Never drive onto a cop's cell.",
    });
  });

  it('advises on every kind of bust', () => {
    const cop = patrolOn('Unit 7', [
      [2, 4],
      [1, 4],
    ]);
    expect(endText(step({ ...quiet(), patrols: [cop] }, move('E')))!.score).toMatch(/red sign shows/);
    const near = patrolOn('Unit 7', [
      [1, 4],
      [0, 4],
    ]);
    expect(endText(step({ ...quiet(), patrols: [near] }, wait))!.score).toMatch(/was on your cell/);
  });

  it('names who raised the heat to the limit, and lights them up', () => {
    const state = {
      ...quiet(),
      heat: 4,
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
    };
    const over = step(state, wait);
    expect(endText(over)!.cause).toMatch(/^(A camera and Cop 7|Cop 7 and A camera) saw you: heat 5 of 5\.$/);
    expect(endText(over)!.score).toMatch(/yellow box/);
    expect(bustCells(over)).toEqual([at(3, 1), at(5, 1), at(1, 1)]);
  });
});
