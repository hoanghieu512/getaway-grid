# Getaway Grid: design v1 (approved 2026-12-22)

## Goals

- A short, replayable heist: enter a block, grab the package, slip out before the police close in. One run takes 2 to 4 minutes.
- Every turn is an informed decision: the next move of every threat is shown on the map.
- Playable for free in a browser with no account, API key or network call during play.

Out of scope: physics, free-form NPC chat, in-game social features, and any AI model that changes game state.

## Core loop

1. A block is a 9x9 grid of streets and buildings. The crew enters at one edge, takes the package and leaves by an open exit.
2. The player moves one cell, uses a tool or waits. Then the world takes one step: patrols follow their routes and cameras turn.
3. Being seen logs a sighting and raises the heat. The police director reads both and answers. Meeting a patrol or reaching maximum heat ends the run.
4. The score rewards few turns and low heat. One key retries, and the seed is on screen.

## AI

- **In the pipeline:** AI coding tools write and review code and tests. A breadth-first solver over the real engine proves that a block can be escaped. A seeded generator drafts blocks and keeps only those the solver can leave at heat 0. Headless bots play 1,000 seeds for a [balance report](../../balance-report.md). Planned: ElevenLabs voices and sound.
- **In the game:** the police director is a utility AI that scores its possible responses and logs the reasons. Planned: an X-Ray HUD (key X) that shows that reasoning, with police radio voice lines generated ahead of time and shipped as static files.

## Decisions

| Question | Options considered | Choice |
|---|---|---|
| Run structure | single block; three chained blocks; ten handmade levels | three chained blocks that carry heat over, built only after a single block proves fun in a playtest |
| AI at play time | deterministic in the browser; live LLM and speech; in-browser LLM | deterministic, so the game never depends on a service. A live recap is a stretch goal with a fallback |
| Hosting | GitHub Pages; Cloudflare Pages; itch.io | GitHub Pages, deployed from this repository |

## Technology

Vite, TypeScript and Phaser. The rules engine is pure TypeScript with its own seeded random numbers and no Phaser import, so tests, solver and bots run headless on the code the player uses. Phaser only draws state and reads input.
