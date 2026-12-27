import type * as Phaser from 'phaser';
import { decoyResponder, legalDecoyTargets } from '../engine/engine';
import { add, DELTA, dirBetween, eq, manhattan } from '../engine/geometry';
import type { Camera, Dir, GameState, Patrol, Vec } from '../engine/types';
import { cameraFacing, patrolFacing } from '../engine/vision';
import type { Drawing } from './art';
import { copPlate, exitSide } from './copy';
import { smokeCells, type Mode } from './input';
import { paintSpotlight, spotlight } from './spotlight';
import { COLORS, DENSITY, heavy, INK, sign, type Motion } from './theme';
import {
  activeDecoys,
  bustCells,
  BOARD_SIZE,
  BOARD_X,
  BOARD_Y,
  cellCenter,
  cellCorner,
  coveredExits,
  dangerCells,
  deadlyCells,
  errandOf,
  heavyCells,
  isCopOnCrew,
  isPackageCovered,
  patrolPlacements,
  patrolSpot,
  popupSpot,
  previewFor,
  smokeTurns,
  stayingCops,
  TILE,
} from './view';

type Container = Phaser.GameObjects.Container;

const ANGLE: Record<Dir, number> = { N: 0, E: 90, S: 180, W: 270 };
const SIDE: Record<string, Dir> = { top: 'N', right: 'E', bottom: 'S', left: 'W' };
const DRIVE_MS = 170;
const ERRAND = {
  lured: { text: 'LURED', fill: COLORS.ground, color: INK.ink },
  searching: { text: 'SEARCHING', fill: COLORS.stop, color: INK.white },
} as const;

const DEPTH = { ground: 0, signs: 1, cars: 2, marks: 3, popup: 15 } as const;

interface Cop {
  body: Container;
  car: Container;
  lights: Phaser.GameObjects.Image[];
}

