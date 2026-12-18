---
name: clear-game-loop
description: Make start, play, ending, score and reset explicit states in a canvas game.
---

# clear-game-loop

A canvas game that drops the player straight into action, or ends without a
score, confuses first-time players and makes automated playthrough tests
impossible to assert. Model the loop as explicit states instead of booleans.

## Rule

Use one state variable with named states and a single transition function:

```js
const State = { MENU:'menu', PLAYING:'playing', PAUSED:'paused', ENDED:'ended' };
let state = State.MENU;
function setState(next){ state = next; render(); }
```

Every state renders its own primary action: MENU shows Start, PLAYING shows
Pause, ENDED shows the final score plus Play Again. Never hide the only way
forward behind scrolling or an unlabelled tap area.

## Check

Simulate a full loop in a headless test: start, advance the clock until the
ending condition, assert the score is a finite number, reset, and assert the
score and timers returned to their initial values while permanent progress
(unlocked levels, best score) survived.

## Failure signature

Players ask how to start, or the game-over screen shows no score. That is a
missing state, not a styling problem: add the state and its primary action.
