---
name: pause-freezes-time
description: Freeze game time, timers and patience bars while paused; resume without a jump.
---

# pause-freezes-time

Pausing only the rendering while `performance.now()` keeps running makes
timers expire during the pause and characters jump on resume.

## Rule

Accumulate game time from frame deltas, and skip accumulation while paused:

```js
let last = performance.now(), gameTime = 0;
function frame(now){
  const dt = Math.min(now - last, 100); // clamp tab-switch spikes
  last = now;
  if (state === 'playing') { gameTime += dt; update(dt); }
  render();
  requestAnimationFrame(frame);
}
```

Derive every deadline (customer patience, round timer, spawn schedule) from
`gameTime`, never from wall-clock timestamps captured before the pause.
Auto-pause on `visibilitychange` when the tab hides.

## Check

Start a round, pause for longer than the shortest deadline, resume, and
assert nothing expired and no entity moved during the pause.

## Failure signature

Resuming after a pause instantly ends the round or teleports entities. A
deadline is reading wall-clock time; move it onto accumulated game time.