export class Board {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly signs: Container;
  private readonly marks: Container;
  private readonly crew: Container;
  private readonly crewCar: Phaser.GameObjects.Image;
  private cops = new Map<string, Cop>();
  private popup: Phaser.GameObjects.Text | null = null;
  private previous: GameState | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly motion: Motion,
  ) {
    this.ground = scene.add.graphics().setDepth(DEPTH.ground);
    this.signs = scene.add.container().setDepth(DEPTH.signs);
    this.marks = scene.add.container().setDepth(DEPTH.marks);
    this.crewCar = this.image('you', 0, 0);
    this.crew = scene.add.container(0, 0, [this.image('youDisc', 0, 0), this.crewCar]).setDepth(DEPTH.cars + 0.5);
  }

  reset(state: GameState): void {
    this.clearPopup();
    this.scene.tweens.killTweensOf(this.crew);
    this.crew.setAlpha(1);
    this.crewCar.setAngle(ANGLE[SIDE[exitSide(state, state.player)]!] + 180);
    for (const cop of this.cops.values()) this.removeCop(cop);
    this.cops.clear();
    this.previous = null;
    this.drawGround(state);
  }

  render(s: GameState, mode: Mode): void {
    const playing = s.status === 'playing';
    const preview = previewFor(s, mode);
    const moved = this.previous !== s;
    this.signs.removeAll(true);
    this.marks.removeAll(true);

    for (const cell of dangerCells(s, preview)) this.sign('watched', cell);
    for (const { cell, heat } of heavyCells(s, preview)) this.drawHeavy(cell, heat);
    for (const e of s.exits) {
      if (!e.blocked) this.sign('exit', e.pos).setAngle(ANGLE[SIDE[exitSide(s, e.pos)]!]);
      else this.closeExit(e.pos, moved && this.previous !== null && !this.wasBlocked(e.id));
    }
    for (const { cell, turnsLeft } of smokeTurns(s)) {
      this.sign('smoke', cell);
      const at = cellCorner(cell);
      const count = this.text(at.x + 9, at.y + 8, String(turnsLeft), heavy(22));
      this.marks.add(count.setOrigin(0).setStroke(INK.white, 6));
    }
    const packageCovered = isPackageCovered(s, mode, preview);
    if (!s.hasLoot && !packageCovered) this.sign('package', s.loot);
    s.cameras.forEach((cam, i) => this.drawCamera(playing ? preview.cameras[i]! : cam));
    for (const cell of activeDecoys(s)) this.sign('decoy', cell);

    if (mode.kind === 'aim') this.drawTargets(legalDecoyTargets(s), mode.cursor);
    if (mode.kind === 'smoke') this.drawSmokePreview(smokeCells(s));
    if (playing) this.drawNextSteps(s.patrols, preview.patrols);

    this.driveCrew(s, moved);
    this.driveCops(s, moved);

    for (const cell of deadlyCells(s, preview)) {
      if (eq(cell, s.player)) {
        if (!isCopOnCrew(s)) this.drawCrewAlarm(cell);
        continue;
      }
      const standing = s.patrols.filter((p) => eq(p.pos, cell)).length;
      if (standing === 0) continue;
      const at = cellCorner(cell);
      const stays = stayingCops(s, preview).some((p) => eq(p.pos, cell));
      if (stays && standing === 1) {
        this.drawStay(cell);
        continue;
      }
      const inset = standing > 1 ? 2 : 15;
      this.marks.add(this.image('noEntry', at.x + TILE - inset, at.y + inset).setScale(0.34 / DENSITY));
    }
    if (playing) {
      this.drawPlates(s);
      for (const cell of coveredExits(s)) this.drawCoveredExit(s, cell);
    }
    if (mode.kind === 'aim') this.drawResponder(s, mode.cursor);
    if (!s.hasLoot && packageCovered) this.drawPackageBadge(s.loot);
    if (s.status === 'busted') this.drawBust(s);
    this.previous = s;
  }

  popHeat(s: GameState, amount: number): void {
    this.pop(`+${amount} heat`, INK.stop, (size) => popupSpot(s, size));
  }

  popBlocked(cell: Vec, text: string): void {
    this.pop(text, INK.ink, ({ width }) => {
      const { x, y } = cellCenter(cell);
      return { x: Math.max(BOARD_X + width / 2, Math.min(BOARD_X + BOARD_SIZE - width / 2, x)), y };
    });
  }

  private pop(content: string, backgroundColor: string, place: (size: { width: number; height: number }) => Vec): void {
    this.clearPopup();
    const popup = this.scene.add
      .text(0, 0, content, {
        ...heavy(26, INK.white),
        backgroundColor,
        padding: { left: 12, right: 12, top: 7, bottom: 2 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.popup);
    const at = place(popup);
    popup.setPosition(at.x, at.y);
    this.popup = popup;
    this.scene.tweens.add({
      targets: popup,
      y: popup.y - (this.motion.matches ? 0 : 16),
      alpha: 0,
      delay: 700,
      duration: 500,
      onComplete: () => popup.destroy(),
    });
  }

  clearPopup(): void {
    if (this.popup) this.scene.tweens.killTweensOf(this.popup);
    this.popup?.destroy();
    this.popup = null;
  }

  private image(name: Drawing, x: number, y: number): Phaser.GameObjects.Image {
    return this.scene.add.image(x, y, name).setScale(1 / DENSITY);
  }

  private text(x: number, y: number, content: string, style: Phaser.Types.GameObjects.Text.TextStyle) {
    return this.scene.add.text(x, y, content, style).setOrigin(0.5);
  }

  private sign(name: Drawing, cell: Vec): Phaser.GameObjects.Image {
    const at = cellCenter(cell);
    const image = this.image(name, at.x, at.y);
    this.signs.add(image);
    return image;
  }

  private wasBlocked(id: string): boolean {
    return this.previous?.exits.some((e) => e.id === id && e.blocked) ?? false;
  }

  private closeExit(cell: Vec, now: boolean): void {
    const barrier = this.sign('closed', cell);
    if (!now || this.motion.matches) return;
    barrier.setScale(1.7 / DENSITY).setAlpha(0);
    this.scene.tweens.add({
      targets: barrier,
      scale: 1 / DENSITY,
      alpha: 1,
      duration: 260,
      ease: 'Quart.easeIn',
    });
  }

  private drawCamera(cam: Camera): void {
    const at = cellCenter(cam.pos);
    const facing = cameraFacing(cam);
    const next = cam.dirs[(cam.index + 1) % cam.dirs.length]!;
    this.sign('camera', cam.pos);
    const place = (name: Drawing, dir: Dir, distance: number) => {
      const d = DELTA[dir];
      this.signs.add(this.image(name, at.x + d.x * distance, at.y + d.y * distance).setAngle(ANGLE[dir]));
    };
    place('look', facing, 40);
    if (next !== facing) place('lookNext', next, 38);
  }

  private drawNextSteps(patrols: readonly Patrol[], next: readonly Patrol[]): void {
    const route = this.scene.add.graphics();
    this.signs.add(route);
    patrols.forEach((p, i) => {
      const from = cellCenter(p.pos);
      const to = cellCenter(next[i]!.pos);
      route.lineStyle(8, COLORS.stop).lineBetween(from.x, from.y, to.x, to.y);
    });
    for (const n of next) this.sign('noEntry', n.pos);
  }

  private driveCrew(s: GameState, moved: boolean): void {
    const at = cellCenter(s.player);
    this.crewCar.setTexture(s.hasLoot ? 'youLoaded' : 'you');
    if (!moved) return;
    this.scene.tweens.killTweensOf(this.crew);
    if (s.status === 'playing') this.crew.setAlpha(1);
    const from = this.previous;
    if (!from) {
      this.crew.setPosition(at.x, at.y);
      return;
    }
    if (!eq(from.player, s.player)) this.crewCar.setAngle(ANGLE[dirBetween(from.player, s.player)]);
    this.drive(this.crew, at, cellCenter(from.player), () => {
      if (s.status === 'escaped') this.leave(s);
    });
  }

  private leave(s: GameState): void {
    if (this.motion.matches) return;
    const d = DELTA[SIDE[exitSide(s, s.player)]!];
    this.scene.tweens.add({
      targets: this.crew,
      x: this.crew.x + d.x * TILE * 1.4,
      y: this.crew.y + d.y * TILE * 1.4,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeIn',
    });
  }

  private drive(target: Container, to: Vec, from: Vec, done?: () => void): void {
    this.scene.tweens.killTweensOf(target);
    if (this.motion.matches) {
      target.setPosition(to.x, to.y);
      done?.();
      return;
    }
    target.setPosition(from.x, from.y);
    this.scene.tweens.add({
      targets: target,
      x: to.x,
      y: to.y,
      duration: DRIVE_MS,
      ease: 'Quart.easeOut',
      onComplete: () => done?.(),
    });
  }

  private driveCops(s: GameState, moved: boolean): void {
    const placements = patrolPlacements(s.patrols, s.player);
    s.patrols.forEach((p, i) => {
      const { offset, scale } = placements[i]!;
      const to = add(cellCenter(p.pos), offset);
      let cop = this.cops.get(p.id);
      if (!cop) {
        cop = this.addCop();
        cop.body.setPosition(to.x, to.y);
        this.cops.set(p.id, cop);
      }
      cop.body.setScale(scale).setDepth(eq(p.pos, s.player) ? DEPTH.marks : DEPTH.cars);
      cop.car.setAngle(ANGLE[patrolFacing(p)]);
      if (!moved) return;
      const before = this.previous?.patrols.find((q) => q.id === p.id);
      const near = before && manhattan(before.pos, p.pos) === 1;
      if (near) this.drive(cop.body, to, patrolSpot(this.previous!, p.id)!);
      else {
        this.scene.tweens.killTweensOf(cop.body);
        cop.body.setPosition(to.x, to.y);
      }
      this.lightUp(s, p);
    });
  }

  resetLights(): void {
    const shown = this.previous;
    shown?.patrols.forEach((p) => this.lightUp(shown, p));
  }

  private lightUp(s: GameState, p: Patrol): void {
    const cop = this.cops.get(p.id);
    if (cop) this.flashLights(cop, s.status === 'busted' || errandOf(s, p) === 'searching');
  }

  private addCop(): Cop {
    const lights = [this.image('lightRed', 0, 0), this.image('lightBlue', 0, 0)];
    const car = this.scene.add.container(0, 0, [this.image('cop', 0, 0), ...lights]);
    const body = this.scene.add.container(0, 0, [car]).setDepth(DEPTH.cars);
    return { body, car, lights };
  }

  private removeCop(cop: Cop): void {
    this.scene.tweens.killTweensOf([cop.body, ...cop.lights]);
    cop.body.destroy(true);
  }

  private flashLights(cop: Cop, on: boolean): void {
    this.scene.tweens.killTweensOf(cop.lights);
    for (const light of cop.lights) light.setAlpha(1);
    if (!on || this.motion.matches) return;
    cop.lights.forEach((light, i) => {
      this.scene.tweens.add({
        targets: light,
        alpha: 0.15,
        duration: 260,
        delay: i * 260,
        yoyo: true,
        repeat: -1,
      });
    });
  }

  private drawPlates(s: GameState): void {
    const row = new Map<string, number>();
    for (const p of s.patrols) {
      const errand = errandOf(s, p);
      const look = errand ? ERRAND[errand] : { text: '', fill: COLORS.ink, color: INK.white };
      const corner = cellCorner(p.pos);
      const place = `${p.pos.x},${p.pos.y}`;
      const stacked = row.get(place) ?? 0;
      row.set(place, stacked + 1);
      const label = this.text(0, 0, `${copPlate(p.id)} ${look.text}`.trim(), sign(17, look.color)).setOrigin(0, 0.5);
      const width = label.width + 12;
      const y = corner.y + TILE - 13 - stacked * 22;
      const plate = this.scene.add.graphics();
      plate.fillStyle(look.fill).fillRoundedRect(corner.x + 3, y - 11, width, 22, 4);
      plate.lineStyle(2, COLORS.ink).strokeRoundedRect(corner.x + 3, y - 11, width, 22, 4);
      label.setPosition(corner.x + 9, y + 2);
      this.marks.add([plate, label]);
    }
  }

  private drawBust(s: GameState): void {
    const g = this.scene.add.graphics();
    const board = { x: BOARD_X, y: BOARD_Y, width: BOARD_SIZE, height: BOARD_SIZE };
    const holes = bustCells(s).map((cell) => ({ ...cellCorner(cell), width: TILE, height: TILE }));
    paintSpotlight(g, spotlight(board, holes), 0.72, COLORS.ground);
    this.marks.add(g);
  }

  private drawCrewAlarm(cell: Vec): void {
    const at = cellCorner(cell);
    const center = { x: at.x + TILE - 20, y: at.y + 23 };
    const alarm = this.scene.add.graphics();
    alarm.lineStyle(14, COLORS.paint).strokeRoundedRect(at.x + 2, at.y + 2, TILE - 4, TILE - 4, 10);
    alarm.lineStyle(8, COLORS.stop).strokeRoundedRect(at.x + 2, at.y + 2, TILE - 4, TILE - 4, 10);
    alarm.fillStyle(COLORS.paint).fillCircle(center.x, center.y, 25);
    this.marks.add([alarm, this.image('noEntry', center.x, center.y).setScale(0.54 / DENSITY)]);
  }

  private drawStay(cell: Vec): void {
    const at = cellCorner(cell);
    this.marks.add(this.image('noEntry', at.x + TILE - 24, at.y + 24).setScale(0.6 / DENSITY));
  }

  private drawCoveredExit(s: GameState, cell: Vec): void {
    const at = cellCorner(cell);
    const arrow = this.image('exit', at.x + 17, at.y + 17).setScale(0.4 / DENSITY);
    this.marks.add(arrow.setAngle(ANGLE[SIDE[exitSide(s, cell)]!]));
  }

  private drawHeavy(cell: Vec, heat: number): void {
    const at = cellCorner(cell);
    const label = this.text(at.x + 25, at.y + 20, `+${heat}`, heavy(23, INK.white));
    const backing = this.scene.add.graphics();
    backing.fillStyle(COLORS.stop).fillRoundedRect(at.x + 4, at.y + 4, 42, 28, 6);
    backing.lineStyle(3, COLORS.paint).strokeRoundedRect(at.x + 4, at.y + 4, 42, 28, 6);
    this.marks.add([backing, label]);
  }

  private drawPackageBadge(cell: Vec): void {
    const at = cellCorner(cell);
    this.marks.add(this.image('package', at.x + TILE - 21, at.y + TILE - 21).setScale(0.6 / DENSITY));
  }

  private drawSmokePreview(cells: readonly Vec[]): void {
    for (const cell of cells) this.sign('smoke', cell).setAlpha(0.6);
    const frame = this.scene.add.graphics();
    for (const [width, color] of [[9, COLORS.ink], [4, COLORS.paint]] as const) {
      frame.lineStyle(width, color);
      for (const cell of cells) {
        const at = cellCorner(cell);
        frame.strokeRoundedRect(at.x + 5, at.y + 5, TILE - 10, TILE - 10, 10);
      }
    }
    this.marks.add(frame);
  }

  private drawTargets(targets: readonly Vec[], cursor: Vec): void {
    const g = this.scene.add.graphics();
    this.signs.add(g);
    for (const target of targets) {
      const at = cellCorner(target);
      g.fillStyle(COLORS.guide, 0.55).fillRoundedRect(at.x + 11, at.y + 11, TILE - 22, TILE - 22, 8);
      g.lineStyle(4, COLORS.paint).strokeRoundedRect(at.x + 11, at.y + 11, TILE - 22, TILE - 22, 8);
    }
    this.sign('decoy', cursor);
    const at = cellCorner(cursor);
    const frame = this.scene.add.graphics();
    frame.lineStyle(10, COLORS.ink).strokeRoundedRect(at.x + 3, at.y + 3, TILE - 6, TILE - 6, 10);
    frame.lineStyle(5, COLORS.paint).strokeRoundedRect(at.x + 3, at.y + 3, TILE - 6, TILE - 6, 10);
    this.marks.add(frame);
  }

  private drawResponder(s: GameState, cursor: Vec): void {
    const cop = s.patrols.find((p) => p.id === decoyResponder(s, cursor));
    if (!cop) return;
    const at = cellCorner(cop.pos);
    const frame = this.scene.add.graphics();
    frame.lineStyle(10, COLORS.ink).strokeRoundedRect(at.x + 3, at.y + 3, TILE - 6, TILE - 6, 10);
    frame.lineStyle(5, COLORS.guide).strokeRoundedRect(at.x + 3, at.y + 3, TILE - 6, TILE - 6, 10);
    this.marks.addAt(frame, 0);
  }

  private drawGround(s: GameState): void {
    const g = this.ground;
    const wall = (x: number, y: number) => (s.tiles[y]?.[x] ?? 'wall') === 'wall';
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < s.width && y < s.height;
    g.clear();
    g.fillStyle(COLORS.ink).fillRoundedRect(BOARD_X - 14, BOARD_Y - 14, BOARD_SIZE + 28, BOARD_SIZE + 28, 22);
    g.fillStyle(COLORS.street).fillRect(BOARD_X, BOARD_Y, BOARD_SIZE, BOARD_SIZE);
    s.tiles.forEach((line, y) => {
      line.forEach((_, x) => {
        if (wall(x, y)) return;
        const c = cellCenter({ x, y });
        g.fillStyle(COLORS.paint, 0.5);
        for (const along of [22, 50]) {
          if (inside(x + 1, y) && !wall(x + 1, y)) g.fillRect(c.x + along - 6, c.y - 2, 16, 4);
          if (inside(x, y + 1) && !wall(x, y + 1)) g.fillRect(c.x - 2, c.y + along - 6, 4, 16);
        }
      });
    });
    s.tiles.forEach((line, y) => {
      line.forEach((_, x) => {
        if (!wall(x, y)) return;
        const at = cellCorner({ x, y });
        g.fillStyle(COLORS.wall).fillRect(at.x, at.y, TILE, TILE);
        this.drawRoof(at, (x * 5 + y * 3) % 4);
      });
    });
  }

  private drawRoof(at: Vec, kind: number): void {
    const g = this.ground;
    if (kind === 0) {
      g.fillStyle(COLORS.roof).fillRect(at.x + 20, at.y + 22, 48, 44);
      g.fillStyle(COLORS.roofDark).fillRect(at.x + 28, at.y + 30, 14, 14);
    } else if (kind === 1) {
      g.fillStyle(COLORS.roof).fillCircle(at.x + 44, at.y + 44, 17);
      g.fillStyle(COLORS.roofDark).fillCircle(at.x + 44, at.y + 44, 7);
    } else if (kind === 2) {
      g.fillStyle(COLORS.roof);
      for (const y of [27, 41, 55]) g.fillRect(at.x + 18, at.y + y, 52, 6);
    }
  }
}
