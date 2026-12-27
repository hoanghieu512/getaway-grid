import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import type { Button } from './input';
import { paintSpotlight, spotlight } from './spotlight';
import { COLORS, heavy, INK, sign, type Motion } from './theme';
import { backButton, nextButton, nextLabel, previousCoach, skipButton, skipLabel, tipCard, tipCount, tipHoles, tipText, type Coach, type TipId } from './tutorial';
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
  private readonly back: Phaser.GameObjects.Text;
  private shown: TipId | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly motion: Motion,
  ) {
    this.g = scene.add.graphics();
    this.count = scene.add.text(0, 0, '', sign(20));
    this.title = scene.add.text(0, 0, '', heavy(34));
    this.body = scene.add.text(0, 0, '', {
      ...sign(24),
      lineSpacing: -5,
      wordWrap: { width: tipCard('goal').width - 2 * PADDING },
    });
    this.next = scene.add.text(0, 0, '', sign(23, INK.white)).setOrigin(0.5);
    this.skip = scene.add.text(0, 0, '', sign(19)).setOrigin(0.5);
    this.back = scene.add.text(0, 0, 'Back', sign(19)).setOrigin(0.5);
    this.root = scene.add
      .container(0, 0, [this.g, this.count, this.title, this.body, this.next, this.skip, this.back])
      .setDepth(12)
      .setVisible(false);
  }

  render(state: GameState, tip: TipId | null, coach: Coach, hover: Button | null): void {
    const fresh = tip !== this.shown;
    this.shown = tip;
    document.documentElement.classList.toggle('dim', tip !== null);
    if (!tip) {
      this.scene.tweens.killTweensOf(this.root);
      this.root.setVisible(false);
      return;
    }
    this.draw(state, tip, coach, hover);
    this.root.setVisible(true);
    if (!fresh) return;
    this.scene.tweens.killTweensOf(this.root);
    this.root.setAlpha(this.motion.matches ? 1 : 0);
    if (!this.motion.matches) this.scene.tweens.add({ targets: this.root, alpha: 1, delay: 120, duration: 180 });
  }

  private draw(state: GameState, tip: TipId, coach: Coach, hover: Button | null): void {
    const g = this.g;
    const card = tipCard(tip);
    const skip = skipButton(tip);
    const next = nextButton(tip);
    const { title, body } = tipText(state, tip);
    g.clear();
    paintSpotlight(g, spotlight(SCREEN, tipHoles(state, tip)), 0.78);
    g.fillStyle(COLORS.ink).fillRoundedRect(card.x, card.y, card.width, card.height, 22);
    g.fillStyle(COLORS.paint).fillRoundedRect(card.x + 5, card.y + 5, card.width - 10, card.height - 10, 18);
    g.lineStyle(4, COLORS.ink).strokeRoundedRect(card.x + 13, card.y + 13, card.width - 26, card.height - 26, 12);
    g.fillStyle(hover === 'next' ? COLORS.buttonHover : COLORS.ink).fillRoundedRect(next.x, next.y, next.width, next.height, 12);
    g.lineStyle(4, COLORS.ground).strokeRoundedRect(next.x + 5, next.y + 5, next.width - 10, next.height - 10, 8);
    const left = card.x + PADDING;
    this.count.setPosition(left, card.y + 32).setText(tipCount(state, coach, tip));
    this.title.setPosition(left, card.y + 60).setText(title);
    this.body.setPosition(left, card.y + 120).setText(body);
    const line = next.y + next.height / 2 + 3;
    this.next.setPosition(next.x + next.width / 2, line).setText(nextLabel(state, coach, tip));
    this.skip.setPosition(skip.x + skip.width / 2, line).setText(skipLabel(coach));
    const back = backButton(tip);
    const backLine = back.y + back.height / 2 + 3;
    this.back.setPosition(back.x + back.width / 2, backLine).setVisible(previousCoach(state, coach, tip) !== null);
    if (hover === 'back') g.fillStyle(COLORS.ink).fillRect(back.x + 24, backLine + 9, back.width - 48, 2);
    if (hover === 'skip') g.fillStyle(COLORS.ink).fillRect(skip.x + 14, line + 9, skip.width - 28, 2);
  }
}
