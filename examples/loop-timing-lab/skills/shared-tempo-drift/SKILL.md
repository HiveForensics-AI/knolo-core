# The layers agree while the metronome moves away

Two tracks line up with each other but lose time against a rhythm game clock.

## What people notice

The stems match each other, but the music slowly falls behind the metronome or click track. In a rhythm game the start feels right and the timing feels wrong minutes later.

Quick check: compare the file length in seconds with 60 × beats / BPM.

## Tell it apart

- Do the tracks agree with each other while the click moves away? Yes fits this card.
- Is the file length exactly right and the drift still there? The click and the music may run on two different device clocks. This card does not cover that.
- Do the tracks also move apart from each other? Read `one-frame-drift`.
- Which length should be rendered instead? Read `shortest-exact-phrase`.

## Check

For a constant BPM, seconds per cycle equal 60 × beats per cycle / BPM. Subtract this ideal period from each measured duration separately. Track the error after N cycles against the independent beat.

## Worked case

At 123 BPM, four beats and 48,000 Hz, both 93,659-frame loops end 19.772 ms late after 2,048 repeats. Their mutual difference stays zero. A phrase of 41 cycles is exactly 80 seconds, or 3,840,000 frames at that rate.

## Next action

Render the longer exact phrase from the music source, or adjust tempo if the project permits. Rounding each absolute boundary to a frame limits that scheduling error to half a frame. In a continuous loop this can produce a gap or overlap if the same fixed audio is retriggered.

## Boundary

A shared zero gap is compatible with a nonzero beat error. Use the tempo map if tempo varies.

