import type * as Phaser from 'phaser';
import {
  drawCamera,
  drawCrew,
  drawDeadly,
  drawExit,
  drawNextRing,
  drawPackage,
  drawPatrol,
  drawSeal,
  drawWatched,
} from './symbols';
import { COLORS, TEXT } from './theme';
import { RING_RADIUS, TILE } from './view';

const DEPTH = 20;
const WIDTH = 960;
const HEIGHT = 640;
const COLUMNS = [180, 380, 580, 780] as const;
const ROW_1 = 210;
const ROW_2 = 328;

/** The legend uses the board's own symbols, so it cannot drift from what it explains. */
export function createTitle(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  g.fillStyle(COLORS.bg).fillRect(0, 0, WIDTH, HEIGHT);
  const text = (x: number, y: number, content: string, style: Phaser.Types.GameObjects.Text.TextStyle) =>
    scene.add.text(x, y, content, { ...TEXT, align: 'center', ...style }).setOrigin(0.5);
  // Anchored at the top, so that a second line grows downwards, away from the symbol.
  const label = (x: number, y: number, content: string) =>
    text(x, y + 40, content, { fontSize: '14px', color: COLORS.dim }).setOrigin(0.5, 0);
  const half = TILE / 2;
  const [first, second, third, fourth] = COLUMNS;

  drawCrew(g, first, ROW_1, false);
  drawPackage(g, second, ROW_1);
  g.lineStyle(3, COLORS.patrol, 0.7).lineBetween(third - half, ROW_1, third + half, ROW_1);
  drawPatrol(g, third - half, ROW_1, 'E');
  drawNextRing(g, third + half, ROW_1, RING_RADIUS);
  drawCamera(g, fourth, ROW_1, 'E');
  drawWatched(g, first - half, ROW_2 - half);
  drawExit(g, second - half, ROW_2 - half, false);
  drawExit(g, third - half, ROW_2 - half, true);
  drawSeal(g, third - half, ROW_2 - half);
  drawDeadly(g, fourth - half, ROW_2 - half);

  return scene.add
    .container(0, 0, [
      g,
      text(WIDTH / 2, 62, 'GETAWAY GRID', { fontSize: '48px', fontStyle: 'bold' }),
      text(WIDTH / 2, 116, 'Grab the package, then reach a green exit.', { fontSize: '20px' }),
      text(WIDTH / 2, 146, "Touch a cop or hit heat 5 and you're busted.", { fontSize: '20px' }),
      label(first, ROW_1, 'You'),
      label(second, ROW_1, 'Package'),
      label(third, ROW_1, 'Cop, next step\n(both deadly)'),
      label(fourth, ROW_1, 'Camera'),
      label(first, ROW_2, 'Seen here: heat up'),
      label(second, ROW_2, 'Exit'),
      label(third, ROW_2, 'Closed exit'),
      label(fourth, ROW_2, 'Never step here'),
      text(WIDTH / 2, 434, 'Arrows, WASD or click to move. Space waits.', { fontSize: '16px' }),
      text(
        WIDTH / 2,
        488,
        '1 Smoke x1: hides you for 3 turns\n2 Decoy x1: lures the nearest cop to a cell you pick',
        { fontSize: '16px', align: 'left', lineSpacing: 8 },
      ),
      text(WIDTH / 2, 566, 'Press any key or click to start', { fontSize: '22px', color: COLORS.gold }),
    ])
    .setDepth(DEPTH);
}
