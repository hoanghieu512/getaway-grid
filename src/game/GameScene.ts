import * as Phaser from 'phaser';
import { createGame, step } from '../engine/engine';
import type { Action, GameState, Vec } from '../engine/types';
import { Board } from './board';
import { EndOverlay } from './end';
import {
  chooseSeed,
  commandForClick,
  commandForKey,
  hoverMode,
  markFinished,
  randomSeed,
  readFinished,
  resolve,
  type Button,
  type Command,
  type Mode,
} from './input';
import { Panel } from './panel';
import { COLORS, TEXT } from './theme';
import { createTitle } from './title';
import { BOARD_X, buttonAt, cellAt, heatGain } from './view';

const storage = () => window.localStorage;

export class GameScene extends Phaser.Scene {
  private state!: GameState;
  private mode: Mode = { kind: 'title' };
  private hover: Button | null = null;
  private board!: Board;
  private panel!: Panel;
  private end!: EndOverlay;
  private title!: Phaser.GameObjects.Container;

  constructor() {
    super('game');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.board = new Board(this);
    this.add.text(BOARD_X, 22, 'GETAWAY GRID', { ...TEXT, fontSize: '28px', fontStyle: 'bold' });
    this.panel = new Panel(this);
    this.end = new EndOverlay(this);
    this.title = createTitle(this);

    // Phaser only captures unmodified presses, so browser shortcuts still work.
    const { UP, DOWN, LEFT, RIGHT, SPACE } = Phaser.Input.Keyboard.KeyCodes;
    this.input.keyboard?.addCapture([UP, DOWN, LEFT, RIGHT, SPACE]);
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onPointerMove(p));

    this.newRun(chooseSeed(window.location.search, readFinished(storage), Math.random), { kind: 'title' });
  }

  private newRun(seed: number, mode: Mode = { kind: 'play' }): void {
    this.cameras.main.resetFX();
    this.board.clearPopup();
    this.state = createGame(seed);
    this.mode = mode;
    const url = new URL(window.location.href);
    url.searchParams.set('seed', String(seed));
    window.history.replaceState(null, '', url);
    this.render();
  }

  private onKey(e: KeyboardEvent): void {
    const command = commandForKey(e, this.mode.kind);
    if (command) this.run(command);
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    // Touch does not set `button`; a macOS ctrl-click reports button 0 without primaryDown.
    if (!p.wasTouch && !(p.button === 0 && p.primaryDown)) return;
    const at = this.worldPoint(p);
    const command = commandForClick(this.mode, this.state, cellAt(at), buttonAt(at, this.state));
    if (command) this.run(command);
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    const at = this.worldPoint(p);
    const mode = hoverMode(this.mode, this.state, cellAt(at));
    const hover = buttonAt(at, this.state);
    if (mode === this.mode && hover === this.hover) return;
    this.mode = mode;
    this.hover = hover;
    this.render();
  }

  // World coordinates account for camera shake.
  private worldPoint(p: Phaser.Input.Pointer): Vec {
    return this.cameras.main.getWorldPoint(p.x, p.y);
  }

  private run(command: Command): void {
    const effect = resolve(this.mode, this.state, command);
    if (!effect) return;
    switch (effect.kind) {
      case 'retry':
        return this.newRun(this.state.seed);
      case 'new':
        return this.newRun(randomSeed(Math.random));
      case 'reject':
        return this.bump();
      case 'mode':
        this.mode = effect.mode;
        return this.render();
      case 'act':
        return this.act(effect.action);
    }
  }

  private bump(): void {
    this.cameras.main.shake(80, 0.003);
  }

  private act(action: Action): void {
    const before = this.state;
    const after = step(before, action);
    if (after === before) {
      if (before.status === 'playing') this.bump();
      return;
    }
    this.state = after;
    this.mode = { kind: 'play' };
    const fresh = after.events.slice(before.events.length);
    if (fresh.some((e) => e.kind === 'camera_spotted' || e.kind === 'patrol_spotted' || e.kind === 'busted')) {
      this.cameras.main.shake(180, 0.008);
      this.cameras.main.flash(120, 255, 60, 60);
    }
    if (after.status !== 'playing') markFinished(storage);
    this.render();
    this.board.clearPopup();
    const gain = heatGain(before, after);
    if (gain > 0) this.board.popHeat(after.player, gain);
  }

  private render(): void {
    this.board.render(this.state, this.mode);
    this.panel.render(this.state, this.mode, this.hover);
    this.end.render(this.state, this.hover);
    this.title.setVisible(this.mode.kind === 'title');
  }
}
