import type { Dir, Vec } from './types';

/**
 * A hand-made block. Legend:
 *   #  wall / building (blocks movement and line of sight)
 *   .  street
 *   S  crew entry point (walkable)
 *   E  getaway exit
 *   L  possible loot spot (street); the seed picks one
 */
export interface LevelDef {
  name: string;
  map: string[];
  patrols: { id: string; waypoints: Vec[]; mode: 'loop' | 'pingpong'; range: number }[];
  cameras: { id: string; pos: Vec; dirs: Dir[]; range: number }[];
  maxHeat: number;
  /** Heat levels at which the police director dispatches a roadblock. */
  dispatchThresholds: number[];
}

export const BLOCK_01: LevelDef = {
  name: 'Harbor Block',
  map: [
    '####E####',
    '#.......#',
    '#.##.##.#',
    '#.#L..#.#',
    'S...#...E',
    '#.#...#.#',
    '#.##.##L#',
    '#..L....#',
    '####E####',
  ],
  patrols: [
    {
      id: 'Unit 12',
      waypoints: [
        { x: 1, y: 1 },
        { x: 7, y: 1 },
        { x: 7, y: 7 },
        { x: 1, y: 7 },
      ],
      mode: 'loop',
      range: 3,
    },
    {
      id: 'Unit 7',
      waypoints: [
        { x: 3, y: 5 },
        { x: 5, y: 5 },
      ],
      mode: 'pingpong',
      range: 2,
    },
  ],
  cameras: [{ id: 'Cam A', pos: { x: 4, y: 4 }, dirs: ['N', 'E', 'S', 'W'], range: 3 }],
  maxHeat: 5,
  dispatchThresholds: [2, 4],
};
