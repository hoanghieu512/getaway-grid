# Police reasons

Status: approved 2026-12-27.

## Goal

Let the player see that the police weigh their answers. Each time heat passes a mark, the police director already scores three answers, takes the best one and logs all of it in `state.decisions`. Nothing on screen shows this today.

Not in this version: a heat map of what the police know, voices, any change to scores or rules.

## What the player sees

The Police Scanner turns into a small table for one turn, right after the police answer. Example from seed 53, keys up and right, where one turn passes two marks:

```
WHY THE POLICE DID THAT    HEAT 2  HEAT 3
Close an exit                30      30
Search                      [44]     20
Call backup                  40     [40]
Heat 2: Cop 12 was 2 steps from you
Heat 3: heat is 3, so send more cops
```

- One column per mark passed. A bot that heads straight for its goal passed two marks at once in 60% of the turns with an answer, so two columns is the normal case. Three is rare (under 1%).
- The highest score wins and is highlighted. On a tie the upper row wins. A dash means the police could not do it.
- One line per mark says why, in the words of the game. With three marks, the title is shorter and only the last two lines are shown.

| Chosen answer | Line |
|---|---|
| Close an exit, without the package | the left exit was 2 cells away |
| Close an exit 8 or more cells away, without the package | the left exit was still open |
| Close an exit, with the package | package gone, so guard the exits |
| Search | Cop 12 was 2 steps from you |
| Call backup | heat is 3, so send more cops |
| Nothing was possible | they had no answer left |

Each line names what gave that answer its score. No coordinates, no internal names.

## When it opens and closes

- It opens by itself on the turn the police answer, and the scanner is back after the next turn. It never blocks a key, a click or the board.
- `X`, or a click on the scanner, switches between the scanner and the last answer in this block at any time while driving. On a tip or a question such as "Restart from Block 1?", `X` does what any other key does there. Before the first answer it says "The police have not answered yet." After it, the scanner shows "X: why?" in its corner.
- Closing it on a turn the police answered also stops it from opening by itself. Opening it again turns that back on. The browser remembers the choice.
- It uses no turn. It stays closed while a tip is open and once the block is over.

## Code

- `Decision` gains the mark it answers and whether the crew had the package. Each option gains the facts behind its score: exit cell and distance, cop and steps. The existing `reason` text stays for tests and logs. Scores, choices and `step` do not change.
- `copy.ts` turns a decision into table rows and lines. `reasonsTable.ts` draws them in the scanner box. `reasons.ts` holds when the table is open and the remembered choice. `input.ts` gets the `X` command and the click.

## Done when

- Tests cover: one, two and three marks in one turn; a dash for an answer that was not possible; the highlighted answer is always the one the police took; every line fits the box and shows no coordinate or internal name; `X` never takes a turn; the choice survives a reload.
- The balance report does not change.
- Seed 53 shows the table above in the browser, by keyboard and by mouse.
- A new player can say why the police chose that answer. Until people have tried it, this part stays open.
