import { decoyResponder } from '../engine/engine';
import type { Run } from '../engine/run';
import type { GameState } from '../engine/types';
import { outcomeSignText, signText, smokeSignText, type SignText } from './copy';
import type { Mode } from './input';
import { crewDanger, previewFor, wayOut } from './view';

export function signFor(s: GameState, run: Run, mode: Mode): SignText {
  const outcome = s.status === 'playing' ? null : outcomeSignText(run);
  if (outcome) return outcome;
  const danger = crewDanger(s, previewFor(s, mode));
  if (mode.kind === 'smoke') return smokeSignText(danger);
  const responder = mode.kind === 'aim' ? decoyResponder(s, mode.cursor) : null;
  return signText(s, responder, danger, wayOut(s, danger));
}
