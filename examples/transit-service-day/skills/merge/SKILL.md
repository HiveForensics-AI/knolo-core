# Audit collisions on a single stop board

Work backwards from a half-open display window. Choose candidate service dates using the largest offset in the feed. A hard-coded lookback of one day misses a trip scheduled at 48:05:00. For each date, resolve the calendar first, then map eligible stop events onto the time axis.

Keep the tuple of service date, trip_id and stop_sequence on each event for a fixed scheduled feed. A single loop can revisit a stop. Distinct trips with identical departure timestamps should both survive. Sort by instant and apply a stable secondary key for ties. Do not group rows by the human-readable minute.

When the board is split into adjacent pages, include events at the opening boundary and exclude those at the closing boundary. Concatenating both pages must reproduce the combined query without dropping or repeating a departure. A useful regression test puts two different trips exactly at the page break.

This procedure assumes one snapshot of fixed trips at a single stop. Frequency-based trips, real-time edits and transfers need additional identifiers and logic.
