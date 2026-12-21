# Both voices enter early

Both layers stay aligned over time. They consistently precede the conductor or visual cue.

## What people notice

The whole mix plays early, ahead of the picture, the conductor or a cue. Each layer is early by an equal amount, and the layers still match each other.

Quick check: measure each layer against the cue, not against another layer.

## Tell it apart

- Are all the tracks early together? Yes fits this card.
- Is only one track off? Read `fixed-start-delay`.
- Does the error against the beat grow over time? Read `shared-tempo-drift`.

## Check

Choose an external time zero. Subtract it from the first trigger of each layer and inspect the error per repeat. When both durations are exact, this error stays fixed against the reference.

## Worked case

At 120 BPM and four beats, each layer holds 96,000 frames at 48,000 Hz. If each starts at −960 frames, both are 20 ms early at every boundary through cycle 128. Their mutual gap is zero.

## Next action

Move the shared launch relative to the reference and keep the duration intact. If the cue is visual, test audio and display timing on the target hardware before choosing compensation.

## Boundary

A negative start is an offset from the chosen reference, not a request to play before time exists. The file length alone cannot diagnose device latency.

