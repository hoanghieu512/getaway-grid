import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import type { Button } from './input';
import { paintSpotlight, spotlight } from './spotlight';
import { COLORS, heavy, INK, sign } from './theme';
import { skipButton, tipCard, tipHoles, TIPS, tipText, type TipId } from './tutorial';
import { HEIGHT, WIDTH } from './view';

const SHAKE_ROOM = 40;
const SCREEN = {
  x: -SHAKE_ROOM,
  y: -SHAKE_ROOM,
  width: WIDTH + 2 * SHAKE_ROOM,
  height: HEIGHT + 2 * SHAKE_ROOM,
};
const PADDING = 34;

export class TipOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly count: Phaser.GameObjects.Text;
  private readonly title: Phaser.GameObjects.Text;
  private readonly body: Phaser.GameObjects.Text;
  private readonly next: Phaser.GameObjects.Text;
  private readonly skip: Phaser.GameObjects.Text;
  private shown: TipId | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly calm: boolean,
  ) {
    this.g = scene.add.graphics();
    this.count = scene.add.text(0, 0, '', sign(20));
    this.title = scene.add.text(0, 0, '', heavy(34));
    this.body = scene.add.text(0, 0, '', {
      ...sign(24),
      lineSpacing: -5,
      wordWrap: { width: tipCard('goal').width - 2 * PADDING },
    });
    this.next = scene.add.text(0, 0, 'Any key or click: next', sign(20)).setOrigin(0, 0.5);
    this.skip = scene.add.text(0, 0, 'Skip tips', sign(20, INK.white)).setOrigin(0.5);
    this.root = scene.add
      .container(0, 0, [this.g, this.count, this.title, this.body, this.next, this.skip])
      .setDepth(12)
      .setVisible(false);
  }

  render(state: GameState, tip: TipId | null, hover: Button | null): void {
    const fresh = tip !== this.shown;
    this.shown = tip;
    document.documentElement.classList.toggle('dim', tip !== null);
    if (!tip) {
      this.scene.tweens.killTweensOf(this.root);
      this.root.setVisible(false);
      return;
    }
    this.draw(state, tip, hover);
    this.root.setVisible(true);
    if (!fresh) return;
    this.scene.tweens.killTweensOf(this.root);
    this.root.setAlpha(this.calm ? 1 : 0);
    if (!this.calm) this.scene.tweens.add({ targets: this.root, alpha: 1, delay: 120, duration: 180 });
  }

  private draw(state: GameState, tip: TipId, hover: Button | null): void {
    const g = this.g;
    const card = tipCard(tip);
    const button = skipButton(tip);
    const { title, body } = tipText(state, tip);
    g.clear();
    paintSpotlight(g, spotlight(SCREEN, tipHoles(state, tip)), 0.78);
    g.fillStyle(COLORS.ink).fillRoundedRect(card.x, card.y, card.width, card.height, 22);
    g.fillStyle(COLORS.paint).fillRoundedRect(card.x + 5, card.y + 5, card.width - 10, card.height - 10, 18);
    g.lineStyle(4, COLORS.ink).strokeRoundedRect(card.x + 13, card.y + 13, card.width - 26, card.height - 26, 12);
    g.fillStyle(hover === 'skip' ? COLORS.buttonHover : COLORS.ink);
    g.fillRoundedRect(button.x, button.y, button.width, button.height, 10);
    const left = card.x + PADDING;
    this.count.setPosition(left, card.y + 32).setText(`${TIPS.indexOf(tip) + 1} of ${TIPS.length}`);
    this.title.setPosition(left, card.y + 60).setText(title);
    this.body.setPosition(left, card.y + 120).setText(body);
    const line = button.y + button.height / 2 + 3;
    this.next.setPosition(left, line);
    this.skip.setPosition(button.x + button.width / 2, line);
  }
}
