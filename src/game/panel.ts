import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import type { Mode, Tool } from './input';
import { COLORS, TEXT } from './theme';
import { aimHint, fitLog, logLines, PANEL_X, TOOL_BUTTONS, toolButtons } from './view';

const AIM_Y = 236;
const LOG_LABEL_Y = 284;
const LOG_Y = 306;
const CONTROLS_Y = 508;
const WRAP = 336;

export class Panel {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly status: Phaser.GameObjects.Text;
  private readonly objective: Phaser.GameObjects.Text;
  private readonly buttons: Phaser.GameObjects.Text[];
  private readonly aim: Phaser.GameObjects.Text;
  private readonly log: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    const small = { ...TEXT, fontSize: '13px', lineSpacing: 4, wordWrap: { width: WRAP } };
    const label = { ...TEXT, fontSize: '14px', color: COLORS.dim };
    this.g = scene.add.graphics();
    this.status = scene.add.text(PANEL_X, 26, '', { ...TEXT, fontSize: '16px', color: COLORS.dim });
    scene.add.text(PANEL_X, 72, 'HEAT', label);
    this.objective = scene.add.text(PANEL_X, 130, '', { ...TEXT, fontSize: '16px', wordWrap: { width: WRAP } });
    this.buttons = TOOL_BUTTONS.map((b) =>
      scene.add.text(b.x + b.width / 2, b.y + b.height / 2, '', { ...TEXT, fontSize: '16px' }).setOrigin(0.5),
    );
    this.aim = scene.add.text(PANEL_X, AIM_Y, '', { ...small, color: COLORS.gold });
    scene.add.text(PANEL_X, LOG_LABEL_Y, 'POLICE SCANNER', label);
    this.log = scene.add.text(PANEL_X, LOG_Y, '', small);
    scene.add.text(
      PANEL_X,
      CONTROLS_Y,
      [
        'Arrows/WASD move   Space wait',
        'Click a neighbour cell to move',
        '1 smoke   2 decoy (or click a button)',
        'Aim: Enter/Space/click, Esc/2 cancel',
        'R retry seed   N new seed',
        'Hatched red: watched after your move',
      ],
      { ...small, color: COLORS.dim },
    );
  }

  render(s: GameState, mode: Mode, hover: Tool | null): void {
    const g = this.g;
    g.clear();
    for (let i = 0; i < s.maxHeat; i++) {
      g.fillStyle(i < s.heat ? COLORS.watched : COLORS.wallEdge).fillRect(PANEL_X + i * 40, 94, 34, 18);
    }

    this.status.setText(`Turn ${s.turn}   Seed ${s.seed}`);
    this.objective.setText(
      s.hasLoot ? 'Package secured. Reach a green exit.' : 'Grab the package (gold diamond), then reach a green exit.',
    );

    toolButtons(s, mode).forEach((b, i) => {
      const fill = !b.ready ? COLORS.buttonOff : hover === b.tool ? COLORS.buttonHover : COLORS.button;
      g.fillStyle(fill).fillRect(b.x, b.y, b.width, b.height);
      const edge = b.active ? COLORS.aim : b.ready ? COLORS.patrol : COLORS.wallEdge;
      g.lineStyle(b.active ? 3 : 1, edge).strokeRect(b.x, b.y, b.width, b.height);
      this.buttons[i]!.setText(b.label).setColor(b.ready ? COLORS.text : COLORS.off);
    });

    this.aim.setText(aimHint(s, mode));
    this.log.setText(
      fitLog(logLines(s), (text) => {
        this.log.setText(text);
        return this.log.y + this.log.height <= CONTROLS_Y - 8;
      }),
    );
  }
}
