import type * as Phaser from 'phaser';
import type { Drawing } from './art';
import { COLORS, DENSITY, heavy, INK, sign } from './theme';
import { HEIGHT, WIDTH } from './view';

const LEFT = 54;
const FULL = WIDTH - 2 * LEFT;
const ROAD_Y = 432;
const ROAD_HEIGHT = 168;
const ROUTE: readonly { drawing: Drawing; label: string; angle: number }[] = [
  { drawing: 'you', label: 'You', angle: 90 },
  { drawing: 'package', label: 'Package', angle: 0 },
  { drawing: 'exit', label: 'Exit', angle: 90 },
];

export function createTitle(scene: Phaser.Scene, best: number, badSeed: boolean): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  const parts: Phaser.GameObjects.GameObject[] = [g];
  const text = (x: number, y: number, content: string, style: Phaser.Types.GameObjects.Text.TextStyle) => {
    const t = scene.add.text(x, y, content, style);
    parts.push(t);
    return t;
  };
  g.fillStyle(COLORS.ground).fillRect(0, 0, WIDTH, HEIGHT);

  g.fillStyle(COLORS.sign).fillRoundedRect(LEFT, 110, FULL, 270, 28);
  g.lineStyle(7, COLORS.paint).strokeRoundedRect(LEFT + 14, 124, FULL - 28, 242, 17);
  text(WIDTH / 2, 218, 'GETAWAY GRID', heavy(134, INK.white)).setOrigin(0.5);
  text(WIDTH / 2, 314, 'Three blocks. Grab each package and escape before the cops catch you.', sign(36, INK.white)).setOrigin(0.5);

  const roadMiddle = ROAD_Y + ROAD_HEIGHT / 2;
  g.fillStyle(COLORS.street).fillRect(0, ROAD_Y, WIDTH, ROAD_HEIGHT);
  g.fillStyle(COLORS.ink).fillRect(0, ROAD_Y, WIDTH, 8).fillRect(0, ROAD_Y + ROAD_HEIGHT - 8, WIDTH, 8);
  g.fillStyle(COLORS.paint, 0.5);
  const stops = ROUTE.map((_, i) => WIDTH / 2 + (i - 1) * 420);
  for (let x = 40; x < WIDTH; x += 70) {
    if (stops.every((stop) => Math.abs(x - stop) > 90)) g.fillRect(x - 20, roadMiddle - 19, 40, 6);
  }
  ROUTE.forEach(({ drawing, label, angle }, i) => {
    const x = stops[i]!;
    parts.push(scene.add.image(x, roadMiddle - 16, drawing).setScale(1.15 / DENSITY).setAngle(angle));
    text(x, ROAD_Y + ROAD_HEIGHT - 28, label, sign(22, INK.white)).setOrigin(0.5);
  });

  const start = { x: WIDTH / 2 - 210, y: 652, width: 420, height: 138 };
  g.fillStyle(COLORS.ink).fillRoundedRect(start.x, start.y, start.width, start.height, 20);
  g.lineStyle(5, COLORS.ground).strokeRoundedRect(start.x + 9, start.y + 9, start.width - 18, start.height - 18, 13);
  const middle = start.x + start.width / 2;
  text(middle, start.y + 58, 'Start driving', heavy(44, INK.white)).setOrigin(0.5);
  text(middle, start.y + 103, 'Press any key or click', sign(22, INK.yellow)).setOrigin(0.5);

  if (badSeed) text(middle, 822, 'That seed is not valid. Here is a new run.', sign(26)).setOrigin(0.5);
  if (best > 0) text(middle, badSeed ? 862 : 842, `Best run: ${best}`, sign(26)).setOrigin(0.5);

  return scene.add.container(0, 0, parts).setDepth(20);
}
