import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import { COLORS, TEXT } from './theme';
import { BOARD_X, BOARD_Y, endSummary, TILE } from './view';

const DEPTH = 10;
const WIDTH = 9 * TILE;

export class EndOverlay {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly cause: Phaser.GameObjects.Text;
  private readonly stats: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    const line = (y: number, style: Phaser.Types.GameObjects.Text.TextStyle) =>
      scene.add
        .text(BOARD_X + WIDTH / 2, BOARD_Y + y, '', { ...TEXT, align: 'center', ...style })
        .setOrigin(0.5)
        .setDepth(DEPTH);
    this.g = scene.add.graphics().setDepth(DEPTH);
    this.title = line(182, { fontSize: '44px', fontStyle: 'bold' });
    this.cause = line(240, { fontSize: '18px', wordWrap: { width: WIDTH - 40 } });
    this.stats = line(308, { fontSize: '16px', lineSpacing: 6 });
  }

  render(s: GameState): void {
    const summary = endSummary(s);
    this.g.clear();
    if (summary) this.g.fillStyle(0x000000, 0.65).fillRect(BOARD_X, BOARD_Y + 150, WIDTH, 200);
    this.title.setText(summary?.title ?? '').setColor(summary?.escaped ? COLORS.good : COLORS.bad);
    this.cause.setText(summary?.cause ?? '');
    this.stats.setText(summary?.stats ?? '');
  }
}
