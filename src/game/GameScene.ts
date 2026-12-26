import * as Phaser from 'phaser';
import { step } from '../engine/engine';
import { startRun } from '../engine/generator';
import type { Action, GameState, Vec } from '../engine/types';
import type { Drawing } from './art';
import { Board } from './board';
import { EndOverlay } from './end';
import {
  chooseSeed,
  commandForClick,
  commandForKey,
  hoverMode,
  markCoached,
  markFinished,
  randomSeed,
  readCoached,
  readFinished,
  resolve,
  type Button,
  type Command,
  type Mode,
} from './input';
import { Panel } from './panel';
import { COLORS, DENSITY } from './theme';
import { TipOverlay } from './tips';
import { createTitle } from './title';
import { COACH_DONE, dueTip, FULL_TOUR, isCoachDone, markSeen, NEW_COACH, tipButtonAt, type Coach } from './tutorial';
import { buttonAt, cellAt, heatGain, HEIGHT, WIDTH } from './view';

const storage = () => window.localStorage;
const TIP_GUARD_MS = 350;

export class GameScene extends Phaser.Scene {
  private state!: GameState;
  private mode: Mode = { kind: 'title' };
  private hover: Button | null = null;
  private board!: Board;
  private panel!: Panel;
  private end!: EndOverlay;
  private tips!: TipOverlay;
  private coach: Coach = NEW_COACH;
  private tipSince = 0;
  private title!: Phaser.GameObjects.Container;

  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly drawings: ReadonlyMap<Drawing, HTMLImageElement>) {
    super('game');
  }

  create(): void {
    for (const [name, image] of this.drawings) this.textures.addImage(name, image);
    this.cameras.main.setBackgroundColor(COLORS.ground);
    this.cameras.main.setZoom(DENSITY).centerOn(WIDTH / 2, HEIGHT / 2);
    this.panel = new Panel(this);
    this.board = new Board(this, this.calm);
    this.end = new EndOverlay(this, this.calm);
    this.tips = new TipOverlay(this, this.calm);
    this.title = createTitle(this);

    // Phaser only captures unmodified presses, so browser shortcuts still work.
    const { UP, DOWN, LEFT, RIGHT, SPACE } = Phaser.Input.Keyboard.KeyCodes;
    this.input.keyboard?.addCapture([UP, DOWN, LEFT, RIGHT, SPACE]);
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointerDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onPointerMove(p));

    const coached = readCoached(storage);
    this.coach = coached ? COACH_DONE : NEW_COACH;
    const knowsTheGame = coached && readFinished(storage);
    this.newRun(chooseSeed(window.location.search, knowsTheGame, Math.random), { kind: 'title' });
  }

  private newRun(seed: number, mode: Mode = { kind: 'play' }): void {
    this.cameras.main.resetFX();
    this.state = startRun(seed);
    this.board.reset(this.state);
    this.enter(mode);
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
    const command = commandForClick(this.mode, this.state, cellAt(at), this.buttonUnder(at));
    if (command) this.run(command);
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    const at = this.worldPoint(p);
    const mode = hoverMode(this.mode, this.state, cellAt(at));
    const hover = this.buttonUnder(at);
    if (mode === this.mode && hover === this.hover) return;
    this.mode = mode;
    this.hover = hover;
    this.render();
  }

  private buttonUnder(at: Vec): Button | null {
    return this.mode.kind === 'tip' ? tipButtonAt(at, this.mode.tip) : buttonAt(at, this.state);
  }

  private enter(mode: Mode): void {
    const tip = mode.kind === 'play' ? dueTip(this.state, this.coach) : null;
    this.mode = tip ? { kind: 'tip', tip } : mode;
    if (tip) this.tipSince = this.time.now;
  }

  private setCoach(coach: Coach): void {
    this.coach = coach;
    if (isCoachDone(coach)) markCoached(storage);
    this.enter({ kind: 'play' });
    this.render();
  }

  private nextTip(): void {
    if (this.mode.kind !== 'tip' || this.time.now - this.tipSince < TIP_GUARD_MS) return;
    this.setCoach(markSeen(this.coach, this.mode.tip));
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
      case 'next':
        return this.nextTip();
      case 'skip':
        return this.setCoach(COACH_DONE);
      case 'help':
        return this.setCoach(FULL_TOUR);
      case 'mode':
        this.enter(effect.mode);
        return this.render();
      case 'act':
        return this.act(effect.action);
    }
  }

  private bump(): void {
    if (!this.calm) this.cameras.main.shake(140, 0.004);
  }

  private act(action: Action): void {
    const before = this.state;
    const after = step(before, action);
    if (after === before) {
      if (before.status === 'playing') this.bump();
      return;
    }
    this.state = after;
    this.enter({ kind: 'play' });
    const fresh = after.events.slice(before.events.length);
    if (!this.calm && fresh.some((e) => e.kind === 'camera_spotted' || e.kind === 'patrol_spotted' || e.kind === 'busted')) {
      this.cameras.main.shake(180, 0.006);
      this.cameras.main.flash(140, 210, 32, 47);
    }
    if (after.status !== 'playing') {
      markFinished(storage);
      markCoached(storage);
    }
    this.render();
    this.board.clearPopup();
    const gain = heatGain(before, after);
    if (gain > 0) this.board.popHeat(after.player, gain);
  }

  private render(): void {
    this.board.render(this.state, this.mode);
    this.panel.render(this.state, this.mode, this.hover);
    this.end.render(this.state, this.hover);
    this.tips.render(this.state, this.mode.kind === 'tip' ? this.mode.tip : null, this.hover);
    this.title.setVisible(this.mode.kind === 'title');
  }
}
