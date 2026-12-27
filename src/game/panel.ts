import type * as Phaser from 'phaser';
import { decoyResponder } from '../engine/engine';
import type { Run } from '../engine/run';
import type { GameState } from '../engine/types';
import type { Drawing } from './art';
import { dispatchNote, outcomeSignText, placeText, REASONS_HINT, reasonsText, scannerLines, signText, smokeSignText, type SignText } from './copy';
import type { Button, Mode } from './input';
import { canSwitchReasons } from './reasons';
import { ReasonsTable } from './reasonsTable';
import { COLORS, DENSITY, heavy, INK, scanner, sign } from './theme';
import { crewDanger, heatPips, LINK_BUTTONS, PANEL_BUTTONS, panelButtons, PANEL_WIDTH, PANEL_X, previewFor, SCANNER_AREA, wayOut } from './view';

const RIGHT = PANEL_X + PANEL_WIDTH;
const HEAT_Y = 344;
const HEAT_STEP = 98.5;
const LOG_Y = SCANNER_AREA.y;
const LOG_LINES = 5;
const ICONS: Record<(typeof PANEL_BUTTONS)[number]['id'], Drawing> = {
  smoke: 'smokeIcon',
  decoy: 'hornIcon',
  wait: 'clockIcon',
};
const LINKS = { retry: 'R  Restart', new: 'N  New run', help: 'H  Help' } as const;
const KEYS = { smoke: '1', decoy: '2', wait: 'Space' } as const;

type Text = Phaser.GameObjects.Text;

export class Panel {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly first: { left: Text; right: Text };
  private readonly second: Text;
  private readonly heat: Text;
  private readonly turn: Text;
  private readonly note: Text;
  private readonly seed: Text;
  private readonly pips: Text[] = [];
  private readonly buttons: { label: Text; icon: Phaser.GameObjects.Image; key: Text }[];
  private readonly log: Text[];
  private readonly logTitle: Text;
  private readonly hint: Text;
  private readonly reasons: ReasonsTable;

  constructor(scene: Phaser.Scene) {
    const text = (x: number, y: number, style: Phaser.Types.GameObjects.Text.TextStyle, content = '') =>
      scene.add.text(x, y, content, style);
    this.g = scene.add.graphics();
    text(PANEL_X + 32, 57, heavy(47, INK.white), 'GETAWAY GRID');
    this.first = {
      left: text(PANEL_X + 32, 134, sign(28, INK.white)),
      right: text(RIGHT - 32, 134, sign(28, INK.white)).setOrigin(1, 0),
    };
    this.second = text(PANEL_X + 32, 178, sign(28, INK.white));
    this.heat = text(PANEL_X, 256, heavy(29));
    this.turn = text(RIGHT, 263, sign(21)).setOrigin(1, 0);
    this.note = text(PANEL_X, 416, sign(18));
    this.buttons = PANEL_BUTTONS.map((b) => ({
      icon: scene.add.image(b.x + b.width / 2 + (b.id === 'wait' ? 30 : 8), b.y + 54, ICONS[b.id]).setScale(0.9 / DENSITY),
      label: text(b.x + b.width / 2, b.y + 113, sign(23, INK.white)).setOrigin(0.5),
      key: text(b.x + 23, b.y + 17, sign(18), KEYS[b.id]),
    }));
    this.logTitle = text(PANEL_X + 24, LOG_Y + 20, scanner(18, INK.white), 'POLICE SCANNER');
    this.hint = text(RIGHT - 24, LOG_Y + 20, scanner(18, INK.off), REASONS_HINT).setOrigin(1, 0);
    this.reasons = new ReasonsTable(scene, this.g);
    this.log = Array.from({ length: LOG_LINES }, (_, i) => text(PANEL_X + 24, LOG_Y + 52 + i * 27, scanner(18)));
    for (const b of LINK_BUTTONS) text(b.x + b.width / 2, b.y + b.height / 2 + 3, sign(19), LINKS[b.id]).setOrigin(0.5);
    this.seed = text(RIGHT, 836, sign(19)).setOrigin(1, 0);
  }

