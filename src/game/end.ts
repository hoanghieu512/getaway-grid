import type * as Phaser from 'phaser';
import { BLOCKS_PER_RUN, type Run } from '../engine/run';
import { runEndText } from './copy';
import type { Button } from './input';
import { COLORS, heavy, INK, sign, type Motion } from './theme';
import { endButtons, endPanel } from './view';

const LABELS = { retry: 'R  Restart', new: 'N  New run' };
const DELAY_MS = 260;
const CAUSE_MARGIN = 40;

export class EndOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly cause: Phaser.GameObjects.Text;
  private readonly score: Phaser.GameObjects.Text;
  private readonly buttons: Phaser.GameObjects.Text[];
  private readonly scores: { label: Phaser.GameObjects.Text; score: Phaser.GameObjects.Text }[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly motion: Motion,
  ) {
    const line = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      scene.add.text(0, 0, '', { ...style, align: 'center' }).setOrigin(0.5);
    this.g = scene.add.graphics();
    this.title = line(heavy(58));
    this.cause = line(sign(28));
    this.score = line(sign(21));
    this.buttons = [line(sign(27, INK.white)), line(sign(27, INK.white))];
    this.scores = Array.from({ length: BLOCKS_PER_RUN + 2 }, () => ({ label: line(sign(18)), score: line(heavy(32)) }));
    const scores = this.scores.flatMap((s) => [s.label, s.score]);
    this.root = scene.add
      .container(0, 0, [this.g, this.title, this.cause, this.score, ...scores, ...this.buttons])
      .setDepth(10)
      .setVisible(false);
  }

  render(run: Run, shown: boolean, previousBest: number, hover: Button | null): void {
    const text = shown ? runEndText(run, previousBest) : null;
    if (!text) {
      this.scene.tweens.killTweensOf(this.root);
      this.root.setVisible(false);
      return;
    }
    const g = this.g;
    const { player } = run.game;
    const { x, y, width, height } = endPanel(player);
    const middle = x + width / 2;
    const ink = text.escaped ? INK.white : INK.ink;
    g.clear();
    g.fillStyle(COLORS.ink).fillRoundedRect(x, y, width, height, 24);
    g.fillStyle(text.escaped ? COLORS.sign : COLORS.stop).fillRoundedRect(x + 4, y + 4, width - 8, height - 8, 21);
    if (text.escaped) g.lineStyle(6, COLORS.paint).strokeRoundedRect(x + 15, y + 15, width - 30, height - 30, 13);
    else g.fillStyle(COLORS.paint).fillRoundedRect(x + 20, y + 20, width - 40, height - 40, 10);
    this.title.setPosition(middle, y + 58).setText(text.title).setColor(ink);
    this.cause.setPosition(middle, y + 105).setText(text.cause).setColor(ink);
    this.cause.setScale(Math.min(1, (width - 2 * CAUSE_MARGIN) / this.cause.width));
    this.score.setPosition(middle, y + 137).setText(text.detail).setColor(ink);
    text.scores.forEach((entry, i) => {
      const { label, score } = this.scores[i]!;
      const at = middle + (i - (text.scores.length - 1) / 2) * 140;
      const color = text.escaped && text.newBest && i === text.scores.length - 1 ? INK.yellow : ink;
      label.setPosition(at, y + 170).setText(entry.label).setColor(color);
      score.setPosition(at, y + 201).setText(entry.score).setColor(color);
    });
    endButtons(player).forEach((b, i) => {
      g.fillStyle(hover === b.id ? COLORS.buttonHover : COLORS.ink).fillRoundedRect(b.x, b.y, b.width, b.height, 14);
      g.lineStyle(4, COLORS.ground).strokeRoundedRect(b.x + 6, b.y + 6, b.width - 12, b.height - 12, 9);
      this.buttons[i]!.setPosition(b.x + b.width / 2, b.y + b.height / 2 + 4).setText(LABELS[b.id]);
    });
    this.show();
  }

  private show(): void {
    if (this.root.visible) return;
    this.root.setVisible(true).setAlpha(1);
    if (this.motion.matches) return;
    this.root.setAlpha(0);
    this.scene.tweens.add({ targets: this.root, alpha: 1, delay: DELAY_MS, duration: 180 });
  }
}
