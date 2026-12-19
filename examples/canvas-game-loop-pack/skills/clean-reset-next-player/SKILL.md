---
name: clean-reset-next-player
description: Reset per-run state completely for the next player while keeping permanent progress.
---

# clean-reset-next-player

Shared devices and demo booths hand the game to the next player. Leftover
score, timers, spawned entities or selected characters leak between runs.

## Rule

Split state into per-run and permanent, and rebuild per-run state from a
factory instead of patching fields back:

```js
function freshRun(){ return { score:0, timeLeft:60, entities:[], combo:0 }; }
let run = freshRun();
function resetRun(){ run = freshRun(); setState('menu'); }
```

Persist only permanent progress (best score, unlocks, settings) to
`localStorage` under a versioned key; never persist a half-finished run
unless resume is an explicit feature.

## Check

Play to a non-zero score with entities on screen, reset, then deep-compare
the run object against `freshRun()` and assert permanent progress is
unchanged. Repeat after an ending reached by timeout and by losing.

## Failure signature

The second player starts with the first player's score, items or difficulty.
Some field lives outside the run factory; move it in.
