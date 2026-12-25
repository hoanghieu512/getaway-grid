import { createGame } from '../src/engine/engine';
import { generateRun, walkingDistance } from '../src/engine/generator';
import { solveClean } from '../src/engine/solver';
import type { GameState } from '../src/engine/types';
import { readSigns, rush } from './bots';

const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

function wins(starts: GameState[], bot: (start: GameState) => GameState): string {
  const ends = starts.map(bot).filter((s) => s.status === 'escaped');
  const clean = ends.filter((s) => s.heat === 0).length;
  return `${percent(ends.length, starts.length)} | ${percent(clean, starts.length)}`;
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
`;
}
