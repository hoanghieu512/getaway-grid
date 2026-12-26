import { createGame } from '../src/engine/engine';
import { generateRun, walkingDistance } from '../src/engine/generator';
import { beginRun, pickNext, runStatus, type Run } from '../src/engine/run';
import { solveClean } from '../src/engine/solver';
import type { GameState } from '../src/engine/types';
import { readSigns, rush } from './bots';

const RUNS = 300;

const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

function wins(starts: GameState[], bot: (start: GameState) => GameState): string {
  const ends = starts.map(bot).filter((s) => s.status === 'escaped');
  const clean = ends.filter((s) => s.heat === 0).length;
  return `${percent(ends.length, starts.length)} | ${percent(clean, starts.length)}`;
}

function playRun(seed: number, bot: (start: GameState) => GameState): number {
  let run: Run = beginRun(seed);
  for (;;) {
    run = { ...run, game: bot(run.game) };
    if (runStatus(run) !== 'between') return run.cleared.length + (runStatus(run) === 'won' ? 1 : 0);
    run = pickNext(run, run.game.heat > 0 ? 'cool' : 'smoke');
  }
}

function wholeRuns(seeds: number[], bot: (start: GameState) => GameState): string {
  const cleared = seeds.map((seed) => playRun(seed, bot));
  return [1, 2, 3].map((n) => percent(cleared.filter((c) => c >= n).length, seeds.length)).join(' | ');
}

export function balanceReport(seeds: number): string {
  const all = Array.from({ length: seeds }, (_, i) => i + 1);
  const runs = all.flatMap((seed) => generateRun(seed) ?? []);
  const games = runs.map((r) => r.game);
  const harbor = all.map((seed) => createGame(seed));
  const clean = games.map((g) => solveClean(g)?.length ?? Infinity);
  const extra = clean.map((turns, i) => turns - walkingDistance(games[i]!));
  const layouts = new Set(games.map((g) => g.tiles.flat().map((t) => (t === 'street' ? '.' : '#')).join('')));
  return `# Balance report

Written by \`npm run balance\` over seeds 1 to ${seeds}. Every number comes from the engine the player uses.

- Seeds with a generated block: ${runs.length} of ${seeds}
- Blocks with a proven getaway at heat 0: ${clean.filter(Number.isFinite).length} of ${runs.length}
- Different street layouts: ${layouts.size}
- Shortest clean getaway: ${Math.min(...clean)} to ${Math.max(...clean)} turns, median ${middle(clean)}
- Turns it needs beyond the shortest walk: ${Math.min(...extra)} to ${Math.max(...extra)}, median ${middle(extra)}
- Drafts per accepted block: median ${middle(runs.map((r) => r.attempts))}, most ${Math.max(...runs.map((r) => r.attempts))}

| Bot | Blocks | Gets away | At heat 0 |
|---|---|---|---|
| Rusher: shortest way, ignores police | generated | ${wins(games, rush)} |
| Rusher | Harbor Block | ${wins(harbor, rush)} |
| Sign reader: looks one turn ahead, no tools | generated | ${wins(games, readSigns)} |
| Sign reader | Harbor Block | ${wins(harbor, readSigns)} |

Whole runs of three blocks, first ${RUNS} seeds. The bots lay low when they carry heat and never use tools.

| Bot | Clears block 1 | Clears block 2 | Wins the run |
|---|---|---|---|
| Rusher | ${wholeRuns(all.slice(0, RUNS), rush)} |
| Sign reader | ${wholeRuns(all.slice(0, RUNS), readSigns)} |
`;
}
