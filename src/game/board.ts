import type * as Phaser from 'phaser';
import { decoyResponder, legalDecoyTargets } from '../engine/engine';
import { eq } from '../engine/geometry';
import type { GameState, Vec } from '../engine/types';
import { cameraFacing, patrolFacing } from '../engine/vision';
import type { Mode } from './input';
import {
  drawCamera,
  drawCrew,
  drawExit,
  drawNextRing,
  drawPackage,
  drawPatrol,
  drawSeal,
  drawSmoke,
  drawWatched,
} from './symbols';
import { COLORS, TEXT } from './theme';
import { cellCenter, cellCorner, dangerCells, patrolPlacements, previewFor, ringRadii, TILE } from './view';

export class Board {
  private readonly g: Phaser.GameObjects.Graphics;
  private smokeLabels: Phaser.GameObjects.Text[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics();
  }

  render(s: GameState, mode: Mode): void {
    const g = this.g;
    const playing = s.status === 'playing';
    const preview = previewFor(s, mode);
    g.clear();

    this.drawTiles(s);
    for (const e of s.exits) {
      const at = cellCorner(e.pos);
      drawExit(g, at.x, at.y, e.blocked);
    }
    for (const cell of s.smoke.flatMap((cloud) => cloud.cells)) {
      const at = cellCorner(cell);
      drawSmoke(g, at.x, at.y);
    }
    for (const cell of dangerCells(s, preview)) {
      const at = cellCorner(cell);
      drawWatched(g, at.x, at.y);
    }
    // Drawn after the tint so a sealed exit stays marked.
    for (const e of s.exits.filter((exit) => exit.blocked)) {
      const at = cellCorner(e.pos);
      drawSeal(g, at.x, at.y);
    }
    if (mode.kind === 'aim') this.drawTargets(legalDecoyTargets(s));

    if (!s.hasLoot) {
      const c = cellCenter(s.loot);
      drawPackage(g, c.x, c.y);
    }

    s.cameras.forEach((cam, i) => {
      const c = cellCenter(cam.pos);
      drawCamera(g, c.x, c.y, cameraFacing(playing ? preview.cameras[i]! : cam));
    });

    if (playing) {
      s.patrols.forEach((p, i) => {
        const now = cellCenter(p.pos);
        const next = cellCenter(preview.patrols[i]!.pos);
        g.lineStyle(3, COLORS.patrol, 0.7).lineBetween(now.x, now.y, next.x, next.y);
      });
    }

    const pc = cellCenter(s.player);
    drawCrew(g, pc.x, pc.y, s.hasLoot);

    const placements = patrolPlacements(s.patrols, s.player);
    s.patrols.forEach((p, i) => {
      const c = cellCenter(p.pos);
      const { offset, radius } = placements[i]!;
      drawPatrol(g, c.x + offset.x, c.y + offset.y, patrolFacing(p), radius, p.detour.length > 0);
    });

    if (mode.kind === 'aim') {
      const id = decoyResponder(s, mode.cursor);
      const i = s.patrols.findIndex((p) => p.id === id);
      if (i >= 0) {
        const c = cellCenter(s.patrols[i]!.pos);
        const { offset, radius } = placements[i]!;
        this.drawResponder({ x: c.x + offset.x, y: c.y + offset.y }, radius + 10);
      }
    }

    if (playing) {
      const radii = ringRadii(s.patrols, preview.patrols);
      preview.patrols.forEach((p, i) => {
        const c = cellCenter(p.pos);
        drawNextRing(g, c.x, c.y, radii[i]!);
      });
      // Drawn after the crew, which would otherwise hide a lethal landing marker.
      if (preview.patrols.some((p) => eq(p.pos, s.player))) {
        g.lineStyle(6, 0xffffff).strokeCircle(pc.x, pc.y, 27);
        g.lineStyle(3, COLORS.patrol).strokeCircle(pc.x, pc.y, 27);
      }
    }

    if (mode.kind === 'aim') this.drawCursor(cellCorner(mode.cursor));
    this.labelSmoke(s);
  }

  private drawTiles(s: GameState): void {
    const g = this.g;
    s.tiles.forEach((row, y) => {
      row.forEach((t, x) => {
        const at = cellCorner({ x, y });
        if (t === 'wall') {
          g.fillStyle(COLORS.wall).fillRect(at.x, at.y, TILE, TILE);
          g.lineStyle(1, COLORS.wallEdge).strokeRect(at.x + 0.5, at.y + 0.5, TILE - 1, TILE - 1);
        } else {
          g.fillStyle(t === 'start' ? COLORS.start : COLORS.street).fillRect(at.x + 1, at.y + 1, TILE - 2, TILE - 2);
        }
      });
    });
  }

  private drawTargets(targets: readonly Vec[]): void {
    for (const target of targets) {
      const at = cellCorner(target);
      this.g.fillStyle(COLORS.aim, 0.12).fillRect(at.x + 5, at.y + 5, TILE - 10, TILE - 10);
      this.g.lineStyle(2, COLORS.aim, 0.9).strokeRect(at.x + 5, at.y + 5, TILE - 10, TILE - 10);
    }
  }

  private drawCursor(at: Vec): void {
    this.g.lineStyle(5, 0xffffff).strokeRect(at.x + 2, at.y + 2, TILE - 4, TILE - 4);
    this.g.lineStyle(2, COLORS.aim).strokeRect(at.x + 2, at.y + 2, TILE - 4, TILE - 4);
  }

  private drawResponder(center: Vec, half: number): void {
    const g = this.g;
    const arm = half / 2;
    g.lineStyle(4, COLORS.responder);
    for (const sx of [1, -1]) {
      for (const sy of [1, -1]) {
        const x = center.x - sx * half;
        const y = center.y - sy * half;
        g.lineBetween(x, y, x + sx * arm, y);
        g.lineBetween(x, y, x, y + sy * arm);
      }
    }
  }

  private labelSmoke(s: GameState): void {
    for (const label of this.smokeLabels) label.destroy();
    this.smokeLabels = s.smoke.flatMap((cloud) =>
      cloud.cells.map((cell) => {
        const at = cellCorner(cell);
        return this.scene.add.text(at.x + 5, at.y + 3, String(cloud.turnsLeft), {
          ...TEXT,
          fontSize: '14px',
          fontStyle: 'bold',
          stroke: '#0d0f14',
          strokeThickness: 4,
        });
      }),
    );
  }
}
