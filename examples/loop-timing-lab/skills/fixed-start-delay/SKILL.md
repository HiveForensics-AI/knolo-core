# A fixed delay persists

The second layer stays the same distance late even after many repeats.

## What people notice

One stem comes in late every time, always by the same amount. The delay is constant and never grows. It can appear after exporting a track from one program and importing it into another.

Quick check: the gap between the two stems is equal on the first, a middle and the last repeat.

## Tell it apart

- Is the delay constant? Yes fits this card.
- Does it get larger with each repeat? Read `one-frame-drift`.
- Are all the tracks off together, with no gap between them? Read `common-early-origin`.

## Check

Find both start offsets in seconds using the sample rate of each source. Then inspect period difference separately. Compare matching cycle counts at the start, midpoint and end.

## Worked case

At 120 BPM and four beats each file lasts 96,000 frames at 48,000 Hz. If B starts 1,440 frames after A, it trails by 30 ms at boundary 0, 1 and 512.

## Next action

Use one scheduled clock for both voices. Check leading silence, the attack of the audible transient and path delay. Measure the rendered onset before trimming. Leave the equal durations intact.

## Boundary

Time-align content only when the offset is unwanted. Musical pickup notes and intentional delay may be part of the arrangement.

