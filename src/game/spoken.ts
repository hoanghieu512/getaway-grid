import { PICKS, runStatus, type Run } from '../engine/run';
import { askText, runEndText, scannerLines, stopText } from './copy';
import { signFor } from './driving';
import type { Mode } from './input';
import { lessonState, skipLabel, tipText, type Coach } from './tutorial';

const sentence = (text: string): string => (/[.?!]$/.test(text) ? text : `${text}.`);
const sentences = (parts: readonly string[]): string => parts.filter(Boolean).map(sentence).join(' ');

export function spokenText(run: Run, mode: Mode, coach: Coach): string {
  const { game } = run;
  if (mode.kind === 'title') return 'Getaway Grid. Press any key or click to start driving.';
  if (mode.kind === 'tip') {
    const { title, body } = tipText(lessonState(game), mode.tip);
    return sentences([title, body.replace(/\s+/g, ' '), `Esc: ${skipLabel(coach)}`]);
  }
  if (mode.kind === 'ask') {
    const { title, body } = askText(mode.ask, runStatus(run) === 'between');
    return sentences([title, body]);
  }
  if (mode.kind === 'stop') {
    const { title, score, prompt, picks } = stopText(run);
    const choices = PICKS.map((pick, i) => `${i + 1}: ${picks[pick].label}, ${picks[pick].change}`);
    return sentences([title, score, prompt, ...choices]);
  }
  const news = game.turn === 0 ? [] : scannerLines(game).filter((line) => line.turn === game.turn);
  const sign = signFor(game, run, mode);
  const place = [sign.first.left, sign.first.right].filter(Boolean).join(', ');
  const end = runEndText(run);
  return sentences([...news.map((line) => line.text), ...(end ? [end.title, end.cause, end.detail] : []), place, sign.second]);
}

const HIDDEN = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

export class Speaker {
  private readonly region = document.createElement('div');

  constructor(canvas: HTMLCanvasElement) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Getaway Grid, a board seen from above. The text after it says what happens each turn.');
    this.region.setAttribute('aria-live', 'polite');
    this.region.style.cssText = HIDDEN;
    document.body.append(this.region);
  }

  say(text: string): void {
    if (this.region.textContent !== text) this.region.textContent = text;
  }
}
