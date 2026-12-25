import type * as Phaser from 'phaser';
import type { Drawing } from './art';
import { COLORS, DENSITY, heavy, INK, sign } from './theme';
import { HEIGHT, WIDTH } from './view';

const LEFT = 54;
const FULL = WIDTH - 2 * LEFT;
const ROAD_Y = 366;
const LEGEND: readonly { drawing: Drawing; label: string }[] = [
  { drawing: 'you', label: 'You' },
  { drawing: 'package', label: 'Package' },
  { drawing: 'exit', label: 'Exit' },
  { drawing: 'closed', label: 'Closed exit' },
  { drawing: 'cop', label: 'Cop' },
  { drawing: 'noEntry', label: "Cop's next step:\nnever go there" },
  { drawing: 'camera', label: 'Camera' },
  { drawing: 'watched', label: 'Stop here and\nyou are seen' },
];

export function createTitle(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  const parts: Phaser.GameObjects.GameObject[] = [g];
  const text = (x: number, y: number, content: string, style: Phaser.Types.GameObjects.Text.TextStyle) => {
    const t = scene.add.text(x, y, content, style);
    parts.push(t);
    return t;
  };
  g.fillStyle(COLORS.ground).fillRect(0, 0, WIDTH, HEIGHT);

  g.fillStyle(COLORS.sign).fillRoundedRect(LEFT, 48, FULL, 288, 28);
  g.lineStyle(7, COLORS.paint).strokeRoundedRect(LEFT + 14, 62, FULL - 28, 260, 17);
  text(LEFT + 54, 66, 'GETAWAY GRID', heavy(118, INK.white));
  text(LEFT + 58, 212, 'Grab the package, then reach a green exit.', sign(32, INK.white));
  text(LEFT + 58, 258, "Touch a cop or hit heat 5 and you're busted.", sign(32, INK.white));
  parts.push(scene.add.image(WIDTH - LEFT - 150, 192, 'exit').setScale(2.1 / DENSITY).setAngle(90));

  g.fillStyle(COLORS.ink).fillRoundedRect(LEFT, ROAD_Y, FULL, 246, 22);
  g.fillStyle(COLORS.street).fillRoundedRect(LEFT + 12, ROAD_Y + 12, FULL - 24, 222, 12);
  const step = (FULL - 24) / LEGEND.length;
  LEGEND.forEach(({ drawing, label }, i) => {
    const x = LEFT + 12 + step * (i + 0.5);
    if (drawing === 'you') parts.push(scene.add.image(x, ROAD_Y + 86, 'youDisc').setScale(1.15 / DENSITY));
    parts.push(scene.add.image(x, ROAD_Y + 86, drawing).setScale(1.15 / DENSITY));
    if (drawing === 'cop') {
      for (const light of ['lightRed', 'lightBlue'] as const) {
        parts.push(scene.add.image(x, ROAD_Y + 86, light).setScale(1.15 / DENSITY));
      }
    }
    text(x, ROAD_Y + 152, label, { ...sign(20, INK.white), align: 'center' }).setOrigin(0.5, 0);
  });

  text(LEFT, 652, 'Arrows, WASD or click to move. Space waits a turn.', sign(26));
  text(LEFT, 706, '1   One smoke: hides you for 3 turns, counting this one.', sign(26));
  text(LEFT, 746, '2   One decoy: lures the nearest cop to a cell you pick.', sign(26));

  const start = { x: WIDTH - LEFT - 420, y: 650, width: 420, height: 138 };
  g.fillStyle(COLORS.ink).fillRoundedRect(start.x, start.y, start.width, start.height, 20);
  g.lineStyle(5, COLORS.ground).strokeRoundedRect(start.x + 9, start.y + 9, start.width - 18, start.height - 18, 13);
  const middle = start.x + start.width / 2;
  text(middle, start.y + 58, 'Start driving', heavy(44, INK.white)).setOrigin(0.5);
  text(middle, start.y + 103, 'Press any key or click', sign(22, INK.yellow)).setOrigin(0.5);

  return scene.add.container(0, 0, parts).setDepth(20);
}
