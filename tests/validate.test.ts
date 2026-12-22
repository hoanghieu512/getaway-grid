import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine/engine';
import { BLOCK_01, type LevelDef } from '../src/engine/levels';
import { validateLevel } from '../src/engine/validate';

/** BLOCK_01 with fields replaced by unchecked values, so tests can pass malformed data. */
const broken = (changes: Record<string, unknown>) => ({ ...structuredClone(BLOCK_01), ...changes }) as LevelDef;

const patrol = (changes: Record<string, unknown>) => ({
  id: 'P',
  waypoints: [
    { x: 1, y: 1 },
    { x: 3, y: 1 },
  ],
  mode: 'pingpong',
  range: 1,
  ...changes,
});

const camera = (changes: Record<string, unknown>) => ({
  id: 'C',
  pos: { x: 4, y: 4 },
  dirs: ['N'],
  range: 1,
  ...changes,
});

const withPatrol = (changes: Record<string, unknown>) => broken({ patrols: [patrol(changes)] });
const withCamera = (changes: Record<string, unknown>) => broken({ cameras: [camera(changes)] });
const route = (...cells: [number, number][]) => withPatrol({ waypoints: cells.map(([x, y]) => ({ x, y })) });

const CASES: [string, LevelDef, RegExp][] = [
  ['a missing level', null as unknown as LevelDef, /level must be an object/],
  ['an empty object', {} as LevelDef, /map must be a non-empty list/],
  ['an empty map', broken({ map: [] }), /map must be a non-empty list/],
  ['an empty row', broken({ map: [''] }), /rectangular/],
  ['a ragged map', broken({ map: ['S.LE', '##'] }), /rectangular/],
  ['a row that is not a string', broken({ map: ['S.LE', 7] }), /rows must be strings/],
  ['an unknown character', broken({ map: ['S.LEx'] }), /unknown map character "x" at 4,0/],
  ['no start', broken({ map: ['..LE'] }), /exactly one S, found 0/],
  ['two starts', broken({ map: ['SSLE'] }), /exactly one S, found 2/],
  ['no loot spot', broken({ map: ['S..E'] }), /at least one L/],
  ['no exit', broken({ map: ['S.L.'] }), /at least one E/],
  ['patrols that are not a list', broken({ patrols: {} }), /patrols must be a list/],
  ['a null patrol', broken({ patrols: [null] }), /patrol 0 must be an object/],
  ['an unknown route mode', withPatrol({ mode: 'bounce' }), /mode must be loop or pingpong/],
  ['missing waypoints', withPatrol({ waypoints: undefined }), /waypoints/],
  ['an empty route', withPatrol({ waypoints: [] }), /waypoints/],
  ['a null waypoint', withPatrol({ waypoints: [null] }), /waypoints/],
  ['a fractional waypoint', route([1, 1], [2.5, 1]), /integer x and y/],
  ['a one-waypoint loop', withPatrol({ waypoints: [{ x: 1, y: 1 }], mode: 'loop' }), /at least 2 cells/],
  ['a one-waypoint pingpong', route([1, 1]), /at least 2 cells/],
  ['a waypoint outside the grid', route([1, 1], [1e9, 1]), /outside the grid/],
  ['a diagonal segment', route([1, 1], [2, 2]), /not orthogonal neighbours/],
  [
    'a diagonal loop wrap',
    withPatrol({
      mode: 'loop',
      waypoints: [
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 3, y: 3 },
      ],
    }),
    /not orthogonal neighbours/,
  ],
  ['a route through a wall', route([1, 2], [4, 2]), /path cell 2,2 is a wall/],
  ['cameras that are not a list', broken({ cameras: undefined }), /cameras must be a list/],
  ['a null camera', broken({ cameras: [null] }), /camera 0 must be an object/],
  ['a camera outside the grid', withCamera({ pos: { x: 9, y: 0 } }), /C must be inside the grid/],
  ['a camera without a position', withCamera({ pos: undefined }), /C must be inside the grid/],
  ['a camera without directions', withCamera({ dirs: [] }), /non-empty dirs list/],
  ['an unknown direction', withCamera({ dirs: ['X'] }), /unknown direction/],
  ['a zero patrol range', withPatrol({ range: 0 }), /P range must be a positive integer/],
  ['a fractional camera range', withCamera({ range: 1.5 }), /C range must be a positive integer/],
  ['a missing id', withCamera({ id: undefined }), /non-empty string id/],
  ['a camera named like a patrol', withCamera({ id: 'Unit 12' }), /duplicate id "Unit 12"/],
  ['two patrols with one id', broken({ patrols: [patrol({}), patrol({})] }), /duplicate id "P"/],
  ['a patrol with the backup id', withPatrol({ id: 'Backup 1' }), /id "Backup 1" is reserved/],
  ['a camera with the backup id', withCamera({ id: 'Backup 1' }), /id "Backup 1" is reserved/],
  ['a zero max heat', broken({ maxHeat: 0 }), /maxHeat/],
  ['a fractional max heat', broken({ maxHeat: 2.5 }), /maxHeat/],
  ['thresholds that are not a list', broken({ dispatchThresholds: 2 }), /dispatchThresholds/],
  ['repeated thresholds', broken({ dispatchThresholds: [2, 2] }), /dispatchThresholds/],
  ['falling thresholds', broken({ dispatchThresholds: [4, 2] }), /dispatchThresholds/],
  ['a zero threshold', broken({ dispatchThresholds: [0] }), /dispatchThresholds/],
  ['a hole in the thresholds', broken({ dispatchThresholds: new Array(1) }), /dispatchThresholds/],
];

describe('validateLevel', () => {
  it('accepts BLOCK_01 and a level without threats or thresholds', () => {
    expect(validateLevel(BLOCK_01)).toEqual([]);
    expect(validateLevel(broken({ patrols: [], cameras: [], dispatchThresholds: [] }))).toEqual([]);
  });

  it.each(CASES)('reports %s', (_, level, problem) => {
    expect(validateLevel(level)).toContainEqual(expect.stringMatching(problem));
    expect(() => createGame(1, level)).toThrow(/^Invalid level/);
    expect(() => createGame(1, level)).toThrow(problem);
  });

  it('lists every problem in the error from createGame', () => {
    const level = broken({ maxHeat: 0, dispatchThresholds: [0] });
    expect(validateLevel(level)).toHaveLength(2);
    expect(() => createGame(1, level)).toThrow(/maxHeat.*dispatchThresholds/);
  });
});
