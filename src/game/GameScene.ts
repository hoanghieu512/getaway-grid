import * as Phaser from 'phaser';
import { step } from '../engine/engine';
import { add, DELTA } from '../engine/geometry';
import { beginRun, isUnderway, pickNext, runScore, runStatus, type StopPick, type Run } from '../engine/run';
import type { Action, GameState, Vec } from '../engine/types';
import type { Drawing } from './art';
import { AskOverlay } from './ask';
import { Board } from './board';
import { blockedText } from './copy';
import { EndOverlay } from './end';
import {
  chooseSeed,
  commandForClick,
  commandForKey,
  hoverMode,
  markCoached,
  markFinished,
  randomSeed,
  readBest,
  readCoached,
  readFinished,
  resolve,
  saveBest,
  type Button,
  type Command,
  type Mode,
} from './input';
import { Panel } from './panel';
import { afterTurn, FRESH_REASONS, readAutoReasons, saveAutoReasons, showsReasons, toggleReasons, type Reasons } from './reasons';
import { COLORS, DENSITY } from './theme';
import { TipOverlay } from './tips';
import { StopOverlay } from './stop';
import { createTitle } from './title';
import { COACH_DONE, dueTip, FULL_TOUR, isCoachDone, lessonState, markSeen, NEW_COACH, tipButtonAt, type Coach } from './tutorial';
import { askButtonAt, buttonAt, cellAt, heatGain, HEIGHT, stopButtonAt, WIDTH } from './view';

const storage = () => window.localStorage;
const TIP_GUARD_MS = 350;

