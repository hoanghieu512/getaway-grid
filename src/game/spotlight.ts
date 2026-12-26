import type * as Phaser from 'phaser';
import { COLORS } from './theme';
import type { Rect } from './view';

const RIM = 6;

export interface Spotlight {
  shade: Rect[];
  rim: Rect[];
}

const cuts = (values: readonly number[], from: number, to: number): number[] =>
  [...new Set([from, to, ...values.filter((v) => v > from && v < to)])].sort((a, b) => a - b);

export function spotlight(area: Rect, holes: readonly Rect[]): Spotlight {
  const xs = cuts(holes.flatMap((h) => [h.x, h.x + h.width]), area.x, area.x + area.width);
  const ys = cuts(holes.flatMap((h) => [h.y, h.y + h.height]), area.y, area.y + area.height);
  const lit = (col: number, row: number): boolean => {
    const x = xs[col];
    const y = ys[row];
    if (x === undefined || y === undefined) return false;
    return holes.some((h) => x >= h.x && x < h.x + h.width && y >= h.y && y < h.y + h.height);
  };
  const shade: Rect[] = [];
  const rim: Rect[] = [];
  for (let row = 0; row < ys.length - 1; row++) {
    const y = ys[row]!;
    const height = ys[row + 1]! - y;
    let run: Rect | null = null;
    for (let col = 0; col < xs.length - 1; col++) {
      const x = xs[col]!;
      const width = xs[col + 1]! - x;
      if (!lit(col, row)) {
        if (run) run.width += width;
        else shade.push((run = { x, y, width, height }));
        continue;
      }
      run = null;
      const across = { x: x - RIM / 2, width: width + RIM, height: RIM };
      const along = { y: y - RIM / 2, width: RIM, height: height + RIM };
      if (!lit(col, row - 1)) rim.push({ ...across, y: y - RIM / 2 });
      if (!lit(col, row + 1)) rim.push({ ...across, y: y + height - RIM / 2 });
      if (!lit(col - 1, row)) rim.push({ ...along, x: x - RIM / 2 });
      if (!lit(col + 1, row)) rim.push({ ...along, x: x + width - RIM / 2 });
    }
  }
  return { shade, rim };
}

export function paintSpotlight(
  g: Phaser.GameObjects.Graphics,
  { shade, rim }: Spotlight,
  darkness: number,
  rimColor: number = COLORS.paint,
): void {
  g.fillStyle(COLORS.ink, darkness);
  for (const r of shade) g.fillRect(r.x, r.y, r.width, r.height);
  g.fillStyle(rimColor);
  for (const r of rim) g.fillRect(r.x, r.y, r.width, r.height);
}
