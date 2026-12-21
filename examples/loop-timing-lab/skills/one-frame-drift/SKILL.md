# One frame short

A player hears an added beat slip as a loop repeats. The two layers start together.

## What people notice

The loops begin in sync, then get further out of sync every time they repeat. After a few minutes the drift is easy to hear. Starting both tracks again fixes it for a while.

Quick check: one file lasts slightly longer than the other in seconds.

## Tell it apart

- Does the gap grow by the same step on each repeat? Yes fits this card.
- Is the gap the same size on the first and the last repeat? Read `fixed-start-delay`.
- Do both tracks match each other and only miss the metronome? Read `shared-tempo-drift`.

## Check

Use the frame count of each loop region and the corresponding sample rate. Divide frames by hertz to get seconds. At boundary N the signed difference B minus A in seconds is N × (framesB / hzB − framesA / hzA). Treat one stereo frame as one time step.

## Worked case

With 93,659 and 93,658 frames at 48,000 Hz and no start delay, B leads by 42.667 ms after 2,048 cycles. At 123 BPM and four beats per cycle A trails the musical grid by 19.772 ms. B leads it by 22.894 ms.

## Next action

Export matching musical ranges. Inspect the first and last frame and any added padding. A constant shift cannot remove a duration mismatch. If B falls behind from the first repeat, verify the sign against the earlier of the two endpoints.

## Boundary

A zero first offset does not prove equal duration. This model assumes the engine uses the stated rate and the complete WAV.

