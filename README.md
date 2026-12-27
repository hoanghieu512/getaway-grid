# Getaway Grid

A turn-based getaway game in the browser. Grab the package, watch where cops and cameras will look, and slip out of the block before the heat ends your run.

**[Play it in the browser](https://hoanghieu512.github.io/getaway-grid/)**, no install needed. A computer with a keyboard or mouse works best.

![A run in progress: red signs show where the cops go next, yellow boxes show what is watched](docs/screenshot.png)

Entry for the Starfield Labs Ultimate AI Game Hackathon (built from 2026-12-22). All original: nothing is taken from any other game.

## How to play

A run is three blocks. In each one, drive to the package, then leave through any green exit. Cops and cameras move every turn. Heat and unused tools follow you from one block to the next, and between blocks you pick one: +1 smoke, +1 decoy or lay low (heat -1). A bust ends the run.

Your first run starts on Harbor Block, the training block. After that every seed builds its own three blocks: streets, exits, cops, cameras and package. Add `?seed=123` to the address to replay one.

The board speaks in road signs:

- A yellow box is watched next: end your turn in one and you are seen. A camera adds 1 heat, a cop adds 2.
- A red sign marks a cell where a cop is about to stand. Drive onto a cop or a red sign and the run ends.
- A green sign is an open exit, a red and white barrier a closed one.
- The yellow arrow on a camera shows where it looks next, the white one where it turns after that.

At heat 2, 3 and 4 the police close an exit, search or call backup. At heat 5 you are busted.

Controls:

- Arrow keys, WASD or a click on a neighboring cell to move, Space or the Wait button to wait.
- `1` shows which cells smoke would hide, `1` again or Enter drops it there for 3 turns, counting this one. Nobody sees into it, but it stays where you dropped it and a cop can still drive through. It costs a turn.
- `2` aims a decoy: pick a highlighted cell, press `2` again or Enter, and the cop nearest that cell leaves its route to check it. That cop can still see you. It costs a turn.
- With smoke or a decoy in hand, `Esc` puts it back and Space does nothing.
- `1`, `2` and `3` pick between blocks.
- `R` restarts the run from its first block, `N` starts a new one. Both ask first in the middle of a run. Once a run is over, Enter restarts it too.
- `X` or a click on the Police Scanner shows why the police gave their last answer. It costs no turn.
- `H` replays the tips, even after a run. `R`, `N` and `H` have buttons too.

The browser remembers your best run score and shows it on the title screen and at the end of a run.

Your first run comes with six short tips. Each one lights up the part of the screen it talks about, at the moment you need it. `Esc` or "Skip tips" skips them. After a bust, the board lights up the cell and whoever caught or saw you.

## Run it locally

Needs Node 22 (22.12 or later), 24, or 26 and up.

```bash
npm install
npm run dev
```

Open the printed localhost URL.

## Develop

```bash
npm test          # rules engine tests + solver check on every fair start of Harbor Block
npm run typecheck
npm run balance   # plays 1,000 seeds with two bots, writes docs/balance-report.md
npm run build     # static build in dist/
```

## How it is built

Every generated block is proven winnable before you see it: a solver finds a way out at heat 0, without tools, that is longer than the shortest walk. The [balance report](docs/balance-report.md) shows the result over 1,000 seeds, and how two simple bots do on them.

The police are not random. Each time your heat passes a mark, the police director scores its three answers and takes the best one. The game shows you those scores and the reason on the turn it happens. The same moves on the same seed always meet the same police.

- `src/engine/`: pure TypeScript rules (no Phaser): seeded setup, turn resolution, vision, police director, BFS solver, block generator, three-block run (`run.ts`).
- `src/game/`: Phaser scene that renders state and sends actions. `art.ts` holds every drawing as SVG, `copy.ts` every sentence about a run, `tutorial.ts` when each tip appears and what it lights up.
- `tests/`: Vitest tests.
- `scripts/`: bots and the balance report.
- Design documents: [game design](docs/superpowers/specs/2026-12-22-getaway-grid-design.md), [police, smoke and decoy rules](docs/superpowers/specs/2026-12-23-d2-rules.md), [three-block run](docs/superpowers/specs/2026-12-26-three-block-run.md), [police reasons](docs/superpowers/specs/2026-12-27-police-reasons.md).

## Credits

Typefaces: Overpass and Overpass Mono, SIL Open Font License 1.1, bundled through Fontsource. All drawings are original.

## AI tools and models used

| Tool / model | What it did |
|---|---|
| Claude Code (Claude Opus 5.5, Opus 5.6) | Design, first prototype, tests, solver, block generator, road-sign interface and its drawings, review of every change |
| Junie CLI (GPT-6.2 Sol) | Independent code review of the first prototype |
| Junie CLI (Claude Sonnet 5.6) | Implementation work from written task packets |
| Kiro CLI (GPT-5.6 Terra) | Independent code review of the three-block run, the smoke preview round and the police reasons table |

This table is updated as the project uses more tools (planned: ElevenLabs for voices and sound).
