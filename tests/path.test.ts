import { describe, expect, it } from 'vitest';
import { shortestPath } from '../src/engine/path';
import { at, levelOf, quiet } from './helpers';

describe('shortestPath', () => {
  const { tiles } = quiet();

  it('excludes the start, includes the target and is empty when they are equal', () => {
    expect(shortestPath(tiles, at(1, 1), at(3, 1))).toEqual([at(2, 1), at(3, 1)]);
    expect(shortestPath(tiles, at(1, 1), at(1, 1))).toEqual([]);
  });

  it('tries neighbours in the order N, E, S, W', () => {
    const open = quiet(levelOf('S..', '...', 'ELE')).tiles;
    expect(shortestPath(open, at(1, 1), at(0, 0))).toEqual([at(1, 0), at(0, 0)]);
    expect(shortestPath(open, at(0, 1), at(1, 0))).toEqual([at(0, 0), at(1, 0)]);
    expect(shortestPath(open, at(1, 0), at(0, 1))).toEqual([at(1, 1), at(0, 1)]);
  });

  it('walks over the entry cell but never onto a wall, off the grid or onto an exit', () => {
    expect(shortestPath(tiles, at(1, 4), at(0, 4))).toEqual([at(0, 4)]);
    expect(shortestPath(tiles, at(1, 4), at(0, 3))).toBeNull();
    expect(shortestPath(tiles, at(1, 4), at(-1, 4))).toBeNull();
    expect(shortestPath(tiles, at(4, 1), at(4, 0))).toBeNull();
    const blockedByExit = quiet(levelOf('S.E.L')).tiles;
    expect(shortestPath(blockedByExit, at(0, 0), at(4, 0))).toBeNull();
  });

  it('may use the one extra exit cell it is given, and no other', () => {
    expect(shortestPath(tiles, at(4, 1), at(4, 0), at(4, 0))).toEqual([at(4, 0)]);
    expect(shortestPath(tiles, at(4, 1), at(4, 0), at(8, 4))).toBeNull();
    expect(shortestPath(tiles, at(4, 0), at(4, 2))).toEqual([at(4, 1), at(4, 2)]);
  });
});
