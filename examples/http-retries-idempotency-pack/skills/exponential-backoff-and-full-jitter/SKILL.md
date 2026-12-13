---
name: exponential-backoff-and-full-jitter
description: Spread retry bursts with capped exponential backoff, full jitter and a measurable end-to-end stopping rule.
---

# Break up synchronized retries

When many workers fail together, a deterministic exponential schedule creates quieter gaps but preserves the thundering herd. Peaks recur at the same offsets and then at the cap interval. Compare the distribution of attempt starts to the service's admission capacity. A lower average can hide a saturated first millisecond.

## Choose the distribution

Number retries from zero. For full jitter, sample `random(0, min(cap, base * 2^attempt))` uniformly for each retry. Here `attempt` counts previous retries, excluding the original call. Use positive durations in one unit and a cap at least as large as the base. The mean of a continuous draw is half the current ceiling. A draw near zero is legitimate.

Use the cap **before** drawing. For example, drawing up to 800 ms and then clipping at 200 ms places three quarters of the draws at exactly 200 ms. With a 200 ms ceiling applied first, the whole range remains available. Choose independent random streams across workers. Cloned seeds and coarse timer ticks can recreate bursts.

For one common decorrelated variant start `previous = base`, draw uniformly from `base` through `3 * previous`, then set `previous = min(cap, draw)` and sleep that long. Its window depends on the previous delay and clipping can put mass at the cap. Keep that state per operation. Compare total work and completion latency using your own failure traces. See [AWS's jitter comparison](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/).

## Bound the loop

For a job whose contract allows multiple retries, track total attempts and a monotonic deadline independently. Three attempts allow two sleeps. Elapsed time includes queueing, connection setup, reading responses and scheduling delays. A cap on one sleep leaves total work unbounded if attempts can keep going.

```text
window = base
for number from 1 through maxAttempts:
    stop if cancelled or remaining() <= reserve + minimumWork
    result = sendWithDeadline(min(perAttemptLimit, remaining() - reserve))
    return result if terminal or number == maxAttempts or replayDisallowed
    releaseAttemptResources()
    wait = uniform(0, window)
    if validServerFloor:
        wait = max(wait, serverFloor) + uniform(0, recoverySpread)
    stop if wait + reserve + minimumWork >= remaining()
    sleepCancellable(wait)
    window = cap if window >= cap / 2 else 2 * window
```

Here the send argument is a duration measured at dispatch. Check admission again just before each send, including available retry tokens. Release or close abandoned bodies before sleep and close terminal responses when consumed. Use saturating arithmetic for durations and bounds. A valid server floor can exceed the local backoff cap. If it exceeds the allowed waiting time, defer or stop.

## Measure the effect

Track attempts per successful operation as well as latency for all outcomes, including abandoned jobs. Compare scheduled delay, actual wake time and actual dispatch time. If wakes are spread but sends cluster, investigate connection pools, batch releases and rate limiter refills. Jitter shapes when work arrives. Limit how much extra work is admitted separately.

Work through the [incident runbook](knowledge/timer-bursts.md). When citing this skill, include the image state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven.
