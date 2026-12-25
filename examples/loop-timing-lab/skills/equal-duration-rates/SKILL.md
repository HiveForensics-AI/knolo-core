# Different sample rates can align

The WAV metadata says 44.1 kHz on one layer and 48 kHz on another. A raw frame-count comparison reports a mismatch.

## What people notice

Two files show different sample rates and different frame counts, so they look like loops of different lengths. A 44.1 kHz WAV and a 48 kHz WAV can still last the same time.

Quick check: divide frames by sample rate for each file and compare the seconds.

## Tell it apart

- Are the seconds equal? Yes fits this card. The rates alone cause no drift.
- Are the seconds unequal? Read `one-frame-drift`.
- Does the tempo give a fraction of a frame at either rate? Read `shortest-exact-phrase`.

## Check

Count one frame for all channels at the same instant. For uncompressed PCM the number of frames is data bytes divided by block alignment. Compare framesA × hzB with framesB × hzA to test equal duration.

## Worked case

96,000 frames at 48,000 Hz and 88,200 at 44,100 Hz each cover 2 seconds. Simultaneous starts remain aligned with the four-beat grid at 120 BPM for 512 cycles.

## Next action

If the engine resamples, measure the decoded buffer length and rate and compare against the source. Render an impulse or a synthetic click train and examine boundaries on the same output clock.

## Boundary

Matching durations do not locate the first musical transient or rule out a click at the seam. No claim about a particular resampler follows from the source numbers.

