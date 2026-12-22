import type * as Phaser from 'phaser';
import { DELTA } from '../engine/geometry';
import type { Dir } from '../engine/types';
import { COLORS } from './theme';
import { PATROL_RADIUS, TILE } from './view';

type Graphics = Phaser.GameObjects.Graphics;

const HATCH_GAP = 12;

export function drawExit(g: Graphics, px: number, py: number, blocked: boolean): void {
  g.fillStyle(blocked ? COLORS.exitBlocked : COLORS.exit, 0.85).fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
}

export function drawSeal(g: Graphics, px: number, py: number): void {
  g.lineStyle(4, 0xffffff, 0.9);
  g.lineBetween(px + 14, py + 14, px + TILE - 14, py + TILE - 14);
  g.lineBetween(px + TILE - 14, py + 14, px + 14, py + TILE - 14);
}

/** The hatch and border keep watched cells readable without color vision. */
export function drawWatched(g: Graphics, px: number, py: number): void {
  g.fillStyle(COLORS.watched, 0.55).fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
  const size = TILE - 4;
  g.lineStyle(2, COLORS.hatch, 0.65);
  for (let c = HATCH_GAP; c < size * 2; c += HATCH_GAP) {
    const lo = Math.max(0, c - size);
    const hi = Math.min(c, size);
    g.lineBetween(px + 2 + lo, py + 2 + hi, px + 2 + hi, py + 2 + lo);
  }
  g.lineStyle(2, COLORS.hatch, 1).strokeRect(px + 2, py + 2, size, size);
}

export function drawSmoke(g: Graphics, px: number, py: number): void {
  g.fillStyle(COLORS.smoke, 0.6).fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
  g.fillStyle(COLORS.smokePuff, 0.5);
  g.fillCircle(px + 17, py + 39, 13);
  g.fillCircle(px + 32, py + 27, 17);
  g.fillCircle(px + 44, py + 40, 12);
}

export function drawPackage(g: Graphics, x: number, y: number): void {
  g.fillStyle(COLORS.loot);
  g.fillTriangle(x, y - 16, x + 14, y, x - 14, y);
  g.fillTriangle(x, y + 16, x + 14, y, x - 14, y);
}

export function drawCrew(g: Graphics, x: number, y: number, hasLoot: boolean): void {
  if (hasLoot) g.lineStyle(4, COLORS.loot).strokeCircle(x, y, 22);
  g.fillStyle(COLORS.crew).fillCircle(x, y, 17);
}

export function drawCamera(g: Graphics, x: number, y: number, facing: Dir): void {
  const d = DELTA[facing];
  g.fillStyle(COLORS.camera).fillRect(x - 10, y - 10, 20, 20);
  g.fillStyle(COLORS.camera, 0.9);
  g.fillTriangle(
    x + d.x * 28,
    y + d.y * 28,
    x + d.x * 10 + d.y * 9,
    y + d.y * 10 + d.x * 9,
    x + d.x * 10 - d.y * 9,
    y + d.y * 10 - d.x * 9,
  );
}

export function drawPatrol(
  g: Graphics,
  x: number,
  y: number,
  facing: Dir,
  radius = PATROL_RADIUS,
  detour = false,
): void {
  const d = DELTA[facing];
  g.fillStyle(COLORS.patrol).fillCircle(x, y, radius);
  g.lineStyle(2, COLORS.bg).strokeCircle(x, y, radius);
  if (detour) g.lineStyle(3, COLORS.detour).strokeCircle(x, y, radius + 3);
  g.fillStyle(0xffffff).fillCircle(x + d.x * radius * 0.47, y + d.y * radius * 0.47, 4);
}

/** Two tones, so the ring stays visible on top of a patrol body. */
export function drawNextRing(g: Graphics, x: number, y: number, radius: number): void {
  g.lineStyle(4, 0xffffff, 0.9).strokeCircle(x, y, radius);
  g.lineStyle(2, COLORS.patrol).strokeCircle(x, y, radius);
}
