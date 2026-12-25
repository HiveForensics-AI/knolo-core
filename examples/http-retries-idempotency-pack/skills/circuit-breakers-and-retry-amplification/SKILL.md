---
name: circuit-breakers-and-retry-amplification
description: Trace multiplied downstream calls, allocate a retry token bucket and gate half-open probes during recovery.
---

# Stop amplification before a dependency recovers

Count logical operations at ingress and actual attempts at every dependency. A client library, proxy, worker and storage adapter can each retry the same failure. When each layer issues up to three attempts including the first, a single chain with four retrying layers can reach `3^4 = 81` leaf calls. Three retries **plus** the original would allow `4^4 = 256`. These bounds assume every upstream attempt runs the full downstream sequence, all fail and deadlines allow it. Parallel branches add their own work.

## Give retries one owner

Trace an operation ID through each layer with a distinct attempt number per hop. Inventory SDK defaults, routing rules, queue redelivery and hedged requests. Choose a layer that understands replay safety, remaining time and the cost of repeating completed work. Disable overlapping policies or give them a common allowance. Retrying the whole workflow can repeat expensive successful branches. Preserve completed steps and retry only the failed part when possible.

Calculate amplification relative to expected first calls at the same boundary. A search fan-out that normally makes four backend calls per request already has a ratio of four. Separate planned calls from retries, probes and duplicate concurrent attempts. Compare physical attempts, logical successes, queue depth and latency during the same window.

## Put a ceiling on extra traffic

As a starting policy, allow roughly 10% extra attempts relative to eligible original traffic. Credit one retry token per ten original requests to the dependency, using fractional credits or an integer counter. Never mint credits from retries. Spend one atomically per additional dispatch and cap stored tokens so idle time cannot finance a large burst.

With 1,000 original calls per second and a full 20-token bucket, at most 120 additional calls can start in the first second under this rule. Sustained allowance approaches 100 per second. The burst means a short window can exceed 10%. If traffic stops, this scheme stops replenishing. Budget recovery probes separately. Partition the allowance across replicas and failure domains, accounting for autoscaling and startup credits. Tune below measured spare capacity and shed originals too when necessary.

Use a bounded queue and concurrency limit alongside the bucket. Fail fast when waiting would consume the caller's deadline. Avoid turning local rejection into an upstream retry loop. [AWS describes retry amplification and token buckets](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/).

## Gate recovery

Scope a breaker to a dependency and operation with a common failure mode. A quota for one account should rarely stop unrelated customers. Define a rolling window, minimum sample count and failure or slow-call threshold. Distinguish dependency timeouts from caller cancellations, invalid input and local admission failures.

- **Closed** admits ordinary work within limits. Record actual dependency outcomes and open on the configured threshold.
- **Open** rejects quickly or serves a documented fallback. Suppress automatic retries at this boundary. After a cooldown with jitter, transition atomically to half-open.
- **Half-open** admits a small bounded set of representative probes with short deadlines and no nested retries. Enforce a fleet limit or partition it. Reopen on qualifying failure. Require enough successes before ramping traffic back. Ignore late results from an older breaker generation.

A cheap health check may pass while the real query path remains overloaded. Compare recovery latency with the pre-incident baseline. Test state transitions explicitly, including low traffic and repeated reopening. See the [circuit breaker pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker).

Work through the [incident runbook](knowledge/probe-recovery.md). When citing this skill, include the image state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven.
