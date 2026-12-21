import { describe, expect, it } from 'vitest';
import { createGame, previewThreats, scoreOf, step } from '../src/engine/engine';
import { visionMap } from '../src/engine/vision';
import type { GameState } from '../src/engine/types';

/** A game with no threats, so tests can add exactly the threats they need. */
function quiet(seed = 1): GameState {
  const s = createGame(seed);
  return { ...s, patrols: [], cameras: [] };
}

const move = (dir: 'N' | 'E' | 'S' | 'W') => ({ kind: 'move', dir }) as const;
const wait = { kind: 'wait' } as const;

describe('createGame', () => {
  it('is deterministic for the same seed', () => {
    expect(createGame(42)).toEqual(createGame(42));
  });

  it('places loot on one of the level loot spots and the crew on the entry', () => {
    const spots = ['3,3', '7,6', '3,7'];
    for (let seed = 1; seed <= 30; seed++) {
      const s = createGame(seed);
      expect(spots).toContain(`${s.loot.x},${s.loot.y}`);
      expect(s.player).toEqual({ x: 0, y: 4 });
      expect(s.status).toBe('playing');
      expect(s.exits).toHaveLength(3);
    }
  });
});

describe('movement', () => {
  it('refuses to walk into a wall and returns the same state', () => {
    const s = quiet();
    expect(step(s, move('N'))).toBe(s);
  });

  it('refuses to leave the grid', () => {
    const s = quiet();
    expect(step(s, move('W'))).toBe(s);
  });

  it('wait advances the turn and the threats', () => {
    const s = createGame(3);
    const n = step(s, wait);
    expect(n.turn).toBe(1);
    expect(n.patrols[0]!.index).toBe((s.patrols[0]!.index + 1) % s.patrols[0]!.path.length);
    expect(n.cameras[0]!.index).toBe((s.cameras[0]!.index + 1) % s.cameras[0]!.dirs.length);
  });

  it('does not mutate the input state', () => {
    const s = createGame(3);
    const copy = structuredClone(s);
    step(s, move('E'));
    expect(s).toEqual(copy);
  });

  it('a blocked exit is not walkable', () => {
    const s = quiet();
    s.player = { x: 4, y: 1 };
    s.exits = s.exits.map((e) => (e.pos.y === 0 ? { ...e, blocked: true } : e));
    expect(step(s, move('N'))).toBe(s);
  });
});

describe('loot and escape', () => {
  it('picks up loot and logs it', () => {
    const s = quiet();
    s.loot = { x: 1, y: 4 };
    const n = step(s, move('E'));
    expect(n.hasLoot).toBe(true);
    expect(n.events.at(-1)!.kind).toBe('loot_taken');
  });

  it('escapes through an open exit only when carrying loot', () => {
    const s = quiet();
    s.player = { x: 4, y: 1 };
    expect(step(s, move('N')).status).toBe('playing');
    s.hasLoot = true;
    const n = step(s, move('N'));
    expect(n.status).toBe('escaped');
    expect(scoreOf(n)).toBeGreaterThan(0);
  });

  it('ignores actions after the run is over', () => {
    const s = quiet();
    s.status = 'busted';
    expect(step(s, wait)).toBe(s);
  });
});

describe('detection and heat', () => {
  it('a camera that turns onto the crew adds 1 heat and logs evidence', () => {
    const s = quiet();
    s.player = { x: 5, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const n = step(s, move('S'));
    expect(n.heat).toBe(1);
    expect(n.lastSeen).toEqual({ x: 5, y: 4 });
    expect(n.events.some((e) => e.kind === 'camera_spotted' && e.by === 'Cam A')).toBe(true);
  });

  it('walls block a camera line of sight', () => {
    const s = quiet();
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N'], index: 0, range: 5 }];
    const seen = visionMap(s.tiles, s.patrols, s.cameras);
    expect(seen.has('4,0')).toBe(true);
    s.tiles[2]![4] = 'wall';
    const blocked = visionMap(s.tiles, s.patrols, s.cameras);
    expect(blocked.has('4,3')).toBe(true);
    expect(blocked.has('4,1')).toBe(false);
  });

  it('a patrol that sees the crew adds 2 heat', () => {
    const s = quiet();
    s.player = { x: 1, y: 2 };
    s.patrols = [
      {
        id: 'Unit 12',
        path: [
          { x: 5, y: 1 },
          { x: 4, y: 1 },
          { x: 3, y: 1 },
          { x: 2, y: 1 },
        ],
        index: 1,
        range: 3,
      },
    ];
    const n = step(s, move('N'));
    expect(n.heat).toBe(2);
    expect(n.events.some((e) => e.kind === 'patrol_spotted')).toBe(true);
  });

  it('walking into a patrol is a bust', () => {
    const s = quiet();
    s.player = { x: 1, y: 2 };
    s.patrols = [{ id: 'Unit 12', path: [{ x: 1, y: 1 }, { x: 2, y: 1 }], index: 0, range: 3 }];
    expect(step(s, move('N')).status).toBe('busted');
  });

  it('a patrol stepping onto the crew is a bust', () => {
    const s = quiet();
    s.player = { x: 1, y: 1 };
    s.patrols = [{ id: 'Unit 12', path: [{ x: 2, y: 1 }, { x: 1, y: 1 }], index: 0, range: 3 }];
    expect(step(s, wait).status).toBe('busted');
  });

  it('reaching max heat is a bust', () => {
    const s = quiet();
    s.heat = 4;
    s.dispatchLevel = 2;
    s.player = { x: 5, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const n = step(s, move('S'));
    expect(n.heat).toBe(5);
    expect(n.status).toBe('busted');
  });
});

describe('police director', () => {
  it('seals the exit nearest the last sighting when heat crosses a threshold', () => {
    const s = quiet();
    s.heat = 1;
    s.player = { x: 5, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const n = step(s, move('S'));
    expect(n.heat).toBe(2);
    const sealed = n.exits.filter((e) => e.blocked);
    expect(sealed.map((e) => e.pos)).toEqual([{ x: 8, y: 4 }]);
    expect(n.events.at(-1)!.kind).toBe('roadblock');
    expect(n.dispatchLevel).toBe(1);
  });

  it('never seals the last open exit', () => {
    const s = quiet();
    s.heat = 1;
    s.exits = s.exits.map((e, i) => ({ ...e, blocked: i > 0 }));
    s.player = { x: 5, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const n = step(s, move('S'));
    expect(n.exits.filter((e) => !e.blocked)).toHaveLength(1);
  });
});

describe('previewThreats', () => {
  it('shows where threats will be after the next step', () => {
    const s = createGame(9);
    const p = previewThreats(s);
    const n = step(s, wait);
    expect(p.patrols).toEqual(n.patrols);
    expect(p.cameras).toEqual(n.cameras);
  });
});
