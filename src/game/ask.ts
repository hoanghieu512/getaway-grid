import type * as Phaser from 'phaser';
import { askText } from './copy';
import type { Button, Mode } from './input';
import { COLORS, heavy, INK, sign } from './theme';
import { ASK_BUTTONS, ASK_PANEL, BOARD_SIZE, BOARD_X, BOARD_Y } from './view';

export class AskOverlay {
  private readonly root: Phaser.GameObjects.Container;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly body: Phaser.GameObjects.Text;
  private readonly labels: Phaser.GameObjects.Text[];

  constructor(scene: Phaser.Scene) {
    const { x, y, width } = ASK_PANEL;
    const middle = x + width / 2;
    this.g = scene.add.graphics();
    this.title = scene.add.text(middle, y + 62, '', heavy(38)).setOrigin(0.5);
    this.body = scene.add.text(middle, y + 112, '', sign(21)).setOrigin(0.5);
    this.labels = ASK_BUTTONS.map((b) =>
      scene.add.text(b.x + b.width / 2, b.y + b.height / 2 + 4, '', sign(25, INK.white)).setOrigin(0.5),
    );
    this.root = scene.add.container(0, 0, [this.g, this.title, this.body, ...this.labels]).setDepth(11).setVisible(false);
  }

  render(mode: Mode, betweenBlocks: boolean, hover: Button | null): void {
    this.root.setVisible(mode.kind === 'ask');
    if (mode.kind !== 'ask') return;
    const { title, body, confirm, cancel } = askText(mode.ask, betweenBlocks);
    this.title.setText(title);
    this.body.setText(body);
    this.labels[0]!.setText(confirm).setColor(INK.ink);
    this.labels[1]!.setText(cancel);
    const g = this.g;
    const { x, y, width, height } = ASK_PANEL;
    g.clear();
    g.fillStyle(COLORS.ink, 0.6).fillRect(BOARD_X, BOARD_Y, BOARD_SIZE, BOARD_SIZE);
    g.fillStyle(COLORS.ink).fillRoundedRect(x, y, width, height, 22);
    g.fillStyle(COLORS.paint).fillRoundedRect(x + 5, y + 5, width - 10, height - 10, 18);
    for (const b of ASK_BUTTONS) {
      if (b.id === 'confirm') {
        if (hover === b.id) g.fillStyle(COLORS.wall).fillRoundedRect(b.x, b.y, b.width, b.height, 14);
        g.lineStyle(4, COLORS.ink).strokeRoundedRect(b.x + 2, b.y + 2, b.width - 4, b.height - 4, 12);
        continue;
      }
      g.fillStyle(hover === b.id ? COLORS.buttonHover : COLORS.ink).fillRoundedRect(b.x, b.y, b.width, b.height, 14);
      g.lineStyle(4, COLORS.ground).strokeRoundedRect(b.x + 6, b.y + 6, b.width - 12, b.height - 12, 9);
    }
  }
}
