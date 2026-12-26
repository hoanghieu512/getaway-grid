# Balance report

Written by `npm run balance` over seeds 1 to 1000. Every number comes from the engine the player uses.

- Seeds with a generated block: 1000 of 1000
- Blocks with a proven getaway at heat 0: 1000 of 1000
- Different street layouts: 415
- Shortest clean getaway: 12 to 30 turns, median 19
- Turns it needs beyond the shortest walk: 2 to 10, median 5
- Drafts per accepted block: median 7, most 72

| Bot | Blocks | Gets away | At heat 0 |
|---|---|---|---|
| Rusher: shortest way, ignores police | generated | 19% | 1% |
| Rusher | Harbor Block | 72% | 8% |
| Sign reader: looks one turn ahead, no tools | generated | 58% | 36% |
| Sign reader | Harbor Block | 65% | 32% |

Whole runs of three blocks, first 300 seeds. The bots lay low when they carry heat and never use tools.

| Bot | Clears block 1 | Clears block 2 | Wins the run |
|---|---|---|---|
| Rusher | 16% | 2% | 0% |
| Sign reader | 56% | 27% | 11% |
