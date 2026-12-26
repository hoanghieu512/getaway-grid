# Three-block run

Status: approved 2026-12-26. No code until a new player can explain why the first block was won or lost.

## Goal

Give a reason to play again. One run is three blocks. What happens in a block follows the crew into the next one, and between blocks the player makes one choice.

Not in this version: new obstacles or tools, harder rules in later blocks, a saved run, a leaderboard, a daily challenge.

## The run

1. The crew starts block 1 with heat 0, one smoke and one decoy.
2. Leaving with the package clears the block. Clearing block 3 wins the run. A bust in any block ends the run.
3. After blocks 1 and 2 the crew picks one of three:

| Key | Pick | Effect | Not available |
|---|---|---|---|
| `1` | Lay low | heat -1 | at heat 0 |
| `2` | Smoke | one more smoke | |
| `3` | Decoy | one more decoy | |

4. Heat and unused tools carry over. Tools are never refilled on their own, so saving one is worth something.

One seed fixes all three blocks: block 1 is the block that seed builds today, and the seeds of blocks 2 and 3 are drawn from it. Old `?seed=` links keep their first block. A new player still starts on Harbor Block.

## Carried heat and the police

- Heat 5 still ends the run, at any point.
- Thresholds the crew has already passed count as answered. Entering at heat 2, the police react again at 3 and 4. Entering at heat 4, the next sighting is a bust, so no reaction is left to come.
- Closed exits, the backup cop, detours and smoke clouds stay behind in the old block.

## Score

- Each cleared block: `max(100, 1000 - 10 x turns - 100 x heat gained in that block)`. Heat brought in from an earlier block is not charged again, and laying low gives no points back.
- The run score is the sum, 3,000 at most. A bust keeps the points of the blocks already cleared, so a lost run still leaves a number to beat.

## Screens

- **During a block:** the line above the heat signs shows `Block 2 of 3` next to the turn. Carried heat is already filled in on the heat signs.
- **Between blocks:** `BLOCK 1 CLEARED`, the points of the block, current heat and tools, and the three picks as buttons. A pick starts the next block at once.
- **End of the run:** the points of each block side by side, then the total. A bust also keeps its cause and advice.
- `R` restarts the same run from block 1, `N` starts a new one. Both ask first once anything has been played.

## Every run can be won

The generator only accepts a block with a getaway that is never seen. A crew that is never seen gains no heat and triggers no reaction, so the same route works at any heat from 0 to 4 and without tools. Three such blocks in a row make a winnable run, whatever was picked. Tests replay the clean route of each block at heat 4 with no tools.

## What the bots say

240 runs, tools included. "One turn" and "two turns" are how far the bot looks ahead. Differences under about 6 points are noise.

| Between blocks | One turn: wins the run | Two turns: wins the run |
|---|---|---|
| No pick, no refill | 30% | 55% |
| Always a tool | 40% | 56% |
| Lay low at heat 2 or more, otherwise a tool | 40% | 56% |
| No pick, both tools refilled each block | 40% | 57% |

- A pick helps a player who reads one turn ahead, and neither pick beats the other, so it is a real choice.
- The run is about as hard as with free refills. No balance number needs to change.
- A block takes about 21 turns, so a full run is about 63. Time it with people: if it feels long, the answer is two blocks, not smaller ones.

## Code

- New `src/engine/run.ts`, pure like the rest of the engine: starts a run, applies a pick, opens the next block and adds up the score. `step` does not change.
- `GameState` gains the heat the block started with, which the block score needs.
- `GameScene` holds a run instead of a single game. The screen between blocks is its own file, like `ask.ts`.

## Done when

- Tests cover: same seed, same three blocks; carried heat, tools and thresholds; every pick, and laying low refused at heat 0; block and run score, also after a bust; the clean route of each block at heat 4 without tools.
- `npm run balance` also reports whole runs.
- A full run is won and another lost in the browser, by keyboard and by mouse.
- A new player starts a second run without being asked.
