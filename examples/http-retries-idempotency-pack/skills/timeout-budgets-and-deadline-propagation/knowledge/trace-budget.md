# Reconstruct a budget ledger

A caller allows 800 ms for a pricing response. Give the edge 80 ms for returning the result. Use these elapsed times on the edge's clock. Do not subtract raw monotonic timestamps from different machines.

| Elapsed time | Observation                    | Available for downstream work |
| ------------ | ------------------------------ | ----------------------------- |
| 0 ms         | Edge accepts the request       | 720 ms                        |
| 120 ms       | Admission and parsing complete | 600 ms                        |
| 370 ms       | First call fails after 250 ms  | 350 ms                        |
| 460 ms       | Backoff ends after 90 ms       | 260 ms                        |
| 490 ms       | Pool releases a connection     | 230 ms                        |

If the downstream operation needs at least 240 ms, it was eligible when the timer woke but is too late at dispatch. Release the connection, return the failure and observe the 80 ms reserve. A fresh 600 ms timer at the last row would permit work until 1,090 ms.

## Test actual coverage

1. Hold the pool slot beyond the limit, then release it. Assert the expired waiter never sends. Repeat with resolution delayed and with a cold handshake. Identify which timer actually fires in each phase.
2. Return headers promptly, then trickle body bytes faster than the idle threshold. Require the total deadline to stop the read and release the stream. Send a second request on the same multiplexed connection and verify it can complete.
3. Disconnect the parent during a downstream query. Observe when the cancellation signal arrives, when the worker returns its permit and whether a new retry was scheduled. Check active tasks after the cleanup bound. A client error alone cannot demonstrate that the worker stopped.
4. Move the disconnect just past a write commit. Require the next caller to see the committed operation through its durable reference. Record the outcome separately from transport latency.

Compare the count of unfinished child operations at parent completion with the count after the cleanup allowance. Investigate persistent work by phase and dependency before increasing connection limits.
