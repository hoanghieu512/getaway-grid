import type * as Phaser from 'phaser';
import { canPick, PICKS, type StopPick, type Run } from '../engine/run';
import type { Drawing } from './art';
import { stopText } from './copy';
import type { Button } from './input';
import { COLORS, DENSITY, heavy, INK, sign, type Motion } from './theme';
import { endPanel, pickButtons } from './view';

const DELAY_MS = 260;
const ICONS: Record<StopPick, Drawing> = { cool: 'coolIcon', smoke: 'smokeIcon', decoy: 'hornIcon' };

export class StopOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly score: Phaser.GameObjects.Text;
  private readonly prompt: Phaser.GameObjects.Text;
  private readonly picks: {
    icon: Phaser.GameObjects.Image;
    label: Phaser.GameObjects.Text;
    change: Phaser.GameObjects.Text;
    key: Phaser.GameObjects.Text;
  }[];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly motion: Motion,
  ) {
    const line = (style: Phaser.Types.GameObjects.Text.TextStyle, content = '') =>
      scene.add.text(0, 0, content, style).setOrigin(0.5);
    this.g = scene.add.graphics();
    this.title = line(heavy(54, INK.white));
    this.score = line(sign(23, INK.white));
    this.prompt = line(sign(25, INK.yellow));
    this.picks = PICKS.map((pick, i) => ({
      icon: scene.add.image(0, 0, ICONS[pick]).setScale(0.75 / DENSITY),
      label: line(sign(25, INK.white)),
      change: line(sign(19, INK.yellow)),
      key: line(sign(18), String(i + 1)),
    }));
    const parts = this.picks.flatMap((p) => [p.icon, p.label, p.change, p.key]);
    this.root = scene.add
      .container(0, 0, [this.g, this.title, this.score, this.prompt, ...parts])
      .setDepth(10)
      .setVisible(false);
  }

  render(run: Run, shown: boolean, hover: Button | null): void {
    if (!shown) {
      this.scene.tweens.killTweensOf(this.root);
      this.root.setVisible(false);
      return;
    }
    const g = this.g;
    const text = stopText(run);
    const { x, y, width, height } = endPanel(run.game.player);
    const middle = x + width / 2;
    g.clear();
    g.fillStyle(COLORS.ink).fillRoundedRect(x, y, width, height, 24);
    g.fillStyle(COLORS.sign).fillRoundedRect(x + 4, y + 4, width - 8, height - 8, 21);
    g.lineStyle(6, COLORS.paint).strokeRoundedRect(x + 15, y + 15, width - 30, height - 30, 13);
    this.title.setPosition(middle, y + 62).setText(text.title);
    this.score.setPosition(middle, y + 107).setText(text.score);
    this.prompt.setPosition(middle, y + 143).setText(text.prompt);
    pickButtons(run.game.player).forEach((b, i) => {
      const { icon, label, change, key } = this.picks[i]!;
      const open = canPick(run, b.pick);
      const center = b.x + b.width / 2;
      g.fillStyle(open && hover === b.id ? COLORS.buttonHover : COLORS.ink, open ? 1 : 0.4);
      g.fillRoundedRect(b.x, b.y, b.width, b.height, 14);
      if (open) g.lineStyle(4, COLORS.ground).strokeRoundedRect(b.x + 6, b.y + 6, b.width - 12, b.height - 12, 9);
      g.fillStyle(COLORS.ground, open ? 1 : 0.6).fillRoundedRect(b.x + 13, b.y + 13, 28, 27, 5);
      key.setPosition(b.x + 27, b.y + 28);
      icon.setPosition(center, b.y + 42).setAlpha(open ? 1 : 0.6);
      label.setPosition(center, b.y + 87).setText(text.picks[b.pick].label).setAlpha(open ? 1 : 0.85);
      change.setPosition(center, b.y + 114).setText(text.picks[b.pick].change).setAlpha(open ? 1 : 0.85);
    });
    if (this.root.visible) return;
    this.root.setVisible(true).setAlpha(this.motion.matches ? 1 : 0);
    if (!this.motion.matches) this.scene.tweens.add({ targets: this.root, alpha: 1, delay: DELAY_MS, duration: 180 });
  }
}
