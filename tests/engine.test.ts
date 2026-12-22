import { describe, expect, it } from 'vitest';
import { createGame, previewThreats, scoreOf, step } from '../src/engine/engine';
import { BLOCK_01 } from '../src/engine/levels';
import { MAX_SEED, parseSeed } from '../src/engine/rng';
import { visionMap } from '../src/engine/vision';
import type { GameState } from '../src/engine/types';

/** A game with no threats, so tests can add exactly the threats they need. */
function quiet(seed = 1): GameState {
  const s = createGame(seed);
  return { ...s, patrols: [], cameras: [] };
}

const move = (dir: 'N' | 'E' | 'S' | 'W') => ({ kind: 'move', dir }) as const;
const wait = { kind: 'wait' } as const;

/** Every object and array reachable from a value. */
function objectsIn(value: unknown, found = new Set<object>()): Set<object> {
  if (typeof value === 'object' && value !== null) {
    found.add(value);
    Object.values(value).forEach((v) => objectsIn(v, found));
  }
  return found;
}

const sharedObjects = (a: unknown, b: unknown) => {
  const theirs = objectsIn(b);
  return [...objectsIn(a)].filter((o) => theirs.has(o));
};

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

  it('shares no object with the level or with another game', () => {
    const level = structuredClone(BLOCK_01);
    const a = createGame(7, level);
    const b = createGame(7, level);
    expect(sharedObjects(a, level)).toEqual([]);
    expect(sharedObjects(b, level)).toEqual([]);
    expect(sharedObjects(a, b)).toEqual([]);
  });
});

describe('parseSeed', () => {
  it('accepts integers from 1 to MAX_SEED', () => {
    expect(MAX_SEED).toBe(4294967295);
    expect(parseSeed('1')).toBe(1);
    expect(parseSeed('4294967295')).toBe(MAX_SEED);
  });

  it('rejects everything else', () => {
    for (const raw of [null, '', 'abc', '0', '-3', '1.5', '4294967296', '1.7976931348623157e308', 'Infinity']) {
      expect(parseSeed(raw), String(raw)).toBeNull();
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
    expect(step(s, move('E')).turn).toBe(1);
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
    const busted = quiet();
    busted.status = 'busted';
    expect(step(busted, wait)).toBe(busted);
    expect(step(busted, move('E'))).toBe(busted);

    const s = quiet();
    s.player = { x: 4, y: 1 };
    s.hasLoot = true;
    const escaped = step(s, move('N'));
    expect(escaped.status).toBe('escaped');
    expect(step(escaped, wait)).toBe(escaped);
    expect(step(escaped, move('S'))).toBe(escaped);
  });

  it('escapes by waiting on an open exit but not on a sealed one', () => {
    const s = quiet();
    s.player = { x: 4, y: 0 };
    s.hasLoot = true;
    expect(step(s, wait).status).toBe('escaped');
    s.exits = s.exits.map((e) => (e.pos.y === 0 ? { ...e, blocked: true } : e));
    const n = step(s, wait);
    expect(n.status).toBe('playing');
    expect(n.turn).toBe(1);
  });

  it('resolves the escape before detection', () => {
    const s = quiet();
    s.player = { x: 4, y: 1 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['E', 'N'], index: 0, range: 4 }];
    expect(step(s, move('N')).heat).toBe(1);
    s.hasLoot = true;
    const n = step(s, move('N'));
    expect(n.status).toBe('escaped');
    expect(n.heat).toBe(0);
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
    s.tiles = s.tiles.map((row, y) => row.map((t, x) => (x === 4 && y === 2 ? 'wall' : t)));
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
    const n = step(s, move('N'));
    expect(n.status).toBe('busted');
    expect(n.events.at(-1)).toMatchObject({ kind: 'busted', by: 'Unit 12' });
  });

  it('swapping cells with a patrol is a bust before the patrol moves', () => {
    const s = quiet();
    s.player = { x: 1, y: 1 };
    s.patrols = [{ id: 'Unit 12', path: [{ x: 2, y: 1 }, { x: 1, y: 1 }], index: 0, range: 3 }];
    const n = step(s, move('E'));
    expect(n.status).toBe('busted');
    expect(n.player).toEqual({ x: 2, y: 1 });
    expect(n.patrols[0]!.index).toBe(0);
    expect(n.events.at(-1)).toMatchObject({ kind: 'busted', by: 'Unit 12' });
  });

  it('a patrol standing on the package busts the crew before it is taken', () => {
    const s = quiet();
    s.player = { x: 1, y: 2 };
    s.loot = { x: 1, y: 1 };
    s.patrols = [{ id: 'Unit 12', path: [{ x: 1, y: 1 }, { x: 2, y: 1 }], index: 0, range: 3 }];
    const n = step(s, move('N'));
    expect(n.status).toBe('busted');
    expect(n.hasLoot).toBe(false);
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

  it('max heat ends the run before the police director responds', () => {
    const s = quiet();
    s.heat = 4;
    s.player = { x: 5, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const n = step(s, move('S'));
    expect(n.status).toBe('busted');
    expect(n.dispatchLevel).toBe(0);
    expect(n.exits.filter((e) => e.blocked)).toEqual([]);
    expect(n.events.some((e) => e.kind === 'roadblock')).toBe(false);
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
    expect(n.turn).toBe(1);
    expect(n.player).toEqual({ x: 5, y: 4 });
    expect(n.status).toBe('playing');
    expect(n.heat).toBe(2);
    expect(n.dispatchLevel).toBe(1);
    expect(n.events.some((e) => e.kind === 'roadblock')).toBe(false);
  });

  it('answers both thresholds when one sighting jumps over them', () => {
    const s = quiet();
    s.dispatchThresholds = [1, 2];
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
    expect(n.dispatchLevel).toBe(2);
    expect(n.events.filter((e) => e.kind === 'roadblock')).toHaveLength(2);
    expect(n.exits.filter((e) => !e.blocked).map((e) => e.id)).toEqual(['E3']);
  });

  it('breaks a distance tie by map order', () => {
    const s = quiet();
    s.heat = 1;
    s.player = { x: 4, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 3, y: 3 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const n = step(s, move('E'));
    // (5,3) is 4 cells from both E1 (4,0) and E2 (8,4); E1 comes first on the map.
    expect(n.lastSeen).toEqual({ x: 5, y: 3 });
    expect(n.exits.filter((e) => e.blocked).map((e) => e.id)).toEqual(['E1']);
  });

  it('does not mutate the input state on a turn that places a roadblock', () => {
    const s = quiet();
    s.heat = 1;
    s.player = { x: 5, y: 3 };
    s.cameras = [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E'], index: 0, range: 3 }];
    const copy = structuredClone(s);
    const n = step(s, move('S'));
    expect(n.events.at(-1)!.kind).toBe('roadblock');
    expect(s).toEqual(copy);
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

  it('puts a patrol on the crew cell when waiting there is lethal', () => {
    const s = quiet();
    s.player = { x: 1, y: 1 };
    s.patrols = [{ id: 'Unit 12', path: [{ x: 2, y: 1 }, { x: 1, y: 1 }], index: 0, range: 3 }];
    const next = previewThreats(s).patrols[0]!;
    expect(next.path[next.index]).toEqual(s.player);
    expect(step(s, wait).status).toBe('busted');
  });
});
