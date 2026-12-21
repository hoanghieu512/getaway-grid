import * as Phaser from 'phaser';
import { createGame, previewThreats, scoreOf, step } from '../engine/engine';
import type { Action, Dir, GameState, Vec } from '../engine/types';
import { cameraFacing, patrolFacing, visionMap } from '../engine/vision';

const TILE = 60;
const BOARD_X = 24;
const BOARD_Y = 72;
const PANEL_X = 600;

const COLORS = {
  bg: 0x0d0f14,
  wall: 0x1c2030,
  wallEdge: 0x2a3046,
  street: 0x343b50,
  start: 0x4a5068,
  exit: 0x2fbf71,
  exitBlocked: 0xd64545,
  watched: 0xff3b3b,
  loot: 0xf5c542,
  crew: 0xff8a3d,
  patrol: 0x4da3ff,
  camera: 0xc77dff,
  text: '#e8ecf4',
  dim: '#8b93a7',
};

const KEY_TO_DIR: Record<string, Dir> = {
  ArrowUp: 'N',
  ArrowRight: 'E',
  ArrowDown: 'S',
  ArrowLeft: 'W',
  w: 'N',
  d: 'E',
  s: 'S',
  a: 'W',
};

const center = (v: Vec) => ({ x: BOARD_X + v.x * TILE + TILE / 2, y: BOARD_Y + v.y * TILE + TILE / 2 });

function seedFromUrl(): number {
  const raw = new URLSearchParams(window.location.search).get('seed');
  const n = raw === null ? NaN : Number(raw);
  return Number.isInteger(n) && n > 0 ? n : randomSeed();
}

function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 99999);
}

export class GameScene extends Phaser.Scene {
  private state!: GameState;
  private board!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Graphics;
  private statusText!: Phaser.GameObjects.Text;
  private objectiveText!: Phaser.GameObjects.Text;
  private logText!: Phaser.GameObjects.Text;
  private endTitle!: Phaser.GameObjects.Text;
  private endBody!: Phaser.GameObjects.Text;

  constructor() {
    super('game');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.board = this.add.graphics();
    this.hud = this.add.graphics();

    const style = { fontFamily: 'ui-monospace, Menlo, monospace', color: COLORS.text };
    this.add.text(BOARD_X, 22, 'GETAWAY GRID', { ...style, fontSize: '28px', fontStyle: 'bold' });
    this.statusText = this.add.text(PANEL_X, 26, '', { ...style, fontSize: '16px', color: COLORS.dim });
    this.add.text(PANEL_X, 72, 'HEAT', { ...style, fontSize: '14px', color: COLORS.dim });
    this.objectiveText = this.add.text(PANEL_X, 130, '', { ...style, fontSize: '16px', wordWrap: { width: 330 } });
    this.add.text(PANEL_X, 190, 'POLICE SCANNER', { ...style, fontSize: '14px', color: COLORS.dim });
    this.logText = this.add.text(PANEL_X, 214, '', {
      ...style,
      fontSize: '13px',
      lineSpacing: 4,
      wordWrap: { width: 336 },
    });
    this.add.text(
      PANEL_X,
      520,
      [
        'Arrows/WASD move   Space wait',
        'Click a neighbour cell to move',
        'R retry seed   N new seed',
        'Red cells: watched after your move',
      ].join('\n'),
      { ...style, fontSize: '13px', color: COLORS.dim, lineSpacing: 4 },
    );

    this.endTitle = this.add
      .text(BOARD_X + (9 * TILE) / 2, BOARD_Y + 210, '', { ...style, fontSize: '44px', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(10);
    this.endBody = this.add
      .text(BOARD_X + (9 * TILE) / 2, BOARD_Y + 290, '', { ...style, fontSize: '18px', align: 'center' })
      .setOrigin(0.5)
      .setDepth(10);

    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));

    this.newRun(seedFromUrl());
  }

  private newRun(seed: number): void {
    this.state = createGame(seed);
    const url = new URL(window.location.href);
    url.searchParams.set('seed', String(seed));
    window.history.replaceState(null, '', url);
    this.render();
  }

