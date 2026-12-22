# Getaway Grid

A turn-based getaway game in the browser. Grab the package, read the telegraphed patrols and cameras, and slip out of the block before the heat brings every unit down on you.

Entry for the Starfield Labs Ultimate AI Game Hackathon (built from 2026-12-22). Original game: no characters, art, maps, music or code from any other game.

## Play locally

```bash
npm install
npm run dev
```

Open the printed localhost URL. Add `?seed=123` to replay a specific run.

Controls: arrows or WASD to move, Space to wait, click a neighbouring cell to move, R to retry the seed, N for a new seed. Red cells are watched after your next move.

## Develop

```bash
npm test          # rules engine tests + solver check on every start of block 1
npm run typecheck
npm run build     # static build in dist/
```

## Layout

- `src/engine/`: pure TypeScript rules (no Phaser): seeded setup, turn resolution, vision, police director, BFS solver.
- `src/game/`: Phaser scene that renders state and sends actions.
- `tests/`: Vitest tests.
- `docs/superpowers/`: design and plans.

## AI tools and models used

| Tool / model | What it did |
|---|---|
| Claude Code (Claude Opus 5.5, Opus 5.6) | Design, first prototype, tests, solver, review of every change |
| Junie CLI (GPT-6.2 Sol) | Independent code review of the first prototype |
| Junie CLI (Claude Sonnet 5.6) | Implementation work from written task packets |

This table is updated as the project uses more tools (planned: ElevenLabs for voices and sound).