export class GameScene extends Phaser.Scene {
  private heist!: Run;
  private mode: Mode = { kind: 'title' };
  private hover: Button | null = null;
  private board!: Board;
  private panel!: Panel;
  private end!: EndOverlay;
  private tips!: TipOverlay;
  private ask!: AskOverlay;
  private stop!: StopOverlay;
  private lesson!: GameState;
  private lessonSource: GameState | null = null;
  private coach: Coach = NEW_COACH;
  private reasons: Reasons = FRESH_REASONS;
  private tipSince = 0;
  private best = 0;
  private previousBest = 0;
  private title!: Phaser.GameObjects.Container;

  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly drawings: ReadonlyMap<Drawing, HTMLImageElement>) {
    super('game');
  }

  create(): void {
    for (const [name, image] of this.drawings) this.textures.addImage(name, image);
    this.cameras.main.setBackgroundColor(COLORS.ground);
    this.cameras.main.setZoom(DENSITY).centerOn(WIDTH / 2, HEIGHT / 2);
    this.best = readBest(storage);
    this.reasons = { open: false, auto: readAutoReasons(storage) };
    this.panel = new Panel(this);
    this.board = new Board(this, this.calm);
    this.end = new EndOverlay(this, this.calm);
    this.tips = new TipOverlay(this, this.calm);
    this.stop = new StopOverlay(this, this.calm);
    this.ask = new AskOverlay(this);
    this.title = createTitle(this, this.best);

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

  private get state(): GameState {
    return this.heist.game;
  }

  private newRun(seed: number, mode: Mode = { kind: 'play' }): void {
    this.openBlock(beginRun(seed), mode);
    const url = new URL(window.location.href);
    url.searchParams.set('seed', String(seed));
    try {
      window.history.replaceState(null, '', url);
    } catch {
      return;
    }
  }

  private openBlock(run: Run, mode: Mode): void {
    this.cameras.main.resetFX();
    this.heist = run;
    this.reasons = { ...this.reasons, open: false };
    this.board.reset(this.state);
    this.enter(mode);
    this.render();
  }

  private pick(pick: StopPick): void {
    const next = pickNext(this.heist, pick);
    if (next === this.heist) this.bump();
    else this.openBlock(next, { kind: 'play' });
  }

  private onKey(e: KeyboardEvent): void {
    const command = commandForKey(e, this.mode.kind);
    if (command) this.perform(command);
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    // Touch does not set `button`; a macOS ctrl-click reports button 0 without primaryDown.
    if (!p.wasTouch && !(p.button === 0 && p.primaryDown)) return;
    const at = this.worldPoint(p);
    const command = commandForClick(this.mode, this.state, cellAt(at), this.buttonUnder(at));
    if (command) this.perform(command);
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
    if (this.mode.kind === 'tip') return tipButtonAt(at, this.mode.tip);
    if (this.mode.kind === 'stop') return stopButtonAt(at, this.state);
    return this.mode.kind === 'ask' ? askButtonAt(at) : buttonAt(at, this.state);
  }

  private enter(mode: Mode): void {
    const tip = mode.kind === 'play' ? dueTip(this.state, this.coach) : null;
    const resting: Mode = mode.kind === 'play' && runStatus(this.heist) === 'between' ? { kind: 'stop' } : mode;
    this.mode = tip ? { kind: 'tip', tip } : resting;
    if (this.mode.kind === 'tip' || this.mode.kind === 'ask') this.board.clearPopup();
    if (tip) {
      this.tipSince = this.time.now;
      if (this.lessonSource !== this.state) this.lesson = lessonState(this.state);
      this.lessonSource = this.state;
    } else if (mode.kind === 'play' && this.coach.tour) {
      this.coach = COACH_DONE;
      markCoached(storage);
    }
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

  private perform(command: Command): void {
    const effect = resolve(this.mode, this.state, command, isUnderway(this.heist));
    if (!effect) return;
    switch (effect.kind) {
      case 'retry':
        return this.newRun(this.heist.seed);
      case 'new':
        return this.newRun(randomSeed(Math.random));
      case 'pick':
        return this.pick(effect.pick);
      case 'reject':
        return this.bump();
      case 'next':
        return this.nextTip();
      case 'skip':
        return this.setCoach(COACH_DONE);
      case 'help':
        return this.setCoach(FULL_TOUR);
      case 'reasons':
        this.reasons = toggleReasons(this.reasons, this.state);
        saveAutoReasons(storage, this.reasons.auto);
        return this.render();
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

  private refuse(action: Action): void {
    this.bump();
    if (action.kind !== 'move') return;
    const { player } = this.state;
    const target = add(player, DELTA[action.dir]);
    const onBoard = this.state.tiles[target.y]?.[target.x] !== undefined;
    this.board.popBlocked(onBoard ? target : player, blockedText(this.state, target));
  }

  private act(action: Action): void {
    const before = this.state;
    const after = step(before, action);
    if (after === before) {
      if (before.status === 'playing') this.refuse(action);
      return;
    }
    this.heist = { ...this.heist, game: after };
    this.reasons = afterTurn(this.reasons, before, after);
    this.enter({ kind: 'play' });
    const fresh = after.events.slice(before.events.length);
    if (!this.calm && fresh.some((e) => e.kind === 'camera_spotted' || e.kind === 'patrol_spotted' || e.kind === 'busted')) {
      this.cameras.main.shake(180, 0.006);
      this.cameras.main.flash(140, 210, 32, 47);
    }
    if (after.status !== 'playing') {
      markFinished(storage);
      markCoached(storage);
      this.recordBest();
    }
    this.render();
    this.board.clearPopup();
    const gain = heatGain(before, after);
    if (gain > 0) this.board.popHeat(after, gain);
  }

  private recordBest(): void {
    if (runStatus(this.heist) === 'between') return;
    this.previousBest = this.best;
    this.best = Math.max(this.best, runScore(this.heist));
    saveBest(storage, this.best);
  }

  private render(): void {
    const tip = this.mode.kind === 'tip' ? this.mode.tip : null;
    const shown = tip ? this.lesson : this.state;
    this.board.render(shown, this.mode);
    this.panel.render(shown, this.heist, this.mode, this.hover, showsReasons(this.reasons, shown, this.mode));
    this.end.render(this.heist, !tip, this.previousBest, this.hover);
    this.stop.render(this.heist, !tip && runStatus(this.heist) === 'between', this.hover);
    this.tips.render(shown, tip, this.coach, this.hover);
    this.ask.render(this.mode, runStatus(this.heist) === 'between', this.hover);
    this.title.setVisible(this.mode.kind === 'title');
  }
}
