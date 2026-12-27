# Getaway Grid

A turn-based getaway game in the browser. Grab the package, read the telegraphed patrols and cameras, and slip out of the block before the heat brings every unit down on you.

Entry for the Starfield Labs Ultimate AI Game Hackathon (built from 2026-12-22). Original game: no characters, art, maps, music or code from any other game.

## Play locally

Needs Node 22 (22.12 or later), 24, or 26 and up.

```bash
npm install
npm run dev
```

Open the printed localhost URL. A run is three blocks. Heat and unused tools follow you from one to the next, and between blocks you pick one: lay low (heat -1), one more smoke or one more decoy. A bust ends the run.

Your first run starts on Harbor Block. After that every seed builds its own three blocks: streets, exits, patrols, cameras and package. Add `?seed=123` to replay one.

Controls:

- Arrows, WASD or a click on a neighbouring cell to move, Space or the Wait button to wait.
- `1` shows which cells smoke would cover, `1` again drops it there for 3 turns, counting this one. Nobody sees into it, but it stays where it was dropped and a patrol can still drive through. It uses the turn.
- `2` aims a decoy: pick a highlighted cell, press `2` again or Enter, and the patrol nearest that cell leaves its route to check it. That patrol can still see the crew. It uses the turn.
- With smoke or a decoy in hand, `Esc` puts it back and Space does nothing.
- `1`, `2` and `3` pick between blocks.
- `R` restarts the run from block 1, `N` starts a new one. Both ask first in the middle of a run.
- `H` replays the tips, also after a run. All three can be clicked.

The browser remembers your best run score and shows it on the title and at the end of a run.

Your first run comes with six short tips. Each one lights up the part of the screen it talks about, at the moment you need it. `Esc` or the button skips them. After a bust, the board lights up the cell and whoever caught or saw you.

The board speaks in road signs. A yellow box junction is watched after your next move. A no-entry sign marks a cell where a patrol stands or is about to stand: driving there ends the run. A green sign is an open exit, a red and white barrier a closed one. The yellow arrow on a camera shows where it looks after your next move, the white one where it turns after that. Every sighting raises the heat; at heat 2, 3 and 4 the police director answers with a roadblock, a sweep or backup, and at 5 you are busted.

## Develop

```bash
npm test          # rules engine tests + solver check on every fair start of Harbor Block
npm run typecheck
npm run balance   # plays 1,000 seeds with two bots, writes docs/balance-report.md
npm run build     # static build in dist/
```

## Layout

- `src/engine/`: pure TypeScript rules (no Phaser): seeded setup, turn resolution, vision, police director, BFS solver, block generator, three-block run (`run.ts`). The generator drafts blocks until the solver proves one can be left at heat 0, but not by simply taking the shortest way.
- `src/game/`: Phaser scene that renders state and sends actions. `art.ts` holds every drawing as SVG, `copy.ts` every sentence about a run, `tutorial.ts` when each tip appears and what it lights up.
- `tests/`: Vitest tests.
- `scripts/`: bots and the balance report.
- `docs/superpowers/`: design and plans.

## Credits

Typefaces: Overpass and Overpass Mono, SIL Open Font License 1.1, bundled through Fontsource. All drawings are original.

## AI tools and models used

| Tool / model | What it did |
|---|---|
| Claude Code (Claude Opus 5.5, Opus 5.6) | Design, first prototype, tests, solver, block generator, road-sign interface and its drawings, review of every change |
| Junie CLI (GPT-6.2 Sol) | Independent code review of the first prototype |
| Junie CLI (Claude Sonnet 5.6) | Implementation work from written task packets |

This table is updated as the project uses more tools (planned: ElevenLabs for voices and sound).
