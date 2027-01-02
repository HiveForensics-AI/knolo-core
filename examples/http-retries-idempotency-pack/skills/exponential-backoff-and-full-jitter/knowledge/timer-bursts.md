# Read a timer histogram

Use a fake monotonic clock and inject independent uniform samples into a test client. Set base to 50 ms, cap to 150 ms and allow four total attempts for a replayable background read. With immediate failures the three ceiling values should be 50, 100 and 150 ms.

1. Inject fractions 0.8, 0.3 and 0.6. Expect sleeps of 40, 30 and 90 ms and dispatches at 0, 40, 70 and 160 ms. No sleep follows the fourth failure.
2. Give every failed attempt a 20 ms duration. The first three starts now occur at 0, 60 and 110 ms. With a 200 ms deadline the third failure at 130 ms leaves only 70 ms. Suppress the 90 ms sleep and the last call.
3. Use all-zero draws and require the attempt cap to terminate the loop. Cancel during the second sleep and confirm no further dispatch or token consumption. Simulate a very large retry count to check the ceiling saturates without overflow.
4. Supply a one-second recovery floor with only 200 ms available. Expect no in-line retry even though the local jitter cap is 150 ms.

For a fleet check, release 1,000 clients at once with no recovery hint. Under continuous independent full jitter the first 50 ms window has ten 5 ms bins with an expected 100 starts each. Compare with the deterministic case where all 1,000 wake at 50 ms. Inspect a distribution across runs instead of requiring exactly 100 in every bin.

Repeat under the real scheduler. Record requested sleeps before enqueueing timers, then bucket actual starts with the same resolution. Peaks only after scheduling suggest rounding or event-loop stalls. Peaks in the draws themselves suggest identical seeds, a shared floor or clipping after sampling.