  render(s: GameState, run: Run, mode: Mode, hover: Button | null, showReasons: boolean): void {
    const g = this.g;
    g.clear();
    this.drawSign(s, run, mode);
    this.drawHeat(s);
    this.turn.setText(`${placeText(run)}, turn ${s.turn}`);
    for (const b of LINK_BUTTONS) {
      if (hover === b.id) g.fillStyle(COLORS.paint).fillRoundedRect(b.x, b.y, b.width, b.height, 10);
      g.lineStyle(3, COLORS.ink).strokeRoundedRect(b.x, b.y, b.width, b.height, 10);
    }
    this.seed.setText(`Seed ${run.seed}`);
    this.note.setText(dispatchNote(s));

    panelButtons(s, mode).forEach((b, i) => {
      const { label, icon, key } = this.buttons[i]!;
      const lit = b.ready || b.active;
      g.fillStyle(lit && hover === b.id ? COLORS.buttonHover : COLORS.ink, lit ? 1 : 0.35);
      g.fillRoundedRect(b.x, b.y, b.width, b.height, 16);
      if (lit) {
        g.lineStyle(b.active ? 7 : 4, b.active ? COLORS.paint : COLORS.ground);
        g.strokeRoundedRect(b.x + 7, b.y + 7, b.width - 14, b.height - 14, 11);
      }
      g.fillStyle(COLORS.ground, lit ? 1 : 0.6).fillRoundedRect(b.x + 14, b.y + 14, key.width + 18, 27, 5);
      label.setText(b.label).setAlpha(lit ? 1 : 0.85);
      icon.setAlpha(lit ? 1 : 0.6);
    });

    const box = SCANNER_AREA;
    g.fillStyle(COLORS.ink).fillRoundedRect(box.x, box.y, box.width, box.height, 12);
    if (hover === 'reasons' && canSwitchReasons(s, mode)) {
      g.lineStyle(3, COLORS.paint).strokeRoundedRect(box.x + 5, box.y + 5, box.width - 10, box.height - 10, 9);
    }
    this.logTitle.setVisible(!showReasons);
    this.hint.setVisible(!showReasons && s.status === 'playing' && s.decisions.length > 0);
    if (showReasons) this.reasons.show(reasonsText(s));
    else this.reasons.hide();
    const lines = showReasons ? [] : scannerLines(s).reverse();
    this.log.forEach((text, i) => {
      const line = lines[i];
      text.setText(line ? `${String(line.turn).padStart(2, '0')}  ${line.text}` : '');
      if (line) text.setColor(line.color);
    });
  }

  private drawSign(s: GameState, run: Run, mode: Mode): void {
    const g = this.g;
    g.fillStyle(COLORS.sign).fillRoundedRect(PANEL_X, 40, PANEL_WIDTH, 196, 18);
    g.lineStyle(5, COLORS.paint).strokeRoundedRect(PANEL_X + 9, 49, PANEL_WIDTH - 18, 178, 11);
    g.fillStyle(COLORS.paint).fillRect(PANEL_X + 32, 118, PANEL_WIDTH - 64, 4);
    const text = (s.status === 'playing' ? null : outcomeSignText(run)) ?? this.drivingSign(s, mode);
    this.first.left.setText(text.first.left);
    this.first.right.setText(text.first.right);
    this.second.setText(text.second).setColor(text.urgent ? INK.yellow : INK.white);
  }

  private drivingSign(s: GameState, mode: Mode): SignText {
    const danger = crewDanger(s, previewFor(s, mode));
    if (mode.kind === 'smoke') return smokeSignText(danger);
    const responder = mode.kind === 'aim' ? decoyResponder(s, mode.cursor) : null;
    return signText(s, responder, danger, wayOut(s, danger));
  }

  private drawHeat(s: GameState): void {
    const g = this.g;
    this.heat.setText(`Heat ${Math.min(s.heat, s.maxHeat)} of ${s.maxHeat}`);
    heatPips(s).forEach((pip, i) => {
      const x = PANEL_X + 44 + i * HEAT_STEP;
      const last = i === s.maxHeat - 1;
      g.fillStyle(COLORS.ink).fillCircle(x, HEAT_Y, 44);
      g.fillStyle(pip.filled ? COLORS.stop : COLORS.paint).fillCircle(x, HEAT_Y, 40);
      if (pip.filled) g.fillStyle(COLORS.paint).fillCircle(x, HEAT_Y, 28);
      if (pip.dispatch) g.fillStyle(COLORS.ink).fillTriangle(x, 393, x - 10, 406, x + 10, 406);
      if (last) {
        g.lineStyle(9, COLORS.ink);
        g.lineBetween(x - 12, HEAT_Y - 12, x + 12, HEAT_Y + 12).lineBetween(x + 12, HEAT_Y - 12, x - 12, HEAT_Y + 12);
      } else {
        this.pips[i] ??= this.g.scene.add.text(x, HEAT_Y + 5, String(i + 1), heavy(38)).setOrigin(0.5);
      }
    });
  }
}
