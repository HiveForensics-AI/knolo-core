# A silent trace under phase lock

A flat low trace can fit a working transmitter. Use integer ticks, start
with a rising edge at zero, and count a high from its start up to but
excluding its end. The clock samples every S ticks at offset D. Pulses
repeat every P ticks, each W ticks wide. For pulse j starting at jP,
the delay to its first possible sample is (D − jP) modulo S. The pulse
is visible exactly when this delay is less than W.

With S = 10 and P = 40, the same offset returns on every pulse. Offset 7
is outside the high interval [0, 4). Watching longer does nothing. Six
out of ten integer offsets miss the entire train. This is a count of
possible offsets, not an assumption of independent random trials.

Replay with sample interval, period, high width, offset and pulse count.

`node capture.mjs 10 40 4 7 1000` → 0 pulses seen, 0 high runs.
`node capture.mjs 10 40 4 3 1000` → 1000 pulses seen, 1000 high runs.

# A short record during phase walk

When each rising edge slips relative to the clock, the sample positions
repeat after S / gcd(S, P) pulses. A short observation may only visit
the blind part of that cycle. For a period of 41 and a sample interval
of 10, the first three delays at offset 7 are 7, 6 and 5. All miss a
four-tick pulse. Pulse five has delay 3 and is visible. Extending to ten
pulses covers one full cycle and yields four detections for every offset.

Record a whole cycle before comparing offsets. If the width is smaller
than the greatest common divisor, some offsets can still miss every pulse,
even across many cycles. For instance, a width of one tick and periods
8 and 20 can leave six offsets blind. A cycle alone gives no guarantee.

`node capture.mjs 10 41 4 7 3` → 0 pulses seen, 0 high runs.
`node capture.mjs 10 41 4 7 10` → 4 pulses seen, 4 high runs.
`node capture.mjs 8 20 1 3 5` → 0 pulses seen, 0 high runs.

# Merged highs hide a narrow gap

Count the runs of consecutive high samples separately from the number of
physical pulses that get at least one sample. A train of 35 high ticks
and 5 low ticks can appear continuously high when samples fall at offsets
2, 12, 22 and 32 of each 40-tick period. Every pulse is sampled, yet no
sample witnesses a low. A record that starts high already has one run.

Try shifting to offset 7. There is now a sample at tick 37 in each low.
Ask for both the high width and the low gap when estimating the sampling
interval needed to distinguish neighbors.

`node capture.mjs 10 40 35 2 1000` → 1000 pulses seen, 1 high run.
`node capture.mjs 10 40 35 7 1000` → 1000 pulses seen, 1000 high runs.

# A faster clock can see fewer pulses

Keep a 40-tick period, four-tick high and first sample at tick 7. At
interval 11 the sample offsets vary and the record sees 363 of 1000
pulses. Speeding up to interval 10 aligns every sample with the same
parts of the cycle and misses all 1000. A second capture at a different
rate tests a timing hypothesis. It cannot reconstruct an unknown input.

Compare the minimum and maximum counts across offsets for each clock.
If return values change with the offset, report that uncertainty with
the measurement. A single lucky alignment can be misleading.

`node capture.mjs 11 40 4 7 1000` → 363 pulses seen, 363 high runs.
`node capture.mjs 10 40 4 7 1000` → 0 pulses seen, 0 high runs.

# Separate every pulse with a margin

For an ideal periodic point sampler, choose a spacing no greater than
either the high width or the low gap. Then every one of those intervals
contains a sample, including at equality under the half-open convention.
A four-tick interval therefore separates four-tick highs with 36-tick
gaps at every offset. For real instruments leave additional margin.

These calculations assume uniform clocks and a clean, periodic two-level
signal. Check the actual channel rate, digital filtering, thresholds,
jitter and any dedicated glitch detector. An empty trace alone cannot
establish that a device emitted nothing.

`node capture.mjs 4 40 4 3 1000` → 1000 pulses seen, 1000 high runs.
