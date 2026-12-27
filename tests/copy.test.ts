import { describe, expect, it } from 'vitest';
import { createGame, scoreOf, step } from '../src/engine/engine';
import type { EventKind, GameEvent, GameState } from '../src/engine/types';
import { askText, blockedText, copName, copPlate, dispatchNote, endText, exitSide, openExits, scannerLines, signText } from '../src/game/copy';
import { beginRun } from '../src/engine/run';
import { bustCells, crewDanger, previewFor, wayOut } from '../src/game/view';
import { at, cameraAt, decoy, move, patrolOn, quiet, replay, wait } from './helpers';

const withEvents = (events: GameEvent[]): GameState => ({ ...quiet(), events });
const lastLine = (state: GameState) => scannerLines(state).at(-1)!.text;

describe('names', () => {
  it('calls patrols cops', () => {
    expect([copName('Unit 7'), copName('Backup 1')]).toEqual(['Cop 7', 'Cop B']);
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
    const shuffled = { ...quiet(), exits: [at(8, 4), at(4, 8), at(0, 4), at(4, 0)].map((pos, i) => ({ id: `E${i}`, pos, blocked: false })) };
    expect(openExits(shuffled)).toBe('top, left, right or bottom');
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

  it('stops at the limit without a sum that does not add up', () => {
    const spotted = (kind: EventKind, by: string) => ({ turn: 1, kind, text: '', by });
    const texts = scannerLines({
      ...withEvents([spotted('camera_spotted', 'Cam A'), spotted('patrol_spotted', 'Unit 7'), spotted('patrol_spotted', 'Unit 12')]),
      heatAtStart: 1,
    }).map((l) => l.text);
    expect(texts).toEqual(['A camera saw you: +1 heat (2/5).', 'Cop 7 saw you: +2 heat (4/5).', 'Cop 12 saw you: heat 5/5.']);
  });

  it('tells what happened in the past tense and in whole sentences', () => {
    const kinds: EventKind[] = ['start', 'sweep', 'backup', 'decoy_used'];
    const texts = scannerLines(withEvents(kinds.map((kind) => ({ turn: 1, kind, text: '', by: 'Backup 1' })))).map((l) => l.text);
    expect(texts).toEqual([
      `You entered ${quiet().block}.`,
      'Cop B started searching for you.',
      'Cop B joined the chase.',
      'Your decoy lured Cop B.',
    ]);
  });

  it('fits every line in the width of the scanner', () => {
    const causes: GameEvent['cause'][] = ['ran_into', 'stepped_into', 'caught', 'heat'];
    const kinds: EventKind[] = ['camera_spotted', 'patrol_spotted', 'roadblock', 'sweep', 'backup', 'decoy_used', 'escaped'];
    const spots = [at(0, 4), at(8, 4), at(4, 0), at(4, 8)];
    const events = ['Unit 12', 'Backup 1'].flatMap((by) => [
      ...causes.map((cause) => ({ turn: 1, kind: 'busted' as const, text: '', by, cause })),
      ...kinds.flatMap((kind) => spots.map((spot) => ({ turn: 1, kind, text: '', by, at: spot }))),
    ]);
    for (const { text } of scannerLines(withEvents(events))) expect(text.length + 4, text).toBeLessThanOrEqual(40);
  });

  it('says who drove into whom', () => {
    const cop = patrolOn('Unit 7', [
      [2, 4],
      [1, 4],
    ]);
    const start = { ...quiet(), patrols: [cop] };
    expect(lastLine(step(start, move('E')))).toBe("You drove into Cop 7's path.");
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
    expect(signText(state, null, null).first.left).toBe('Package');
    expect(signText(state, null, null).first.right).toMatch(/^\d+ steps away$/);
    expect(signText({ ...state, hasLoot: true }, null, null).first.left).toBe('You have the package');
    expect(signText(state, 'Unit 7', null)).toEqual({
      first: { left: 'Cop 7 will go here', right: '' },
      second: 'Click or 2 throws it, Esc cancels',
      urgent: false,
    });
  });

  it('says when the aimed decoy does not save the crew', () => {
    const lines = (['caught', 'seen'] as const).map((danger) => signText(createGame(1), 'Unit 7', danger).first.left);
    expect(lines).toEqual(['You still get caught', 'You will still be seen']);
  });

  it('only tells the crew to move when a move is safe, and names the tool that helps otherwise', () => {
    const advice = (state: GameState) => {
      const danger = crewDanger(state, previewFor(state, { kind: 'play' }));
      return signText(state, null, danger, wayOut(state, danger)).second;
    };
    const cornered = replay(step(replay(beginRun(53).game, 'U'), decoy(5, 4)), 'RUUUUU....');
    expect(advice(cornered)).toBe('No safe move. Use smoke.');
    expect(advice({ ...cornered, smokeCharges: 0 })).toBe('No safe move left');
    expect(advice(replay(beginRun(56274).game, 'DLRD1D'))).toBe('No safe move. Use a decoy.');
    expect(advice(replay(beginRun(98320).game, 'R'))).toBe('Move or be seen');
  });

  it('warns a crew that is seen or caught if it stays', () => {
    const warning = (state: GameState) => {
      const text = signText(state, null, crewDanger(state, previewFor(state, { kind: 'play' })));
      return [text.second, text.urgent];
    };
    const watched = { ...quiet(), cameras: [cameraAt(at(1, 4), ['W'])] };
    const cop = patrolOn('Unit 7', [
      [1, 4],
      [0, 4],
    ]);
    expect(warning(watched)).toEqual(['Move or be seen', true]);
    expect(step(watched, wait).heat).toBe(1);
    expect(warning({ ...watched, patrols: [cop] })).toEqual(['Move or get caught', true]);
    expect(warning(quiet())[1]).toBe(false);
    expect(crewDanger({ ...watched, status: 'busted' }, previewFor(watched, { kind: 'play' }))).toBeNull();
  });

  it('reminds a crew that stands on an exit without the package', () => {
    const state = { ...quiet(), player: at(8, 4) };
    expect(signText(state, null, null).first.left).toBe('You need the package first');
  });
});

describe('dispatchNote', () => {
  it('says what police do at the thresholds of the level', () => {
    const note = (dispatchThresholds: number[], changes: Partial<GameState> = {}) =>
      dispatchNote({ ...quiet(), dispatchThresholds, ...changes });
    const rest = 'police close an exit, search or call backup.';
    expect(note([2, 3, 4])).toBe(`Heat 2, 3, 4: ${rest}`);
    expect(note([3])).toBe(`Heat 3: ${rest}`);
    expect(note([])).toBe('');
    expect(note([2, 3, 4], { hasLoot: true })).toBe('Heat 2, 3, 4: police close your nearest exit if they can.');
  });

  it('leaves out the marks already passed, and says when the next sighting is the last', () => {
    const note = (heat: number, changes: Partial<GameState> = {}) => dispatchNote({ ...quiet(), heat, ...changes });
    expect(note(2)).toBe('Heat 3, 4: police close an exit, search or call backup.');
    expect(note(4)).toBe('The next sighting ends the run.');
    expect(note(4, { maxHeat: 9 })).toBe('');
    expect(note(2, { status: 'busted' })).toBe('');
  });

  it('stops promising a closed exit once one is left, as the police then do', () => {
    const start = quiet();
    const exits = start.exits.map((e, i) => ({ ...e, blocked: i > 0 }));
    for (const hasLoot of [false, true]) {
      const state = { ...start, exits, hasLoot, heat: 2, dispatchLevel: 1, player: at(3, 1) };
      expect(dispatchNote(state)).toBe('Heat 3, 4: police search or call backup.');
      const seen = step({ ...state, cameras: [cameraAt(at(1, 1), ['E'])] }, wait);
      expect(seen.decisions.at(-1)!.chosen).toBe('backup');
    }
  });

  it('is true for a loaded crew at every threshold while two exits are open', () => {
    for (const heat of [1, 2, 3]) {
      const state = {
        ...quiet(),
        hasLoot: true,
        heat,
        dispatchLevel: heat - 1,
        player: at(3, 1),
        cameras: [cameraAt(at(1, 1), ['E'])],
      };
      expect(step(state, wait).decisions.map((d) => d.chosen)).toEqual(['roadblock']);
    }
  });
});

describe('askText', () => {
  it('names the keys that work, and what the way back leads to', () => {
    expect(askText('retry', false)).toEqual({
      title: 'Restart from Block 1?',
      body: 'Press R or Enter to restart. Esc keeps driving.',
      confirm: 'Restart',
      cancel: 'Keep driving',
    });
    expect(askText('new', true)).toEqual({
      title: 'Start a new run?',
      body: 'Press N or Enter to start. Esc goes back.',
      confirm: 'New run',
      cancel: 'Go back',
    });
  });
});

describe('blockedText', () => {
  it('tells a closed exit from a wall', () => {
    const state = createGame(1);
    const exits = state.exits.map((e) => ({ ...e, blocked: true }));
    expect(blockedText({ ...state, exits }, exits[0]!.pos)).toBe('Closed');
    expect(blockedText(state, at(-1, 4))).toBe('Blocked');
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
      score: '1000, turns -160, heat -100',
    });
    expect(endText({ ...won, heat: 0 })).toMatchObject({ title: 'CLEAN GETAWAY', score: '1000, turns -160, no heat' });
    expect(endText({ ...won, turn: 90 })!.score).toBe('100 is the minimum');
  });

  it('gives the cause of a bust', () => {
    const state = { ...quiet(), patrols: [patrolOn('Unit 7', [[1, 4]])] };
    expect(endText(step(state, move('E')))).toEqual({
      escaped: false,
      title: 'BUSTED',
      cause: 'You drove into Cop 7.',
      score: 'Never drive into a cop, even one about to leave.',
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
    expect(endText(step({ ...quiet(), patrols: [near] }, wait))!.score).toMatch(/red sign on your cell/);
  });

  it('joins any number of cops and cameras into one sentence', () => {
    const cause = (...ids: string[]) => {
      const state = { ...quiet(), cameras: ['Cam A', 'Cam B'].map((id) => ({ ...cameraAt(at(1, 1), ['E']), id })) };
      const seen = ids.map((by) => ({
        turn: 3,
        kind: by.startsWith('Cam') ? ('camera_spotted' as const) : ('patrol_spotted' as const),
        text: '',
        by,
      }));
      const events: GameEvent[] = [...seen, { turn: 3, kind: 'busted', text: '', cause: 'heat' }];
      return endText({ ...state, status: 'busted', heat: 5, events })!.cause;
    };
    expect(cause('Cam A')).toBe('A camera saw you: heat 5 of 5.');
    expect(cause('Cam A', 'Cam B')).toBe('Two cameras saw you: heat 5 of 5.');
    expect(cause('Unit 7', 'Cam A', 'Cam B')).toBe('Cop 7 and two cameras saw you: heat 5 of 5.');
    expect(cause('Unit 12', 'Unit 7', 'Backup 1')).toBe('Cop 12, Cop 7 and Cop B saw you: heat 5 of 5.');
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
    expect(endText(over)!.cause).toMatch(/^(A camera and Cop 7|Cop 7 and a camera) saw you: heat 5 of 5\.$/);
    expect(endText(over)!.score).toMatch(/yellow box/);
    expect(bustCells(over)).toEqual([at(3, 1), at(5, 1), at(1, 1)]);
  });
});
