import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import { endText } from './copy';
import type { Button } from './input';
import { COLORS, heavy, INK, sign } from './theme';
import { endButtons, endPanel } from './view';

const LABELS = { retry: 'Retry', new: 'New run' };
const DELAY_MS = 260;

export class EndOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly cause: Phaser.GameObjects.Text;
  private readonly score: Phaser.GameObjects.Text;
  private readonly buttons: Phaser.GameObjects.Text[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly calm: boolean,
  ) {
    const line = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      scene.add.text(0, 0, '', { ...style, align: 'center' }).setOrigin(0.5);
    this.g = scene.add.graphics();
    this.title = line(heavy(78));
    this.cause = line(sign(32));
    this.score = line(sign(23));
    this.buttons = [line(sign(27, INK.white)), line(sign(27, INK.white))];
    this.root = scene.add
      .container(0, 0, [this.g, this.title, this.cause, this.score, ...this.buttons])
      .setDepth(10)
      .setVisible(false);
  }

  render(s: GameState, hover: Button | null): void {
    const text = endText(s);
    if (!text) {
      this.scene.tweens.killTweensOf(this.root);
      this.root.setVisible(false);
      return;
    }
    const g = this.g;
    const { x, y, width, height } = endPanel(s.player);
    const middle = x + width / 2;
    const ink = text.escaped ? INK.white : INK.ink;
    g.clear();
    g.fillStyle(COLORS.ink).fillRoundedRect(x, y, width, height, 24);
    g.fillStyle(text.escaped ? COLORS.sign : COLORS.stop).fillRoundedRect(x + 4, y + 4, width - 8, height - 8, 21);
    if (text.escaped) g.lineStyle(6, COLORS.paint).strokeRoundedRect(x + 15, y + 15, width - 30, height - 30, 13);
    else g.fillStyle(COLORS.paint).fillRoundedRect(x + 20, y + 20, width - 40, height - 40, 10);
    this.title.setPosition(middle, y + 78).setText(text.title).setColor(ink);
    this.cause.setPosition(middle, y + 146).setText(text.cause).setColor(ink);
    this.score.setPosition(middle, y + 190).setText(text.score).setColor(ink);
    endButtons(s.player).forEach((b, i) => {
      g.fillStyle(hover === b.id ? COLORS.buttonHover : COLORS.ink).fillRoundedRect(b.x, b.y, b.width, b.height, 14);
      g.lineStyle(4, COLORS.ground).strokeRoundedRect(b.x + 6, b.y + 6, b.width - 12, b.height - 12, 9);
      this.buttons[i]!.setPosition(b.x + b.width / 2, b.y + b.height / 2 + 4).setText(LABELS[b.id]);
    });
    this.show();
  }

  private show(): void {
    if (this.root.visible) return;
    this.root.setVisible(true).setAlpha(1);
    if (this.calm) return;
    this.root.setAlpha(0);
    this.scene.tweens.add({ targets: this.root, alpha: 1, delay: DELAY_MS, duration: 180 });
  }
}
