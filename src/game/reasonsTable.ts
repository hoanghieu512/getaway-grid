import type * as Phaser from 'phaser';
import { NO_REASONS_YET, type ReasonsText } from './copy';
import { COLORS, INK, scanner } from './theme';
import { SCANNER_AREA } from './view';

const LEFT = SCANNER_AREA.x + 24;
const LAST_COLUMN = SCANNER_AREA.x + 425;
const COLUMN_STEP = 84;
const ROW_Y = SCANNER_AREA.y + 46;
const ROW_STEP = 27;
const LINE_Y = SCANNER_AREA.y + 132;
const LINE_STEP = 26;
const MAX_MARKS = 3;
const ROWS = 3;
const LINES = 2;

type Text = Phaser.GameObjects.Text;

export class ReasonsTable {
  private readonly title: Text;
  private readonly rows: Text[];
  private readonly columns: { heading: Text; cells: Text[] }[];
  private readonly lines: Text[];

  constructor(
    scene: Phaser.Scene,
    private readonly g: Phaser.GameObjects.Graphics,
  ) {
    const text = (x: number, y: number, color: string) => scene.add.text(x, y, '', scanner(18, color));
    this.title = text(LEFT, SCANNER_AREA.y + 16, INK.white);
    this.rows = Array.from({ length: ROWS }, (_, i) => text(LEFT, ROW_Y + i * ROW_STEP, INK.amber));
    this.columns = Array.from({ length: MAX_MARKS }, () => ({
      heading: text(0, SCANNER_AREA.y + 16, INK.white).setOrigin(0.5, 0),
      cells: Array.from({ length: ROWS }, (_, row) => text(0, ROW_Y + row * ROW_STEP, INK.white).setOrigin(0.5, 0)),
    }));
    this.lines = Array.from({ length: LINES }, (_, i) => text(LEFT, LINE_Y + i * LINE_STEP, INK.white));
  }

  hide(): void {
    const columns = this.columns.flatMap((c) => [c.heading, ...c.cells]);
    for (const text of [this.title, ...this.rows, ...columns, ...this.lines]) text.setText('');
  }

  show(reasons: ReasonsText | null): void {
    this.hide();
    if (!reasons) {
      this.title.setText(NO_REASONS_YET);
      return;
    }
    this.title.setText(reasons.title);
    this.rows.forEach((text, i) => text.setText(reasons.rows[i] ?? ''));
    this.lines.forEach((text, i) => text.setText(reasons.lines[i] ?? ''));
    reasons.marks.forEach((mark, i) => {
      const x = LAST_COLUMN - (reasons.marks.length - 1 - i) * COLUMN_STEP;
      const column = this.columns[i]!;
      column.heading.setText(mark.heading).setX(x);
      column.cells.forEach((text, row) => {
        const { text: score, chosen } = mark.cells[row]!;
        if (chosen) this.g.fillStyle(COLORS.ground).fillRoundedRect(x - 32, text.y + 0.5, 64, 25, 5);
        text.setText(score).setX(x).setColor(chosen ? INK.ink : INK.white);
      });
    });
  }
}
