import type * as Phaser from 'phaser';
import type { GameState } from '../engine/types';
import type { Button, Mode } from './input';
import { COLORS, TEXT } from './theme';
import { aimHint, dispatchNote, fitLog, heatPips, logLines, PANEL_BUTTONS, panelButtons, PANEL_X } from './view';

const PIP_Y = 94;
const DISPATCH_Y = 120;
const OBJECTIVE_Y = 166;
const AIM_Y = 272;
const LOG_LABEL_Y = 314;
const LOG_Y = 336;
const CONTROLS_Y = 508;
const WRAP = 336;

export class Panel {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly status: Phaser.GameObjects.Text;
  private readonly dispatch: Phaser.GameObjects.Text;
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
    this.dispatch = scene.add.text(PANEL_X, DISPATCH_Y, '', { ...small, color: COLORS.dim });
    this.objective = scene.add.text(PANEL_X, OBJECTIVE_Y, '', { ...TEXT, fontSize: '16px', wordWrap: { width: WRAP } });
    this.buttons = PANEL_BUTTONS.map((b) =>
      scene.add.text(b.x + b.width / 2, b.y + b.height / 2, '', { ...TEXT, fontSize: '14px' }).setOrigin(0.5),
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

  render(s: GameState, mode: Mode, hover: Button | null): void {
    const g = this.g;
    g.clear();
    heatPips(s).forEach((pip, i) => {
      const x = PANEL_X + i * 40;
      g.fillStyle(pip.filled ? COLORS.watched : COLORS.wallEdge).fillRect(x, PIP_Y, 34, 18);
      if (!pip.dispatch) return;
      // A shape, so the police levels read without color vision.
      const wedge = [x + 10, PIP_Y + 3, x + 24, PIP_Y + 3, x + 17, PIP_Y + 15] as const;
      g.fillStyle(0xffffff).fillTriangle(...wedge);
      g.lineStyle(2, COLORS.bg).strokeTriangle(...wedge);
    });

    this.status.setText(`Turn ${s.turn}   Seed ${s.seed}`);
    this.dispatch.setText(dispatchNote(s.dispatchThresholds));
    this.objective.setText(
      s.hasLoot ? 'Package secured. Reach a green exit.' : 'Grab the package (gold diamond), then reach a green exit.',
    );

    panelButtons(s, mode).forEach((b, i) => {
      const fill = !b.ready ? COLORS.buttonOff : hover === b.id ? COLORS.buttonHover : COLORS.button;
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
