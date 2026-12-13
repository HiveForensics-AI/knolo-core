# Test a probe cohort under load

Use a controllable fake dependency. Keep normal requests, extra attempts, probes and local rejections in separate counters. Run the following phases independently so one guard cannot hide a defect in another.

1. **Amplification.** In an isolated fixture with no fan-out, make each of four layers try at most three times and return a retryable failure immediately. Allow enough virtual time to exhaust every layer. Count 81 leaf calls for one original operation. Enable retries at only one layer and repeat. The bound drops to three.
2. **Budget.** Start with zero tokens and a capacity of 20. Admit 100 originals, then let 40 eligible retries race without further refills. Exactly ten may start if all other gates are open. Count 30 denials. Repeat with two replicas splitting the same work and check that duplicate crediting cannot double the total. Stop originals and verify exhausted clients stay quiet.
3. **Open.** Configure a minimum of 20 completed attempts and an inclusive 50% failure threshold in a 30-second rolling window. Deliver ten successes and ten qualifying failures inside it. Verify the next request fails locally with no socket work. Repeat with ten invalid requests excluded from sampling. The remaining ten successes alone must leave the circuit closed.
4. **Half-open.** Advance through the cooldown and release 50 waiting callers simultaneously. With two fleet-wide probe slots, hold both responses and check only two arrived. Fail one and then complete the other successfully. The late success must leave the circuit open. After the next cooldown, require two new successes before admitting a small share of normal traffic.

During ramp-up watch the oldest queued request, successful original throughput and leaf latency. Reopen or reduce admission if backlog grows again. Confirm that shedding ends at the caller and does not simply transfer extra attempts to the next proxy.
