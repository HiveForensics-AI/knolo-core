# Elapsed time evidence

These four original field notes are the complete public source of the pack.
All timelines are synthetic. A rule describes the evidence needed for a
decision. It cannot establish that the input events are genuine.

## ahead

Can a forward jump create a false latency alarm? Yes. When the wall delta
exceeds the largest compatible value, flag a wall-ahead discrepancy and
check the timer domain. With one continuous counter, use its elapsed
nanoseconds for the latency budget. Keep the original log timestamps.

A request starts at wall millisecond 1800000000000 and ends at
1800000005012. The wall difference is 5012 ms. A paired counter advances
12750000 ns, or 12.75 ms. Flooring both wall readings could yield 12 or
13 ms. With zero sampling slack, 5012 is outside that range. The span
is below a one-second budget. Collect timer provenance and sampling
details before attributing this to any specific clock adjustment.

## behind

How should we handle a negative log duration after a rollback? Preserve
the signed difference as an observation. A wall delta below the lower
compatible bound flags a wall-behind discrepancy. Never take its absolute
value or clamp the duration to zero. Check that both ticks share an origin.

In this drill, the paired counter advances 12750000 ns. Advancing one
wall stamp by 12 ms and then moving it back by 3000 ms produces a
difference of -2988 ms. The measured duration is still 12.75 ms. Consider
out-of-order events, timer resets and the sampling method before drawing
conclusions about a host. A zone change alone leaves epoch values intact.

## compatible

Can endpoint rounding hide a threshold crossing? Yes. Compare elapsed
nanoseconds directly with the budget, including equality. With timestamps
floored to milliseconds and a common origin, take the floor of elapsed
minus allowed sampling error and the ceiling of elapsed plus that error
after converting to milliseconds. The two endpoints are inclusive.

A 12.75 ms span can display 12 or 13 ms. At a 13 ms budget both are
below the threshold by a quarter millisecond. Conversely, 5012 ms of
paired ticks with a 5012 ms wall difference is slow at a one-second
budget. Agreement with the wall stamps does not prove clock stability.
Offset changes can cancel within a span.

## unpaired

Can we compare ticks across a process restart? Only a shared counter
origin and a verified continuous lifetime would support subtraction. For
a process-local timer, a restart ends that evidence. When a reading is
missing, the domains differ, or the interval exceeds the stated bound,
return an unknown duration and withhold the slow verdict. Report the
observed wall difference separately.

Two events 5012 wall milliseconds apart can belong to different timer
instances. Even if their numeric ticks appear 5012 ms apart, joining
them could fabricate a latency measurement. Obtain a duration recorded
by one observer or re-pair the events using a span ID and a timer
instance ID. A verified receipt for this advice cannot supply the
missing reading.
