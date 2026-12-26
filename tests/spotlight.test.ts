import { describe, expect, it } from 'vitest';
import { spotlight } from '../src/game/spotlight';
import type { Rect } from '../src/game/view';

const area: Rect = { x: 0, y: 0, width: 100, height: 100 };
const box = (x: number, y: number, size = 20): Rect => ({ x, y, width: size, height: size });
const inside = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

describe('spotlight', () => {
  it('shades every point outside the holes exactly once and none inside', () => {
    const holes = [box(10, 10), box(30, 10), box(60, 55), box(50, 50)];
    const { shade } = spotlight(area, holes);
    for (let x = 0.5; x < 100; x += 3) {
      for (let y = 0.5; y < 100; y += 3) {
        const covers = shade.filter((r) => inside(r, x, y)).length;
        expect(covers, `${x},${y}`).toBe(holes.some((h) => inside(h, x, y)) ? 0 : 1);
      }
    }
  });

  it('draws the rim around touching holes, not between them', () => {
    const { rim } = spotlight(area, [box(10, 10), box(30, 10)]);
    expect(rim.some((r) => inside(r, 30, 20))).toBe(false);
    expect(rim.some((r) => inside(r, 10, 20))).toBe(true);
    expect(rim.some((r) => inside(r, 50, 20))).toBe(true);
  });

  it('shades the whole area without holes', () => {
    expect(spotlight(area, [])).toEqual({ shade: [area], rim: [] });
  });
});
