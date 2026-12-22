# Getaway Grid D1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable browser prototype of one Getaway Grid block: crew, loot, exits, patrols, camera, heat, police roadblocks, win/bust/retry, seeds.

**Architecture:** Pure TypeScript rules engine in `src/engine` (no Phaser import, deterministic, seeded), tested with Vitest and exercised headless by a BFS solver. `src/game/GameScene.ts` only renders state and turns input into `Action`s.

**Tech Stack:** Vite 8, TypeScript 5.9, Phaser 4.3, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-22-getaway-grid-design.md`

## Global Constraints

- New code only, nothing from another game.
- Game must be playable with no network, no API key, no account.
- Same seed gives the same run (`createGame(seed)` deterministic, `step` pure).

## Review Focus

- Illegal input (wall, grid edge, sealed exit, input after game over) must not change state: covered in `tests/engine.test.ts`.
- Director must never seal the last open exit: covered.
- Every seed must stay winnable: `tests/solver.test.ts` checks all 1152 starting phases of block 1 and replays each plan on the engine.
- Spawn fairness (a patrol can spawn next to the entry): not covered, D2 task.
- Readability of telegraphed danger for a first-time player: needs a human playtest (gate 25/12).

---

### Task 1: Engine (done 2026-12-22)

**Files:** `src/engine/{types,geometry,rng,levels,vision,director,engine,solver}.ts`, `tests/engine.test.ts`, `tests/solver.test.ts`

**Interfaces (produced):**
- `createGame(seed: number, level?: LevelDef): GameState`
- `step(state: GameState, action: Action): GameState` (same object back when illegal or finished)
- `previewThreats(state): { patrols; cameras }` (threats after the next step, for telegraphing)
- `visionMap(tiles, patrols, cameras): Map<string, string[]>`
- `scoreOf(state): number` (escaped: max(100, 1000 - 10*turn - 100*heat), else 0)
- `solve(state, maxTurns = 80): Action[] | null`

Rules pinned: camera sighting +1 heat, patrol sighting +2, max heat 5 is a bust, roadblock at heat 2 and 4 on the open exit nearest the last sighting.

- [x] Tests written, engine implemented, `npm test` 20/20 pass, `npx tsc --noEmit` clean.

### Task 2: Phaser renderer (done 2026-12-22)

**Files:** `src/main.ts`, `src/game/GameScene.ts`, `index.html`

- [x] Board, telegraphed vision (red), patrol ghost and arrow, camera wedge, heat pips, scanner log, end overlay.
- [x] Keyboard (arrows/WASD, Space, R, N) and click-to-move.
- [x] Verified in browser: seed 1 solver route escapes on turn 16 (score 740); seed 2402 bust by walking into a patrol; R and N work.

### Next (D2 to D3, see spec milestones)

- Spawn fairness rule, two tools (smoke, noise decoy), richer director responses, start screen.