  private onKey(e: KeyboardEvent): void {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'r') return this.newRun(this.state.seed);
    if (k === 'n') return this.newRun(randomSeed());
    if (k === ' ') return this.act({ kind: 'wait' });
    const dir = KEY_TO_DIR[k];
    if (dir) this.act({ kind: 'move', dir });
  }

  private onPointer(p: Phaser.Input.Pointer): void {
    const cell = { x: Math.floor((p.x - BOARD_X) / TILE), y: Math.floor((p.y - BOARD_Y) / TILE) };
    const dx = cell.x - this.state.player.x;
    const dy = cell.y - this.state.player.y;
    if (dx === 0 && dy === 0) return this.act({ kind: 'wait' });
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    const dir: Dir = dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N';
    this.act({ kind: 'move', dir });
  }

  private act(action: Action): void {
    const before = this.state;
    const after = step(before, action);
    if (after === before) {
      if (before.status === 'playing') this.cameras.main.shake(80, 0.003);
      return;
    }
    this.state = after;
    const fresh = after.events.slice(before.events.length);
    if (fresh.some((e) => e.kind === 'camera_spotted' || e.kind === 'patrol_spotted' || e.kind === 'busted')) {
      this.cameras.main.shake(180, 0.008);
      this.cameras.main.flash(120, 255, 60, 60);
    }
    this.render();
  }

  private render(): void {
    const s = this.state;
    const g = this.board;
    g.clear();

    // Tiles
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const t = s.tiles[y]![x]!;
        const px = BOARD_X + x * TILE;
        const py = BOARD_Y + y * TILE;
        if (t === 'wall') {
          g.fillStyle(COLORS.wall).fillRect(px, py, TILE, TILE);
          g.lineStyle(1, COLORS.wallEdge).strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        } else {
          g.fillStyle(t === 'start' ? COLORS.start : COLORS.street).fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        }
      }
    }

    // Exits
    for (const e of s.exits) {
      const px = BOARD_X + e.pos.x * TILE;
      const py = BOARD_Y + e.pos.y * TILE;
      g.fillStyle(e.blocked ? COLORS.exitBlocked : COLORS.exit, 0.85).fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
      if (e.blocked) {
        g.lineStyle(4, 0xffffff, 0.9);
        g.lineBetween(px + 14, py + 14, px + TILE - 14, py + TILE - 14);
        g.lineBetween(px + TILE - 14, py + 14, px + 14, py + TILE - 14);
      }
    }

    // Telegraphed danger: vision of every threat after the next step
    const preview = previewThreats(s);
    if (s.status === 'playing') {
      const watched = visionMap(s.tiles, preview.patrols, preview.cameras);
      for (const k of watched.keys()) {
        const [x, y] = k.split(',').map(Number) as [number, number];
        g.fillStyle(COLORS.watched, 0.32).fillRect(BOARD_X + x * TILE + 1, BOARD_Y + y * TILE + 1, TILE - 2, TILE - 2);
      }
    }

    // Loot
    if (!s.hasLoot) {
      const c = center(s.loot);
      g.fillStyle(COLORS.loot);
      g.fillTriangle(c.x, c.y - 16, c.x + 14, c.y, c.x - 14, c.y);
      g.fillTriangle(c.x, c.y + 16, c.x + 14, c.y, c.x - 14, c.y);
    }

    // Cameras: body on the tile, wedge pointing at next facing
    s.cameras.forEach((cam, i) => {
      const c = center(cam.pos);
      g.fillStyle(COLORS.camera).fillRect(c.x - 10, c.y - 10, 20, 20);
      const nextDir = cameraFacing(preview.cameras[i]!);
      const tip = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[nextDir];
      const [tx, ty] = tip as [number, number];
      g.fillStyle(COLORS.camera, 0.9);
      g.fillTriangle(
        c.x + tx * 28,
        c.y + ty * 28,
        c.x + tx * 10 + ty * 9,
        c.y + ty * 10 + tx * 9,
        c.x + tx * 10 - ty * 9,
        c.y + ty * 10 - tx * 9,
      );
    });

    // Patrols: solid now, ghost at the next cell, arrow between
    s.patrols.forEach((p, i) => {
      const now = center(p.path[p.index]!);
      const nextP = preview.patrols[i]!;
      const next = center(nextP.path[nextP.index]!);
      if (s.status === 'playing') {
        g.lineStyle(3, COLORS.patrol, 0.7).lineBetween(now.x, now.y, next.x, next.y);
        g.lineStyle(2, COLORS.patrol, 0.9).strokeCircle(next.x, next.y, 14);
      }
      g.fillStyle(COLORS.patrol).fillCircle(now.x, now.y, 17);
      const f = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[patrolFacing(p)] as [number, number];
      g.fillStyle(0xffffff).fillCircle(now.x + f[0] * 8, now.y + f[1] * 8, 4);
    });

    // Crew
    const pc = center(s.player);
    if (s.hasLoot) g.lineStyle(4, COLORS.loot).strokeCircle(pc.x, pc.y, 22);
    g.fillStyle(COLORS.crew).fillCircle(pc.x, pc.y, 17);

    this.renderHud();
  }

  private renderHud(): void {
    const s = this.state;
    const h = this.hud;
    h.clear();
    for (let i = 0; i < s.maxHeat; i++) {
      const filled = i < s.heat;
      h.fillStyle(filled ? COLORS.watched : 0x2a3046).fillRect(PANEL_X + i * 40, 94, 34, 18);
    }

    this.statusText.setText(`Turn ${s.turn}   Seed ${s.seed}`);
    this.objectiveText.setText(
      s.hasLoot ? 'Package secured. Reach a green exit.' : 'Grab the package (gold diamond), then reach a green exit.',
    );
    this.logText.setText(
      s.events
        .slice(-9)
        .map((e) => `[${String(e.turn).padStart(2, '0')}] ${e.text}`)
        .join('\n'),
    );

    if (s.status === 'playing') {
      this.endTitle.setText('');
      this.endBody.setText('');
      return;
    }
    h.fillStyle(0x000000, 0.65).fillRect(BOARD_X, BOARD_Y + 150, 9 * TILE, 200);
    const escaped = s.status === 'escaped';
    this.endTitle.setText(escaped ? 'GOT AWAY' : 'BUSTED').setColor(escaped ? '#2fbf71' : '#ff4d4d');
    this.endBody.setText(
      `${escaped ? `Score ${scoreOf(s)}   ` : ''}Turns ${s.turn}   Heat ${s.heat}\nR retry this seed   N new seed`,
    );
  }
}
