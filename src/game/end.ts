import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import type { Button } from './input';
import { COLORS, TEXT } from './theme';
import { endButtons, endPanel, endSummary, TILE } from './view';

const DEPTH = 10;
const WRAP = 9 * TILE - 40;
const LABELS = { retry: 'Retry', new: 'New' };

export class EndOverlay {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly cause: Phaser.GameObjects.Text;
  private readonly stats: Phaser.GameObjects.Text;
  private readonly buttons: Phaser.GameObjects.Text[];

  constructor(scene: Phaser.Scene) {
    const line = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      scene.add
        .text(0, 0, '', { ...TEXT, align: 'center', ...style })
        .setOrigin(0.5)
        .setDepth(DEPTH);
    this.g = scene.add.graphics().setDepth(DEPTH);
    this.title = line({ fontSize: '44px', fontStyle: 'bold' });
    this.cause = line({ fontSize: '18px', wordWrap: { width: WRAP } });
    this.stats = line({ fontSize: '16px', lineSpacing: 6 });
    this.buttons = [line({ fontSize: '18px' }), line({ fontSize: '18px' })];
  }

  render(s: GameState, hover: Button | null): void {
    const summary = endSummary(s);
    const panel = endPanel(s.player);
    const middle = panel.x + panel.width / 2;
    this.g.clear();
    if (summary) {
      this.g.fillStyle(COLORS.bg).fillRect(panel.x, panel.y, panel.width, panel.height);
      this.g.lineStyle(2, COLORS.wallTop).strokeRect(panel.x, panel.y, panel.width, panel.height);
    }
    this.title.setPosition(middle, panel.y + 40).setText(summary?.title ?? '');
    this.title.setColor(summary?.escaped ? COLORS.good : COLORS.bad);
    this.cause.setPosition(middle, panel.y + 92).setText(summary?.cause ?? '');
    this.stats.setPosition(middle, panel.y + 136).setText(summary?.stats ?? '');
    endButtons(s.player).forEach((b, i) => {
      if (summary) {
        this.g.fillStyle(hover === b.id ? COLORS.buttonHover : COLORS.button).fillRect(b.x, b.y, b.width, b.height);
        this.g.lineStyle(1, COLORS.patrol).strokeRect(b.x, b.y, b.width, b.height);
      }
      this.buttons[i]!.setPosition(b.x + b.width / 2, b.y + b.height / 2).setText(summary ? LABELS[b.id] : '');
    });
  }
}
