# Circuit Breaker State Machine

- Use a three-state circuit breaker (`closed` -> `open` -> `half-open`) per downstream dependency to shed load during sustained outages.
- Transition `closed` -> `open` when the rolling failure rate exceeds threshold (for example, >= 50% failures over at least 20 requests in a 30-second window).
- While `open`, fail fast immediately without issuing network calls, preserving connection pools and worker threads.
- After the cool-down period, allow a bounded number of probe requests in `half-open`; close the circuit only if all probes succeed, otherwise reopen immediately.
- Combine circuit breakers with retry budgets (cap retries at <= 10-20% of total traffic) to prevent retry amplification.
